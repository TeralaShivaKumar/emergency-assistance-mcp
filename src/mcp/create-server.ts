import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { type ToolContext, registerTools } from "./register-tools.js";

export const SERVER_NAME = "emergency-assistance-mcp";
export const SERVER_VERSION = "1.0.0";

export function createMcpServer(context: ToolContext): McpServer {
  const server = new McpServer({ name: SERVER_NAME, version: SERVER_VERSION });
  registerTools(server, context);
  return server;
}
