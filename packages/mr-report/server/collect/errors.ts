/** A user-facing stop: the message says what is wrong and what to run. */
export class CollectError extends Error {
  override name = "CollectError";
}
