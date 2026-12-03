import type { Connection } from "../open-database.js";

export interface ParticipantRecord {
  readonly id: string;
  readonly fullName: string;
}

export class ParticipantRepository {
  private readonly listStatement;
  private readonly existsStatement;

  constructor(connection: Connection) {
    this.listStatement = connection.prepare<[string], ParticipantRecord>(
      "SELECT id, full_name AS fullName FROM participants WHERE nonprofit_id = ? ORDER BY full_name, id",
    );
    this.existsStatement = connection.prepare<[string, string], { found: number }>(
      "SELECT 1 AS found FROM participants WHERE nonprofit_id = ? AND id = ?",
    );
  }

  list(nonprofitId: string): ParticipantRecord[] {
    return this.listStatement.all(nonprofitId);
  }

  exists(nonprofitId: string, participantId: string): boolean {
    return this.existsStatement.get(nonprofitId, participantId) !== undefined;
  }
}
