import { describe, expect, it } from "vitest";
import { AppError } from "../../src/domain/app-error.js";
import { type LogFields, createStderrLogger } from "../../src/logger.js";
import { runTool, toErrorResult } from "../../src/mcp/tool-result.js";

function capturingLogger() {
  const lines: string[] = [];
  return { logger: createStderrLogger((line) => lines.push(line)), lines };
}

describe("tool results", () => {
  it("AC-21 an unexpected error returns a generic INTERNAL_ERROR and logs the detail to the log only", () => {
    const { logger, lines } = capturingLogger();
    const failure = new Error("SQLITE_ERROR: no such column: amount_cents in SELECT * FROM payments");

    const result = toErrorResult(failure, logger, "record_payment", 3);
    const text = JSON.stringify(result);

    expect(result.isError).toBe(true);
    expect(result.structuredContent).toBeUndefined();
    expect(JSON.parse(result.content[0]?.type === "text" ? result.content[0].text : "")).toEqual({
      error: { code: "INTERNAL_ERROR", message: "An unexpected error occurred. Nothing was changed." },
    });
    expect(text).not.toContain("SQLITE");
    expect(text).not.toContain("SELECT");
    expect(text).not.toContain("at ");

    const logged: LogFields & { level: string } = JSON.parse(lines[0] ?? "{}");
    expect(logged).toMatchObject({ level: "error", tool: "record_payment", code: "INTERNAL_ERROR" });
    expect(logged.errorMessage).toContain("no such column");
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
