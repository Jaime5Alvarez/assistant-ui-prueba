import { createMCPClient } from "@ai-sdk/mcp";
import { openai } from "@ai-sdk/openai";
import { frontendTools } from "@assistant-ui/react-ai-sdk";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import {
  JSONSchema7,
  streamText,
  convertToModelMessages,
  type UIMessage,
} from "ai";

const EXCALIDRAW_MCP_URL = "https://excalidraw-mcp-ebon.vercel.app/mcp";

export async function POST(req: Request) {
  const {
    messages,
    system,
    tools,
  }: {
    messages: UIMessage[];
    system?: string;
    tools?: Record<string, { description?: string; parameters: JSONSchema7 }>;
  } = await req.json();

  const mcpClient = await createMCPClient({
    transport: new StreamableHTTPClientTransport(new URL(EXCALIDRAW_MCP_URL)),
  });

  const mcpTools = await mcpClient.tools();

  const result = streamText({
    model: openai.responses("gpt-5.2"),
    messages: await convertToModelMessages(messages),
    system,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    tools: {
      ...frontendTools(tools ?? {}),
      ...(mcpTools as any),
    },
    providerOptions: {
      openai: {
        reasoningEffort: "low",
        reasoningSummary: "auto",
      },
    },
    onFinish: () => mcpClient.close(),
  });

  return result.toUIMessageStreamResponse({
    sendReasoning: true,
  });
}
