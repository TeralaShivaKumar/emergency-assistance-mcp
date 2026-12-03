import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { readConfig } from "./config.js";
import { DatabaseStartupError, openDatabase } from "./database/open-database.js";
import { createStderrLogger } from "./logger.js";
import { createMcpServer } from "./mcp/create-server.js";
import { createServices } from "./services/create-services.js";

const config = readConfig();
const logger = createStderrLogger();

try {
  const connection = openDatabase(config.databasePath);
  process.on("exit", () => connection.close());

  const services = createServices(connection);
  if (config.staffKey === undefined) {
    logger.log("warn", "staff_key_missing");
  } else if (services.staff.findByFixtureKey(config.staffKey) === undefined) {
    logger.log("warn", "staff_key_unknown");
  }

  const server = createMcpServer({ services, staffKey: config.staffKey, logger });
  await server.connect(new StdioServerTransport());
  logger.log("info", "server_started");
} catch (error) {
  if (error instanceof DatabaseStartupError) {
    process.stderr.write(`${error.message}\n`);
  } else {
    logger.log("error", "server_start_failed", error instanceof Error ? { errorName: error.name, errorMessage: error.message } : {});
  }
  process.exitCode = 1;
}
