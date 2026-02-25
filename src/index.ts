#!/usr/bin/env node
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { CallToolRequestSchema, ErrorCode, ListToolsRequestSchema, McpError } from "@modelcontextprotocol/sdk/types.js";

import { loadConfig } from "./config.js";
import { toToolErrorResult } from "./errors.js";
import { GrokClient } from "./grokClient.js";
import { HttpClient } from "./httpClient.js";
import { log } from "./logger.js";
import { createTools } from "./tools.js";

async function main(): Promise<void> {
  const config = loadConfig();

  const httpClient = new HttpClient({
    baseUrl: config.grokBaseUrl,
    apiToken: config.grokApiToken,
    timeoutMs: config.requestTimeoutMs
  });

  const grokClient = new GrokClient(httpClient);
  const tools = createTools({
    models: config.models,
    toolTimeouts: config.toolTimeouts
  });
  const toolMap = new Map<string, (typeof tools)[number]>(tools.map((tool) => [tool.name, tool]));

  const server = new Server(
    {
      name: "grok2api-mcp",
      version: "1.0.0"
    },
    {
      capabilities: {
        tools: {}
      }
    }
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => {
    return {
      tools: tools.map((tool) => ({
        name: tool.name,
        description: tool.description,
        inputSchema: tool.inputSchema
      }))
    };
  });

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const toolName = request.params.name;
    const tool = toolMap.get(toolName);

    if (!tool) {
      throw new McpError(ErrorCode.InvalidParams, `Unknown tool: ${toolName}`);
    }

    const parsedArgs = tool.argsSchema.safeParse(request.params.arguments ?? {});
    if (!parsedArgs.success) {
      return toToolErrorResult(parsedArgs.error);
    }

    try {
      return await tool.handler(parsedArgs.data, { grok: grokClient });
    } catch (error) {
      log.error(`Tool execution failed: ${toolName}`, {
        error: error instanceof Error ? error.message : String(error)
      });
      return toToolErrorResult(error);
    }
  });

  const transport = new StdioServerTransport();
  await server.connect(transport);

  log.info("grok2api-mcp server started on stdio", {
    baseUrl: config.grokBaseUrl,
    requestTimeoutMs: config.requestTimeoutMs,
    models: config.models,
    toolTimeouts: config.toolTimeouts
  });
}

process.on("unhandledRejection", (reason) => {
  log.error("Unhandled promise rejection", {
    reason: reason instanceof Error ? reason.message : String(reason)
  });
});

process.on("uncaughtException", (error) => {
  log.error("Uncaught exception", {
    error: error.message,
    stack: error.stack
  });
  process.exit(1);
});

main().catch((error) => {
  log.error("Failed to start grok2api-mcp", {
    error: error instanceof Error ? error.message : String(error)
  });
  process.exit(1);
});
