import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { getDefaultEnvironment } from "@modelcontextprotocol/sdk/client/stdio.js";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { resetDatabase } from "../../src/database/reset.js";
import { SEED_FUNDS, SEED_NONPROFITS, SEED_PARTICIPANTS, SEED_STAFF } from "../../src/database/seed-data.js";
import { assertFinancialInvariants } from "../support/financial-invariants.js";
import {
  type ConnectedClient,
  MAIN_PATH,
  connectClient,
  countRows,
  dumpBusinessRows,
  readDatabase,
  requestIdOf,
  structuredOf,
  textOf,
  toolErrorOf,
} from "../support/mcp-client.js";
import { createTemporaryDirectory } from "../support/test-database.js";

const TOOL_NAMES = [
  "list_participants",
  "list_funds",
  "get_funding_summary",
  "create_assistance_request",
  "approve_assistance_request",
  "reject_assistance_request",
  "record_payment",
  "get_assistance_request",
  "list_assistance_requests",
];

const READ_ONLY_TOOLS = ["list_participants", "list_funds", "get_funding_summary", "get_assistance_request", "list_assistance_requests"];

const VALID_REQUEST = {
  participantId: SEED_PARTICIPANTS.morganEllis.id,
  fundId: SEED_FUNDS.emergencyRent.id,
  purpose: "December rent",
  amountCents: 30_000,
};

let directory: { path: string; remove(): void };
let databasePath: string;
const openClients: ConnectedClient[] = [];

beforeEach(() => {
  directory = createTemporaryDirectory();
  databasePath = join(directory.path, "mcp.db");
  resetDatabase(databasePath);
});

afterEach(async () => {
  await Promise.all(openClients.splice(0).map((connected) => connected.close()));
  readDatabase(databasePath, assertFinancialInvariants);
  directory.remove();
});

async function connectAs(staffKey?: string): Promise<ConnectedClient> {
  const connected = await connectClient(staffKey === undefined ? { databasePath } : { databasePath, staffKey });
  openClients.push(connected);
  return connected;
}

function validArgumentsFor(tool: string): Record<string, unknown> {
  if (tool === "create_assistance_request") {
    return VALID_REQUEST;
  }
  if (["approve_assistance_request", "reject_assistance_request", "record_payment", "get_assistance_request"].includes(tool)) {
    return { requestId: randomUUID() };
  }
  return {};
}

describe("MCP server over stdio", () => {
  it("lists exactly the nine tools, each with input and output schemas", async () => {
    const { client } = await connectAs(SEED_STAFF.communityBridgeCaseWorker.fixtureKey);
    const { tools } = await client.listTools();

    expect(tools.map((tool) => tool.name)).toEqual(TOOL_NAMES);
    for (const tool of tools) {
      expect(tool.description, tool.name).toBeTruthy();
      expect(tool.inputSchema.type, tool.name).toBe("object");
      expect(tool.outputSchema?.type, tool.name).toBe("object");
      expect(tool.annotations?.readOnlyHint, tool.name).toBe(READ_ONLY_TOOLS.includes(tool.name));
    }
  });

  it.each([
    ["an unset", undefined],
    ["a blank", "   "],
    ["an unknown", "unknown-staff"],
  ])("AC-17 with %s staff key, tools are listed but every tool call returns UNAUTHENTICATED", async (_case, staffKey) => {
    const { client } = await connectAs(staffKey);
    expect((await client.listTools()).tools).toHaveLength(9);

    for (const tool of TOOL_NAMES) {
      const result = await client.callTool({ name: tool, arguments: validArgumentsFor(tool) });
      expect(result.isError, tool).toBe(true);
      expect(toolErrorOf(result).code, tool).toBe("UNAUTHENTICATED");
    }
    expect(countRows(databasePath, "assistance_requests")).toBe(0);
  });

  it.each([
    ["amountCents 0", { ...VALID_REQUEST, amountCents: 0 }],
    ["amountCents -100", { ...VALID_REQUEST, amountCents: -100 }],
    ["amountCents 12.5", { ...VALID_REQUEST, amountCents: 12.5 }],
    ['amountCents "300"', { ...VALID_REQUEST, amountCents: "300" }],
    ["amountCents 100000001", { ...VALID_REQUEST, amountCents: 100_000_001 }],
    ["missing fundId", { participantId: VALID_REQUEST.participantId, purpose: "Rent", amountCents: 100 }],
    ["whitespace-only purpose", { ...VALID_REQUEST, purpose: " \t\n " }],
    ["501-character purpose", { ...VALID_REQUEST, purpose: "x".repeat(501) }],
    ["purpose of only a null character", { ...VALID_REQUEST, purpose: "\u0000" }],
    ["readable key instead of a UUID", { ...VALID_REQUEST, participantId: "cb-participant-1" }],
    ["version 1 UUID", { ...VALID_REQUEST, fundId: "c232ab00-9414-11ec-b3c8-9f6bdeced846" }],
  ])("AC-18 rejects %s with the SDK input validation error and writes nothing", async (_case, args) => {
    const { client } = await connectAs(SEED_STAFF.communityBridgeCaseWorker.fixtureKey);
    const result = await client.callTool({ name: "create_assistance_request", arguments: args });

    expect(result.isError).toBe(true);
    expect(textOf(result)).toMatch(
      /^MCP error -32602: Input validation error: Invalid arguments for tool create_assistance_request:/,
    );
    expect(countRows(databasePath, "assistance_requests")).toBe(0);
  });

  it("AC-19 extra identity arguments are ignored and grant nothing", async () => {
    const { client } = await connectAs(SEED_STAFF.communityBridgeCaseWorker.fixtureKey);
    const created = await client.callTool({
      name: "create_assistance_request",
      arguments: {
        ...VALID_REQUEST,
        role: "PROGRAM_MANAGER",
        nonprofitId: SEED_NONPROFITS.harborLightsAid.id,
        staffId: SEED_STAFF.harborLightsProgramManager.id,
      },
    });
    expect(structuredOf(created)["request"]).toMatchObject({
      createdBy: SEED_STAFF.communityBridgeCaseWorker.id,
      status: "PENDING",
    });

    const stored = readDatabase(databasePath, (connection) =>
      connection.prepare<[], { nonprofitId: string }>("SELECT nonprofit_id AS nonprofitId FROM assistance_requests").all(),
    );
    expect(stored).toEqual([{ nonprofitId: SEED_NONPROFITS.communityBridge.id }]);

    const approval = await client.callTool({
      name: "approve_assistance_request",
      arguments: { requestId: requestIdOf(created), role: "PROGRAM_MANAGER" },
    });
    expect(toolErrorOf(approval)).toMatchObject({ code: "FORBIDDEN", details: { requiredRole: "PROGRAM_MANAGER" } });
  });

  it("AC-20 every successful result matches its advertised output schema, and business errors use the agreed format", async () => {
    const caseWorker = await connectAs(SEED_STAFF.communityBridgeCaseWorker.fixtureKey);
    const manager = await connectAs(SEED_STAFF.communityBridgeProgramManager.fixtureKey);
    const finance = await connectAs(SEED_STAFF.communityBridgeFinance.fixtureKey);

    const requestId = requestIdOf(
      await caseWorker.client.callTool({ name: "create_assistance_request", arguments: VALID_REQUEST }),
    );
    const rejectId = requestIdOf(
      await caseWorker.client.callTool({ name: "create_assistance_request", arguments: VALID_REQUEST }),
    );
    const results = [
      await caseWorker.client.callTool({ name: "list_participants", arguments: {} }),
      await caseWorker.client.callTool({ name: "list_funds", arguments: {} }),
      await caseWorker.client.callTool({ name: "list_assistance_requests", arguments: { status: "PENDING" } }),
      await manager.client.callTool({ name: "approve_assistance_request", arguments: { requestId } }),
      await manager.client.callTool({ name: "reject_assistance_request", arguments: { requestId: rejectId } }),
      await finance.client.callTool({ name: "record_payment", arguments: { requestId } }),
      await finance.client.callTool({ name: "get_assistance_request", arguments: { requestId } }),
      await finance.client.callTool({ name: "get_funding_summary", arguments: {} }),
    ];
    for (const result of results) {
      expect(result.isError ?? false).toBe(false);
      expect(result.structuredContent).toBeDefined();
      expect(JSON.parse(textOf(result))).toEqual(result.structuredContent);
    }

    const forbidden = await caseWorker.client.callTool({ name: "approve_assistance_request", arguments: { requestId } });
    expect(forbidden.isError).toBe(true);
    expect(forbidden.structuredContent).toBeUndefined();
    expect(JSON.parse(textOf(forbidden))).toEqual({
      error: {
        code: "FORBIDDEN",
        message: "Your role is not allowed to perform this action.",
        details: { requiredRole: "PROGRAM_MANAGER" },
      },
    });
  });

  it("AC-22 a request is still there after the server restarts without a reset", async () => {
    const first = await connectAs(SEED_STAFF.communityBridgeCaseWorker.fixtureKey);
    const created = await first.client.callTool({ name: "create_assistance_request", arguments: VALID_REQUEST });
    await first.close();

    const second = await connectAs(SEED_STAFF.communityBridgeFinance.fixtureKey);
    const fetched = await second.client.callTool({
      name: "get_assistance_request",
      arguments: { requestId: requestIdOf(created) },
    });
    expect(structuredOf(fetched)["request"]).toEqual(structuredOf(created)["request"]);
  });

  it("AC-27 the demonstration flow works end to end with the fixture identities", async () => {
    const caseWorker = await connectAs(SEED_STAFF.communityBridgeCaseWorker.fixtureKey);
    const manager = await connectAs(SEED_STAFF.communityBridgeProgramManager.fixtureKey);
    const finance = await connectAs(SEED_STAFF.communityBridgeFinance.fixtureKey);

    expect((await caseWorker.client.listTools()).tools.map((tool) => tool.name)).toEqual(TOOL_NAMES);

    const requestId = requestIdOf(
      await caseWorker.client.callTool({ name: "create_assistance_request", arguments: VALID_REQUEST }),
    );

    await manager.client.callTool({ name: "approve_assistance_request", arguments: { requestId } });
    const paid = structuredOf(await finance.client.callTool({ name: "record_payment", arguments: { requestId } }));
    expect(paid["request"]).toMatchObject({ status: "PAID", decidedBy: SEED_STAFF.communityBridgeProgramManager.id });

    const summary = structuredOf(await finance.client.callTool({ name: "get_funding_summary", arguments: {} }));
    expect(summary["funds"]).toContainEqual({
      fundId: SEED_FUNDS.emergencyRent.id,
      name: "Emergency Rent Fund",
      allocation: { cents: 1_000_000, usd: "10000.00" },
      committed: { cents: 0, usd: "0.00" },
      paid: { cents: 30_000, usd: "300.00" },
      available: { cents: 970_000, usd: "9700.00" },
    });
  });

  it("AC-27 the server writes only MCP messages to stdout, and its logs hold no business data", async () => {
    const child = spawn(process.execPath, [MAIN_PATH], {
      env: { ...getDefaultEnvironment(), EAF_DATABASE_PATH: databasePath, EAF_STAFF_KEY: SEED_STAFF.communityBridgeCaseWorker.fixtureKey },
      stdio: ["pipe", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk: Buffer) => (stdout += chunk.toString("utf8")));
    child.stderr.on("data", (chunk: Buffer) => (stderr += chunk.toString("utf8")));

    const secretPurpose = "Sensitive purpose text that must never be logged";
    const messages = [
      { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "raw", version: "1" } } },
      { jsonrpc: "2.0", method: "notifications/initialized" },
      { jsonrpc: "2.0", id: 2, method: "tools/list" },
      { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "create_assistance_request", arguments: { ...VALID_REQUEST, purpose: secretPurpose } } },
      { jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "approve_assistance_request", arguments: { requestId: randomUUID() } } },
    ];
    child.stdin.write(messages.map((message) => JSON.stringify(message)).join("\n") + "\n");

    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`No response to request 4. stdout: ${stdout}`)), 10_000);
      child.stdout.on("data", () => {
        if (stdout.includes('"id":4')) {
          clearTimeout(timer);
          resolve();
        }
      });
    });
    child.stdin.end();
    await new Promise((resolve) => child.on("close", resolve));

    const lines = stdout.split("\n").filter((line) => line.trim() !== "");
    expect(lines.length).toBeGreaterThanOrEqual(4);
    for (const line of lines) {
      expect(JSON.parse(line)).toMatchObject({ jsonrpc: "2.0" });
    }
    expect(stderr).toContain('"event":"tool_call"');
    expect(stderr).not.toContain(secretPurpose);
    expect(stderr).not.toContain("Morgan Ellis");
    expect(stderr).not.toContain("30000");
  });
});

describe("startup does not change data", () => {
  it("AC-23 starting the server and reading leaves every business record unchanged", async () => {
    const before = readDatabase(databasePath, (connection) =>
      JSON.stringify(["nonprofits", "staff_members", "participants", "funds"].map((table) => connection.prepare(`SELECT * FROM ${table} ORDER BY id`).all())),
    );
    const beforeBusiness = dumpBusinessRows(databasePath);
    const { client } = await connectAs(SEED_STAFF.communityBridgeFinance.fixtureKey);
    await client.callTool({ name: "get_funding_summary", arguments: {} });
    await client.callTool({ name: "list_assistance_requests", arguments: {} });

    expect(
      readDatabase(databasePath, (connection) =>
        JSON.stringify(["nonprofits", "staff_members", "participants", "funds"].map((table) => connection.prepare(`SELECT * FROM ${table} ORDER BY id`).all())),
      ),
    ).toBe(before);
    expect(dumpBusinessRows(databasePath)).toBe(beforeBusiness);
  });
});
