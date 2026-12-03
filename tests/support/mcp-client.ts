import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport, getDefaultEnvironment } from "@modelcontextprotocol/sdk/client/stdio.js";
import Database from "better-sqlite3";

export const MAIN_PATH = fileURLToPath(new URL("../../dist/src/main.js", import.meta.url));
export const RESET_PATH = fileURLToPath(new URL("../../dist/src/reset-database.js", import.meta.url));

export interface ConnectedClient {
  readonly client: Client;
  stderrOutput(): string;
  close(): Promise<void>;
}

export interface ToolErrorBody {
  readonly code: string;
  readonly message: string;
  readonly details?: Record<string, unknown>;
}

export async function connectClient(options: { databasePath: string; staffKey?: string }): Promise<ConnectedClient> {
  const environment: Record<string, string> = { ...getDefaultEnvironment(), EAF_DATABASE_PATH: options.databasePath };
  if (options.staffKey !== undefined) {
    environment["EAF_STAFF_KEY"] = options.staffKey;
  }
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [MAIN_PATH],
    env: environment,
    stderr: "pipe",
  });
  let stderr = "";
  transport.stderr?.on("data", (chunk: Buffer) => {
    stderr += chunk.toString("utf8");
  });

  const client = new Client({ name: "emergency-assistance-tests", version: "1.0.0" });
  try {
    await client.connect(transport);
  } catch (error) {
    await transport.close();
    throw error;
  }
  // Listing the tools first makes the SDK client check every structured result against the advertised output schema.
  await client.listTools();
  return { client, stderrOutput: () => stderr, close: () => client.close() };
}

export function textOf(result: unknown): string {
  if (typeof result !== "object" || result === null || !("content" in result) || !Array.isArray(result.content)) {
    throw new Error("The tool result has no content.");
  }
  const [first] = result.content;
  if (typeof first !== "object" || first === null || !("text" in first) || typeof first.text !== "string") {
    throw new Error("The tool result has no text content.");
  }
  return first.text;
}

export function toolErrorOf(result: unknown): ToolErrorBody {
  const parsed: unknown = JSON.parse(textOf(result));
  if (typeof parsed !== "object" || parsed === null || !("error" in parsed)) {
    throw new Error(`Expected a business error, received: ${textOf(result)}`);
  }
  const { error } = parsed;
  if (typeof error !== "object" || error === null || !("code" in error) || !("message" in error)) {
    throw new Error("The business error has no code or message.");
  }
  return {
    code: String(error.code),
    message: String(error.message),
    ...("details" in error && typeof error.details === "object" && error.details !== null
      ? { details: { ...error.details } }
      : {}),
  };
}

export function structuredOf(result: unknown): Record<string, unknown> {
  if (typeof result !== "object" || result === null || !("structuredContent" in result)) {
    throw new Error(`Expected structured content, received: ${textOf(result)}`);
  }
  const { structuredContent } = result;
  if (typeof structuredContent !== "object" || structuredContent === null) {
    throw new Error("The structured content is not an object.");
  }
  return { ...structuredContent };
}

export function readDatabase<Result>(path: string, read: (connection: Database.Database) => Result): Result {
  const connection = new Database(path, { readonly: true, fileMustExist: true });
  try {
    return read(connection);
  } finally {
    connection.close();
  }
}

export function countRows(path: string, table: "assistance_requests" | "payments"): number {
  return readDatabase(path, (connection) => {
    const row = connection.prepare<[], { total: number }>(`SELECT COUNT(*) AS total FROM ${table}`).get();
    return row?.total ?? 0;
  });
}

export function dumpBusinessRows(path: string): string {
  return readDatabase(path, (connection) =>
    JSON.stringify([
      connection.prepare("SELECT * FROM assistance_requests ORDER BY id").all(),
      connection.prepare("SELECT * FROM payments ORDER BY id").all(),
    ]),
  );
}

export function requestIdOf(result: unknown): string {
  const request = structuredOf(result)["request"];
  if (typeof request !== "object" || request === null || !("requestId" in request) || typeof request.requestId !== "string") {
    throw new Error("The result has no request ID.");
  }
  return request.requestId;
}
