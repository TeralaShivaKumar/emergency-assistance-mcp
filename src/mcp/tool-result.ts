import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { AppError } from "../domain/app-error.js";
import type { Logger } from "../logger.js";

const INTERNAL_ERROR_MESSAGE = "An unexpected error occurred. Nothing was changed.";

export function runTool(logger: Logger, tool: string, produce: () => Record<string, unknown>): CallToolResult {
  const startedAt = performance.now();
  const durationMs = () => Math.round(performance.now() - startedAt);
  try {
    const output = produce();
    logger.log("info", "tool_call", { tool, outcome: "success", durationMs: durationMs() });
    return { content: [{ type: "text", text: JSON.stringify(output) }], structuredContent: output };
  } catch (error) {
    return toErrorResult(error, logger, tool, durationMs());
  }
}

export function toErrorResult(error: unknown, logger: Logger, tool: string, durationMs: number): CallToolResult {
  if (error instanceof AppError && error.code !== "INTERNAL_ERROR") {
    logger.log("info", "tool_call", { tool, outcome: "error", code: error.code, durationMs });
    return errorContent({
      code: error.code,
      message: error.message,
      ...(error.details === undefined ? {} : { details: error.details }),
    });
  }

  logger.log("error", "tool_call", {
    tool,
    outcome: "error",
    code: "INTERNAL_ERROR",
    durationMs,
    ...(error instanceof Error
      ? { errorName: error.name, errorMessage: error.message, ...(error.stack === undefined ? {} : { errorStack: error.stack }) }
      : {}),
  });
  return errorContent({ code: "INTERNAL_ERROR", message: INTERNAL_ERROR_MESSAGE });
}

// Business errors carry no structuredContent, because MCP clients check structuredContent against the success schema.
function errorContent(error: Record<string, unknown>): CallToolResult {
  return { isError: true, content: [{ type: "text", text: JSON.stringify({ error }) }] };
}
