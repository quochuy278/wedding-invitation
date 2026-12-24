import "server-only";

export type SharedInvitationErrorReason =
  | "notFound"
  | "closed"
  | "expired"
  | "conflict"
  | "invalidDeadline"
  | "addressNotFound";

export class SharedInvitationError extends Error {
  constructor(public readonly reason: SharedInvitationErrorReason) {
    super(reason);
    this.name = "SharedInvitationError";
  }
}

export class InvitationCreationError extends Error {
  constructor(
    public readonly reason:
      | "addressNotFound"
      | "contactConflict"
      | "duplicateInvitation"
      | "expiredDeadline",
    public readonly fields: string[],
  ) {
    super(reason);
    this.name = "InvitationCreationError";
  }
}
