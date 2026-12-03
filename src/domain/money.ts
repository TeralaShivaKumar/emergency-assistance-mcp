import { AppError } from "./app-error.js";

export interface Money {
  readonly cents: number;
  readonly usd: string;
}

export function assertSafeCents(cents: number): number {
  if (!Number.isSafeInteger(cents)) {
    throw new AppError("INTERNAL_ERROR", "A monetary value is outside the safe integer range.");
  }
  return cents;
}

export function formatUsd(cents: number): string {
  assertSafeCents(cents);
  const sign = cents < 0 ? "-" : "";
  const absoluteCents = Math.abs(cents);
  const remainingCents = absoluteCents % 100;
  const wholeDollars = (absoluteCents - remainingCents) / 100;
  return `${sign}${wholeDollars}.${String(remainingCents).padStart(2, "0")}`;
}

export function toMoney(cents: number): Money {
  return { cents: assertSafeCents(cents), usd: formatUsd(cents) };
}

export function sumCents(values: readonly number[]): number {
  return assertSafeCents(values.reduce((total, value) => total + assertSafeCents(value), 0));
}
