import { describe, expect, it } from "vitest";
import { AppError } from "../../src/domain/app-error.js";
import { type LogFields, createStderrLogger } from "../../src/logger.js";
import { runTool, toErrorResult } from "../../src/mcp/tool-result.js";

function capturingLogger() {
  const lines: string[] = [];
  return { logger: createStderrLogger((line) => lines.push(line)), lines };
}

describe("tool results", () => {
  it("AC-21 an unexpected error returns a generic INTERNAL_ERROR, and only SQLite's own message reaches the log", () => {
    const { logger, lines } = capturingLogger();
    const failure = Object.assign(new Error("no such column: amount_cents"), { code: "SQLITE_ERROR" });

    const result = toErrorResult(failure, logger, "record_payment", 3);
    const text = JSON.stringify(result);

    expect(result.isError).toBe(true);
    expect(result.structuredContent).toBeUndefined();
    expect(JSON.parse(result.content[0]?.type === "text" ? result.content[0].text : "")).toEqual({
      error: { code: "INTERNAL_ERROR", message: "An unexpected error occurred. Check the current state before retrying." },
    });
    expect(text).not.toContain("SQLITE");
    expect(text).not.toContain("no such column");

    const logged: LogFields & { level: string } = JSON.parse(lines[0] ?? "{}");
    expect(logged).toMatchObject({ level: "error", tool: "record_payment", code: "INTERNAL_ERROR", errorCode: "SQLITE_ERROR" });
    expect(logged.errorMessage).toBe("no such column: amount_cents");
  });

  it("AC-21 the message of any other unexpected error is never logged, because it could hold business data", () => {
    const { logger, lines } = capturingLogger();
    const purpose = "Rent for Morgan Ellis after eviction notice";

    toErrorResult(new TypeError(`Cannot read property of "${purpose}"`), logger, "create_assistance_request", 2);

    const logged: LogFields = JSON.parse(lines[0] ?? "{}");
    expect(logged.errorName).toBe("TypeError");
    expect(logged.errorMessage).toBeUndefined();
    expect(lines[0]).not.toContain(purpose);
    expect(lines[0]).not.toContain("Morgan Ellis");
  });

  it("returns a business error as JSON text without structured content", () => {
    const { logger, lines } = capturingLogger();
    const result = toErrorResult(
      new AppError("INVALID_TRANSITION", "Not allowed.", { currentStatus: "PAID" }),
      logger,
      "record_payment",
      1,
    );
    expect(result).toEqual({
      isError: true,
      content: [
        {
          type: "text",
          text: JSON.stringify({ error: { code: "INVALID_TRANSITION", message: "Not allowed.", details: { currentStatus: "PAID" } } }),
        },
      ],
    });
    expect(JSON.parse(lines[0] ?? "{}")).toMatchObject({ level: "info", outcome: "error", code: "INVALID_TRANSITION" });
  });

  it("logs only the tool name, outcome and duration for a successful call", () => {
    const { logger, lines } = capturingLogger();
    const result = runTool(logger, "list_funds", () => ({ funds: [{ fundId: "f", name: "Emergency Rent Fund" }] }));
    expect(result.structuredContent).toEqual({ funds: [{ fundId: "f", name: "Emergency Rent Fund" }] });
    const logged: Record<string, unknown> = JSON.parse(lines[0] ?? "{}");
    expect(Object.keys(logged).sort()).toEqual(["durationMs", "event", "level", "outcome", "time", "tool"]);
    expect(lines[0]).not.toContain("Emergency Rent Fund");
  });
});
