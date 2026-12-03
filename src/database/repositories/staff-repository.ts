import { AppError } from "../../domain/app-error.js";
import { type StaffRole, isStaffRole } from "../../domain/permissions.js";
import type { Connection } from "../open-database.js";

export interface StaffMemberRecord {
  readonly id: string;
  readonly nonprofitId: string;
  readonly role: StaffRole;
}

interface StaffMemberRow {
  id: string;
  nonprofitId: string;
  role: string;
}

export class StaffRepository {
  private readonly findByFixtureKeyStatement;

  constructor(connection: Connection) {
    this.findByFixtureKeyStatement = connection.prepare<[string], StaffMemberRow>(
      "SELECT id, nonprofit_id AS nonprofitId, role FROM staff_members WHERE fixture_key = ?",
    );
  }

  findByFixtureKey(fixtureKey: string): StaffMemberRecord | undefined {
    const row = this.findByFixtureKeyStatement.get(fixtureKey);
    if (row === undefined) {
      return undefined;
    }
    if (!isStaffRole(row.role)) {
      throw new AppError("INTERNAL_ERROR", "A staff member has an unknown role.");
    }
    return { id: row.id, nonprofitId: row.nonprofitId, role: row.role };
  }
}
