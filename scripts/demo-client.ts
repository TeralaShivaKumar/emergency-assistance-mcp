import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport, getDefaultEnvironment } from "@modelcontextprotocol/sdk/client/stdio.js";
import { z } from "zod";
import { resetDatabase } from "../src/database/reset.js";
import { outputShapes } from "../src/mcp/tool-schemas.js";

const MAIN_PATH = fileURLToPath(new URL("../src/main.js", import.meta.url));

const participantsResult = z.object(outputShapes.participants);
const fundsResult = z.object(outputShapes.funds);
const requestResult = z.object(outputShapes.request);
const requestWithFundResult = z.object(outputShapes.requestWithFund);
const fundingSummaryResult = z.object(outputShapes.fundingSummary);

async function connectAs(staffKey: string, databasePath: string): Promise<Client> {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [MAIN_PATH],
    env: { ...getDefaultEnvironment(), EAF_STAFF_KEY: staffKey, EAF_DATABASE_PATH: databasePath },
    stderr: "ignore",
  });
  const client = new Client({ name: "emergency-assistance-demo", version: "1.0.0" });
  try {
    await client.connect(transport);
  } catch (error) {
    await transport.close();
    throw error;
  }
  return client;
}

async function callTool<Schema extends z.ZodType>(
  client: Client,
  name: string,
  args: Record<string, unknown>,
  schema: Schema,
): Promise<z.infer<Schema>> {
  const result = await client.callTool({ name, arguments: args });
  if (result.isError === true) {
    throw new Error(`${name} failed: ${JSON.stringify(result.content)}`);
  }
  return schema.parse(result.structuredContent);
}

const temporaryDirectory = mkdtempSync(join(tmpdir(), "emergency-assistance-demo-"));
const databasePath = join(temporaryDirectory, "demo.db");
const clients: Client[] = [];

try {
  resetDatabase(databasePath);
  console.log("Emergency Assistance Funding MCP Server demonstration");
  console.log(`Using a new temporary database with seed data: ${databasePath}\n`);

  const caseWorker = await connectAs("cb-case-worker", databasePath);
  clients.push(caseWorker);
  const programManager = await connectAs("cb-program-manager", databasePath);
  clients.push(programManager);
  const finance = await connectAs("cb-finance", databasePath);
  clients.push(finance);

  const { tools } = await caseWorker.listTools();
  console.log(`1. Discovered ${tools.length} tools: ${tools.map((tool) => tool.name).join(", ")}`);

  const { participants } = await callTool(caseWorker, "list_participants", {}, participantsResult);
  const { funds } = await callTool(caseWorker, "list_funds", {}, fundsResult);
  const participant = participants.find((candidate) => candidate.fullName === "Morgan Ellis");
  const fund = funds.find((candidate) => candidate.name === "Emergency Rent Fund");
  if (participant === undefined || fund === undefined) {
    throw new Error("The seed participant or fund was not found.");
  }

  const created = await callTool(
    caseWorker,
    "create_assistance_request",
    { participantId: participant.participantId, fundId: fund.fundId, purpose: "December rent", amountCents: 30_000 },
    requestResult,
  );
  console.log(
    `2. Case worker (cb-case-worker) submitted $${created.request.amount.usd} for ${participant.fullName} from ${fund.name}. Status: ${created.request.status}`,
  );

  const requestId = created.request.requestId;
  const approved = await callTool(programManager, "approve_assistance_request", { requestId }, requestWithFundResult);
  console.log(
    `3. Program manager (cb-program-manager) approved it. Status: ${approved.request.status}. ${fund.name} available: $${approved.fund.available.usd}`,
  );

  const paid = await callTool(finance, "record_payment", { requestId }, requestWithFundResult);
  console.log(`4. Finance (cb-finance) recorded the payment. Status: ${paid.request.status}`);

  const summary = await callTool(finance, "get_funding_summary", {}, fundingSummaryResult);
  console.log("5. Final funding summary");
  for (const balance of summary.funds) {
    console.log(
      `   ${balance.name}: allocation $${balance.allocation.usd}, committed $${balance.committed.usd}, paid $${balance.paid.usd}, available $${balance.available.usd}`,
    );
  }
  console.log(
    `   Nonprofit totals: allocation $${summary.totals.allocation.usd}, committed $${summary.totals.committed.usd}, paid $${summary.totals.paid.usd}, available $${summary.totals.available.usd}`,
  );

  const rent = summary.funds.find((balance) => balance.fundId === fund.fundId);
  const matchesExpectation =
    rent !== undefined && rent.committed.cents === 0 && rent.paid.cents === 30_000 && rent.available.cents === 970_000;
  console.log(
    `\nResult: ${matchesExpectation ? "matches" : "does not match"} the expected $0.00 committed, $300.00 paid and $9700.00 available.`,
  );
  process.exitCode = matchesExpectation ? 0 : 1;
} finally {
  await Promise.all(clients.map((client) => client.close()));
  rmSync(temporaryDirectory, { recursive: true, force: true });
}
