import { AppError } from "./app-error.js";

export const STAFF_ROLES = ["CASE_WORKER", "PROGRAM_MANAGER", "FINANCE"] as const;

export type StaffRole = (typeof STAFF_ROLES)[number];

export type Operation = "readRecords" | "createRequest" | "decideRequest" | "recordPayment";

const ALLOWED_ROLES: Readonly<Record<Operation, readonly StaffRole[]>> = {
  readRecords: STAFF_ROLES,
  createRequest: ["CASE_WORKER"],
  decideRequest: ["PROGRAM_MANAGER"],
  recordPayment: ["FINANCE"],
};

export function isPermitted(role: StaffRole, operation: Operation): boolean {
  return ALLOWED_ROLES[operation].includes(role);
}

export function assertPermitted(role: StaffRole, operation: Operation): void {
  if (!isPermitted(role, operation)) {
    throw new AppError("FORBIDDEN", "Your role is not allowed to perform this action.", {
      requiredRole: ALLOWED_ROLES[operation].join(" or "),
    });
  }
}

export function isStaffRole(value: string): value is StaffRole {
  return STAFF_ROLES.some((role) => role === value);
}
