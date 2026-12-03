import { AssistanceRequestRepository } from "../database/repositories/assistance-request-repository.js";
import { FundRepository } from "../database/repositories/fund-repository.js";
import type { Connection } from "../database/open-database.js";
import { ParticipantRepository } from "../database/repositories/participant-repository.js";
import { PaymentRepository } from "../database/repositories/payment-repository.js";
import { StaffRepository } from "../database/repositories/staff-repository.js";
import { AssistanceRequestService } from "./assistance-request-service.js";
import { DirectoryService } from "./directory-service.js";
import { FundingService } from "./funding-service.js";

export interface Services {
  readonly staff: StaffRepository;
  readonly directory: DirectoryService;
  readonly funding: FundingService;
  readonly requests: AssistanceRequestService;
}

export function createServices(connection: Connection, now: () => string = () => new Date().toISOString()): Services {
  const participants = new ParticipantRepository(connection);
  const funds = new FundRepository(connection);
  return {
    staff: new StaffRepository(connection),
    directory: new DirectoryService(participants, funds),
    funding: new FundingService(funds),
    requests: new AssistanceRequestService({
      connection,
      requests: new AssistanceRequestRepository(connection),
      payments: new PaymentRepository(connection),
      participants,
      funds,
      now,
    }),
  };
}
