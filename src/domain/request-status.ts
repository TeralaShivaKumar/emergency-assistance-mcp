import { AppError } from "./app-error.js";

export const REQUEST_STATUSES = ["PENDING", "APPROVED", "REJECTED", "PAID"] as const;

export type RequestStatus = (typeof REQUEST_STATUSES)[number];

export type RequestAction = "approve" | "reject" | "recordPayment";

const TRANSITIONS: Readonly<Record<RequestAction, { readonly from: RequestStatus; readonly to: RequestStatus }>> = {
  approve: { from: "PENDING", to: "APPROVED" },
  reject: { from: "PENDING", to: "REJECTED" },
  recordPayment: { from: "APPROVED", to: "PAID" },
};

export function nextStatus(action: RequestAction, currentStatus: RequestStatus): RequestStatus {
  const transition = TRANSITIONS[action];
  if (currentStatus !== transition.from) {
    throw new AppError(
      "INVALID_TRANSITION",
      `A request with status ${currentStatus} cannot be changed by this action.`,
      { currentStatus },
    );
  }
  return transition.to;
}

export function isRequestStatus(value: string): value is RequestStatus {
  return REQUEST_STATUSES.some((status) => status === value);
}
