import type { StaffRole } from "../domain/permissions.js";
import type { Connection } from "./open-database.js";

export const SEED_TIMESTAMP = "2026-12-01T00:00:00.000Z";

export const SEED_NONPROFITS = {
  communityBridge: { id: "2ba5a50c-4c51-42a9-80db-f20b0df0a11b", name: "Community Bridge" },
  harborLightsAid: { id: "fa736d65-24ad-443a-93ef-872dc6493215", name: "Harbor Lights Aid" },
} as const;

interface SeedStaffMember {
  readonly id: string;
  readonly fixtureKey: string;
  readonly nonprofitId: string;
  readonly displayName: string;
  readonly role: StaffRole;
}

export const SEED_STAFF = {
  communityBridgeCaseWorker: {
    id: "15673701-df43-457b-a7ac-5661b9284f07",
    fixtureKey: "cb-case-worker",
    nonprofitId: SEED_NONPROFITS.communityBridge.id,
    displayName: "Casey Morgan",
    role: "CASE_WORKER",
  },
  communityBridgeProgramManager: {
    id: "31e0ff8a-69f0-4cea-915a-0bf40668cc29",
    fixtureKey: "cb-program-manager",
    nonprofitId: SEED_NONPROFITS.communityBridge.id,
    displayName: "Riley Chen",
    role: "PROGRAM_MANAGER",
  },
  communityBridgeFinance: {
    id: "b0723bf1-5a44-4e18-8437-a1693fdf0a42",
    fixtureKey: "cb-finance",
    nonprofitId: SEED_NONPROFITS.communityBridge.id,
    displayName: "Dana Brooks",
    role: "FINANCE",
  },
  harborLightsCaseWorker: {
    id: "f659f64d-8ccc-4a87-9f46-d44f57c9a42a",
    fixtureKey: "hl-case-worker",
    nonprofitId: SEED_NONPROFITS.harborLightsAid.id,
    displayName: "Avery Patel",
    role: "CASE_WORKER",
  },
  harborLightsProgramManager: {
    id: "4e349bca-5ca9-4459-a347-7790d7ee62c2",
    fixtureKey: "hl-program-manager",
    nonprofitId: SEED_NONPROFITS.harborLightsAid.id,
    displayName: "Jordan Lee",
    role: "PROGRAM_MANAGER",
  },
  harborLightsFinance: {
    id: "61c4b2e9-ae01-49b1-9b86-f50b6ce5751e",
    fixtureKey: "hl-finance",
    nonprofitId: SEED_NONPROFITS.harborLightsAid.id,
    displayName: "Taylor Reed",
    role: "FINANCE",
  },
} as const satisfies Record<string, SeedStaffMember>;

export const SEED_FUNDS = {
  emergencyRent: {
    id: "715213a9-7dbe-4421-8cd3-41fd2c778e87",
    nonprofitId: SEED_NONPROFITS.communityBridge.id,
    name: "Emergency Rent Fund",
    allocationCents: 1_000_000,
  },
  utilityRelief: {
    id: "e77330a8-4b69-482f-ab02-3109c090e0f5",
    nonprofitId: SEED_NONPROFITS.communityBridge.id,
    name: "Utility Relief Fund",
    allocationCents: 50_000,
  },
  transportation: {
    id: "c143fcd1-8a7d-4241-a769-9a708350b10f",
    nonprofitId: SEED_NONPROFITS.harborLightsAid.id,
    name: "Transportation Fund",
    allocationCents: 500_000,
  },
} as const;

export const SEED_PARTICIPANTS = {
  morganEllis: { id: "82f43fc9-0855-4131-994e-7a972411e37c", nonprofitId: SEED_NONPROFITS.communityBridge.id, fullName: "Morgan Ellis" },
  priyaRaman: { id: "f395f37c-7420-4054-93e3-239377c4cac6", nonprofitId: SEED_NONPROFITS.communityBridge.id, fullName: "Priya Raman" },
  marcusHale: { id: "e040e03e-07a0-481b-919d-380afad921d0", nonprofitId: SEED_NONPROFITS.communityBridge.id, fullName: "Marcus Hale" },
  lenaOrtiz: { id: "55daaa1b-a371-4d9b-9c4d-5a9aa6f5ed2f", nonprofitId: SEED_NONPROFITS.harborLightsAid.id, fullName: "Lena Ortiz" },
  samWhitaker: { id: "dfe5f8bb-3e5e-43a5-8ad9-e12f3a8c8a3a", nonprofitId: SEED_NONPROFITS.harborLightsAid.id, fullName: "Sam Whitaker" },
} as const;

export function seedDatabase(connection: Connection): void {
  const insertNonprofit = connection.prepare(
    "INSERT INTO nonprofits (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)",
  );
  const insertStaffMember = connection.prepare(
    `INSERT INTO staff_members (id, nonprofit_id, fixture_key, display_name, role, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  );
  const insertParticipant = connection.prepare(
    "INSERT INTO participants (id, nonprofit_id, full_name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
  );
  const insertFund = connection.prepare(
    `INSERT INTO funds (id, nonprofit_id, name, allocation_cents, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
  );

  for (const nonprofit of Object.values(SEED_NONPROFITS)) {
    insertNonprofit.run(nonprofit.id, nonprofit.name, SEED_TIMESTAMP, SEED_TIMESTAMP);
  }
  for (const staff of Object.values(SEED_STAFF)) {
    insertStaffMember.run(
      staff.id,
      staff.nonprofitId,
      staff.fixtureKey,
      staff.displayName,
      staff.role,
      SEED_TIMESTAMP,
      SEED_TIMESTAMP,
    );
  }
  for (const participant of Object.values(SEED_PARTICIPANTS)) {
    insertParticipant.run(participant.id, participant.nonprofitId, participant.fullName, SEED_TIMESTAMP, SEED_TIMESTAMP);
  }
  for (const fund of Object.values(SEED_FUNDS)) {
    insertFund.run(fund.id, fund.nonprofitId, fund.name, fund.allocationCents, SEED_TIMESTAMP, SEED_TIMESTAMP);
  }
}
