import { readConfig } from "./config.js";
import { resetDatabase } from "./database/reset.js";

const { databasePath } = readConfig();

console.log(`Warning: this deletes all data in ${databasePath} and cannot be undone.`);
console.log("Stop every MCP server that uses this database before running this command.");

resetDatabase(databasePath);

console.log(`Created a new database at ${databasePath} with seed data for 2 nonprofits.`);
