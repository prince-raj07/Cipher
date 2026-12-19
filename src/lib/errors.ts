export type FailureKind = "quota" | "rate_limit" | "auth" | "timeout" | "server" | "bad_request" | "network";

export class ProviderError extends Error {
  kind: FailureKind;
  retryAfter?: number;

  constructor(kind: FailureKind, message?: string, retryAfter?: number) {
    super(message ?? kind);
    this.name = "ProviderError";
    this.kind = kind;
    this.retryAfter = retryAfter;
  }
}
