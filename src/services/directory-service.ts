import type { FundRecord, FundRepository } from "../database/repositories/fund-repository.js";
import type { ParticipantRecord, ParticipantRepository } from "../database/repositories/participant-repository.js";
import { assertPermitted } from "../domain/permissions.js";
import type { Caller } from "./caller.js";

export class DirectoryService {
  constructor(
    private readonly participants: ParticipantRepository,
    private readonly funds: FundRepository,
  ) {}

  listParticipants(caller: Caller): ParticipantRecord[] {
    assertPermitted(caller.role, "readRecords");
    return this.participants.list(caller.nonprofitId);
  }

  listFunds(caller: Caller): FundRecord[] {
    assertPermitted(caller.role, "readRecords");
    return this.funds.list(caller.nonprofitId);
  }
}
