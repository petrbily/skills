import { createHmac, randomBytes } from "node:crypto";

/**
 * Challenge-response identity for the report server. `open` sends a fresh
 * nonce; only a process that knows the token in the private token file can
 * answer it, and the answer is useless for any other nonce. The token itself
 * never leaves the server.
 */
export function proofFor(token: string, nonce: string): string {
  return createHmac("sha256", token).update(nonce).digest("hex");
}

export const newNonce = () => randomBytes(16).toString("hex");

/** Nonces are hex, 16–128 characters; anything else gets no proof. */
export const isNonce = (value: string | null): value is string =>
  value !== null && /^[0-9a-f]{16,128}$/.test(value);
