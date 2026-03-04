"use client";

import { McpAppFrame } from "@/components/mcp-app-frame";
import { makeAssistantToolUI } from "@assistant-ui/react";

interface CreateViewArgs {
  elements: string;
}

export const ExcalidrawToolUI = makeAssistantToolUI<CreateViewArgs, unknown>({
  toolName: "create_view",
  render: ({ args, result }) => {
    return (
      <McpAppFrame
        args={args as Record<string, unknown>}
        result={result}
        minHeight={450}
      />
    );
  },
});
