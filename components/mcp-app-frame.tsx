"use client";

/**
 * McpAppFrame - Renders an MCP App UI inside the chatbot.
 *
 * Architecture (double-iframe, spec-compliant):
 *   Host (chatbot) ↔ PostMessage ↔ Sandbox (/mcp-sandbox.html) ↔ PostMessage ↔ MCP App
 */
import {
  AppBridge,
  PostMessageTransport,
} from "@modelcontextprotocol/ext-apps/app-bridge";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { useEffect, useRef, useState } from "react";

const EXCALIDRAW_MCP_URL = "https://excalidraw-mcp-ebon.vercel.app/mcp";
const SANDBOX_URL = "/mcp-sandbox.html";
const IMPLEMENTATION = { name: "Chatbot Host", version: "1.0.0" };

interface McpAppFrameProps {
  /** Tool arguments (e.g. { elements: "..." }) */
  args: Record<string, unknown>;
  /** Tool result from the AI call (may arrive after mount) */
  result: unknown;
  /** Minimum height in px */
  minHeight?: number;
}

export function McpAppFrame({
  args,
  result,
  minHeight = 400,
}: McpAppFrameProps) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const appBridgeRef = useRef<AppBridge | null>(null);
  const resultSentRef = useRef(false);
  const [height, setHeight] = useState(minHeight);
  const [error, setError] = useState<string | null>(null);

  // Initialize AppBridge once iframe sandbox is ready
  useEffect(() => {
    const iframe = iframeRef.current;
    if (!iframe) return;

    let destroyed = false;
    let mcpClient: Client | null = null;

    async function init() {
      // 1. Wait for sandbox proxy ready notification
      const sandboxReady = await waitForSandboxReady(iframe!);
      if (!sandboxReady || destroyed) return;

      // 2. Connect browser-side MCP client to Excalidraw server
      mcpClient = new Client(IMPLEMENTATION);
      const transport = new StreamableHTTPClientTransport(
        new URL(EXCALIDRAW_MCP_URL),
      );
      await mcpClient.connect(transport);
      if (destroyed) {
        mcpClient.close();
        return;
      }

      // 3. Create AppBridge (host side)
      const serverCaps = mcpClient.getServerCapabilities();
      const appBridge = new AppBridge(
        mcpClient,
        IMPLEMENTATION,
        {
          openLinks: {},
          serverTools: serverCaps?.tools,
          serverResources: serverCaps?.resources,
        },
        {
          hostContext: {
            theme: getPreferredTheme(),
            platform: "web",
            containerDimensions: { maxHeight: 6000 },
            displayMode: "inline",
            availableDisplayModes: ["inline"],
          },
        },
      );

      appBridge.onerror = (err) => setError(String(err));
      appBridge.onsizechange = async ({ height: h }) => {
        if (h !== undefined) setHeight(Math.max(h, minHeight));
      };
      appBridge.onopenlink = async ({ url }) => {
        window.open(url, "_blank", "noopener,noreferrer");
        return {};
      };
      appBridge.onloggingmessage = (p) => console.debug("[MCP App]", p);

      // 4. Connect AppBridge to the sandbox iframe via PostMessageTransport
      const initialized = hookInitialized(appBridge);
      await appBridge.connect(
        new PostMessageTransport(
          iframe!.contentWindow!,
          iframe!.contentWindow!,
        ),
      );

      // 5. Fetch the MCP App HTML (via our proxy route)
      const htmlRes = await fetch("/api/mcp-resource");
      const html = await htmlRes.text();
      if (destroyed) return;

      await appBridge.sendSandboxResourceReady({ html });

      // 6. Wait for the MCP App to initialize, then send tool input
      await initialized;
      appBridge.sendToolInput({ arguments: args });

      appBridgeRef.current = appBridge;

      // 7. If result already arrived, send it now
      if (result !== undefined && !resultSentRef.current) {
        appBridge.sendToolResult(result as never);
        resultSentRef.current = true;
      }
    }

    // Load the sandbox proxy into the iframe
    iframe.setAttribute(
      "sandbox",
      "allow-scripts allow-same-origin allow-forms",
    );
    iframe.src = SANDBOX_URL;

    init().catch((e) => {
      if (!destroyed) setError(String(e));
    });

    return () => {
      destroyed = true;
      appBridgeRef.current?.teardownResource({}).catch(() => {});
      appBridgeRef.current = null;
      mcpClient?.close();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [args, minHeight, result]); // Only run once on mount

  // Send tool result when it arrives (may come after mount)
  useEffect(() => {
    if (
      result !== undefined &&
      appBridgeRef.current &&
      !resultSentRef.current
    ) {
      appBridgeRef.current.sendToolResult(result as never);
      resultSentRef.current = true;
    }
  }, [result]);

  if (error) {
    return (
      <div className="rounded-lg border border-destructive/50 bg-destructive/10 p-3 text-destructive text-sm">
        Error loading diagram: {error}
      </div>
    );
  }

  return (
    <iframe
      ref={iframeRef}
      title="Excalidraw Diagram"
      style={{ width: "100%", height, border: "none", borderRadius: "8px" }}
    />
  );
}

// ── Helpers ────────────────────────────────────────────────────────────────

function waitForSandboxReady(iframe: HTMLIFrameElement): Promise<boolean> {
  return new Promise((resolve) => {
    const PROXY_READY = "ui/notifications/sandbox-proxy-ready";
    const listener = ({ source, data }: MessageEvent) => {
      if (source === iframe.contentWindow && data?.method === PROXY_READY) {
        window.removeEventListener("message", listener);
        resolve(true);
      }
    };
    window.addEventListener("message", listener);
  });
}

function hookInitialized(appBridge: AppBridge): Promise<void> {
  const prev = appBridge.oninitialized;
  return new Promise<void>((resolve) => {
    appBridge.oninitialized = (...args) => {
      resolve();
      appBridge.oninitialized = prev;
      prev?.(...args);
    };
  });
}

function getPreferredTheme(): "light" | "dark" {
  if (typeof window === "undefined") return "light";
  return window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}
