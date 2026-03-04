/**
 * Server-side proxy to fetch the Excalidraw MCP App HTML resource.
 * Avoids CORS issues and caches the result.
 */
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { NextResponse } from "next/server";

const EXCALIDRAW_MCP_URL = "https://excalidraw-mcp-ebon.vercel.app/mcp";
const RESOURCE_URI = "ui://excalidraw/mcp-app.html";

let cachedHtml: string | null = null;

export async function GET() {
  if (cachedHtml) {
    return new NextResponse(cachedHtml, {
      headers: {
        "Content-Type": "text/html",
        "Cache-Control": "private, max-age=3600",
      },
    });
  }

  const client = new Client({
    name: "chatbot-resource-proxy",
    version: "1.0.0",
  });
  const transport = new StreamableHTTPClientTransport(
    new URL(EXCALIDRAW_MCP_URL),
  );
  await client.connect(transport);

  try {
    const result = await client.readResource({ uri: RESOURCE_URI });
    const content = result.contents[0];
    const html =
      "text" in content
        ? (content.text as string)
        : atob(content.blob as string);
    cachedHtml = html;

    return new NextResponse(html, {
      headers: {
        "Content-Type": "text/html",
        "Cache-Control": "private, max-age=3600",
      },
    });
  } finally {
    await client.close();
  }
}
