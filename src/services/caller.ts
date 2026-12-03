import type { StaffRepository } from "../database/repositories/staff-repository.js";
import { AppError } from "../domain/app-error.js";
import type { StaffRole } from "../domain/permissions.js";

export interface Caller {
  readonly staffId: string;
  readonly nonprofitId: string;
  readonly role: StaffRole;
}

export function resolveCaller(staffRepository: StaffRepository, staffKey: string | undefined): Caller {
  const staffMember = staffKey === undefined ? undefined : staffRepository.findByFixtureKey(staffKey);
  if (staffMember === undefined) {
    throw new AppError("UNAUTHENTICATED", "No known staff identity is configured for this server.");
  }
  return { staffId: staffMember.id, nonprofitId: staffMember.nonprofitId, role: staffMember.role };
}
