import { describe, expect, it } from "vitest";
import { AppError } from "../../src/domain/app-error.js";
import { formatUsd, sumCents, toMoney } from "../../src/domain/money.js";

describe("money", () => {
  it("formats integer cents as a USD string without floating point rounding", () => {
    expect(formatUsd(0)).toBe("0.00");
    expect(formatUsd(5)).toBe("0.05");
    expect(formatUsd(50_001)).toBe("500.01");
    expect(formatUsd(970_000)).toBe("9700.00");
    expect(formatUsd(100_000_000_000)).toBe("1000000000.00");
    expect(formatUsd(-30_000)).toBe("-300.00");
  });

  it("keeps cents for calculation and the formatted string for display", () => {
    expect(toMoney(30_000)).toEqual({ cents: 30_000, usd: "300.00" });
  });

  it("rejects values that are not safe integers", () => {
    expect(() => formatUsd(12.5)).toThrow(AppError);
    expect(() => sumCents([Number.MAX_SAFE_INTEGER, 1])).toThrow(AppError);
  });

  it("adds cents exactly", () => {
    expect(sumCents([1, 2, 3])).toBe(6);
    expect(sumCents([])).toBe(0);
  });
});
