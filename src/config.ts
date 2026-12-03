import { resolve } from "node:path";

export const DEFAULT_DATABASE_PATH = "data/emergency-assistance.db";

export interface ServerConfig {
  readonly staffKey: string | undefined;
  readonly databasePath: string;
}

export function readConfig(environment: NodeJS.ProcessEnv = process.env): ServerConfig {
  const staffKey = environment["EAF_STAFF_KEY"]?.trim();
  const databasePath = environment["EAF_DATABASE_PATH"]?.trim();
  return {
    staffKey: staffKey === undefined || staffKey === "" ? undefined : staffKey,
    databasePath: resolve(databasePath === undefined || databasePath === "" ? DEFAULT_DATABASE_PATH : databasePath),
  };
}
