import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { Logger } from "../logger.js";
import { resolveCaller } from "../services/caller.js";
import type { Services } from "../services/create-services.js";
import { presentFundBalance, presentRequest, presentTotals } from "./tool-output.js";
import { runTool } from "./tool-result.js";
import { inputShapes, outputShapes } from "./tool-schemas.js";

export interface ToolContext {
  readonly services: Services;
  readonly staffKey: string | undefined;
  readonly logger: Logger;
}

const READ_ONLY = { readOnlyHint: true, destructiveHint: false, openWorldHint: false };
const WRITE = { readOnlyHint: false, destructiveHint: false, openWorldHint: false };

export function registerTools(server: McpServer, context: ToolContext): void {
  const { services, logger } = context;
  // The caller is resolved on every call from the server's own configuration, never from tool arguments.
  const caller = () => resolveCaller(services.staff, context.staffKey);

  server.registerTool(
    "list_participants",
    {
      title: "List participants",
      description: "List the participants in your nonprofit. Use a participant ID when submitting a request.",
      inputSchema: inputShapes.none,
      outputSchema: outputShapes.participants,
      annotations: READ_ONLY,
    },
    () =>
      runTool(logger, "list_participants", () => ({
        participants: services.directory
          .listParticipants(caller())
          .map((participant) => ({ participantId: participant.id, fullName: participant.fullName })),
      })),
  );

  server.registerTool(
    "list_funds",
    {
      title: "List funds",
      description: "List the grant funds in your nonprofit. Use a fund ID when submitting a request.",
      inputSchema: inputShapes.none,
      outputSchema: outputShapes.funds,
      annotations: READ_ONLY,
    },
    () =>
      runTool(logger, "list_funds", () => ({
        funds: services.directory.listFunds(caller()).map((fund) => ({ fundId: fund.id, name: fund.name })),
      })),
  );

  server.registerTool(
    "get_funding_summary",
    {
      title: "Get funding summary",
      description: "Show the balance of each fund in your nonprofit, and the nonprofit totals. Amounts are in USD.",
      inputSchema: inputShapes.none,
      outputSchema: outputShapes.fundingSummary,
      annotations: READ_ONLY,
    },
    () =>
      runTool(logger, "get_funding_summary", () => {
        const summary = services.funding.getSummary(caller());
        return { funds: summary.funds.map(presentFundBalance), totals: presentTotals(summary.totals) };
      }),
  );

  server.registerTool(
    "create_assistance_request",
    {
      title: "Create assistance request",
      description:
        "Submit an assistance request for a participant. Case workers only. The request starts as PENDING and reserves no money. amountCents is in cents, so 30000 is $300.00.",
      inputSchema: inputShapes.createRequest,
      outputSchema: outputShapes.request,
      annotations: WRITE,
    },
    (input) =>
      runTool(logger, "create_assistance_request", () => ({
        request: presentRequest(services.requests.create(caller(), input)),
      })),
  );

  server.registerTool(
    "approve_assistance_request",
    {
      title: "Approve assistance request",
      description:
        "Approve a PENDING request and reserve its full amount from its fund. Program managers only. Fails without any change if the fund does not have enough available.",
      inputSchema: inputShapes.requestId,
      outputSchema: outputShapes.requestWithFund,
      annotations: WRITE,
    },
    ({ requestId }) =>
      runTool(logger, "approve_assistance_request", () => {
        const { request, fund } = services.requests.approve(caller(), requestId);
        return { request: presentRequest(request), fund: presentFundBalance(fund) };
      }),
  );

  server.registerTool(
    "reject_assistance_request",
    {
      title: "Reject assistance request",
      description: "Reject a PENDING request. Program managers only. Fund balances do not change.",
      inputSchema: inputShapes.requestId,
      outputSchema: outputShapes.request,
      annotations: WRITE,
    },
    ({ requestId }) =>
      runTool(logger, "reject_assistance_request", () => ({
        request: presentRequest(services.requests.reject(caller(), requestId)),
      })),
  );

  server.registerTool(
    "record_payment",
    {
      title: "Record payment",
      description:
        "Record the simulated payment of an APPROVED request for its full amount. Finance only. Works once per request.",
      inputSchema: inputShapes.requestId,
      outputSchema: outputShapes.requestWithFund,
      annotations: WRITE,
    },
    ({ requestId }) =>
      runTool(logger, "record_payment", () => {
        const { request, fund } = services.requests.recordPayment(caller(), requestId);
        return { request: presentRequest(request), fund: presentFundBalance(fund) };
      }),
  );

  server.registerTool(
    "get_assistance_request",
    {
      title: "Get assistance request",
      description: "Get one request with its status, decision and payment.",
      inputSchema: inputShapes.requestId,
      outputSchema: outputShapes.request,
      annotations: READ_ONLY,
    },
    ({ requestId }) =>
      runTool(logger, "get_assistance_request", () => ({
        request: presentRequest(services.requests.get(caller(), requestId)),
      })),
  );

  server.registerTool(
    "list_assistance_requests",
    {
      title: "List assistance requests",
      description: "List your nonprofit's requests, newest first. Optionally filter by status.",
      inputSchema: inputShapes.listRequests,
      outputSchema: outputShapes.requests,
      annotations: READ_ONLY,
    },
    ({ status }) =>
      runTool(logger, "list_assistance_requests", () => ({
        requests: services.requests.list(caller(), status).map(presentRequest),
      })),
  );
}
