// @vitest-environment node
import { tmpdir } from "node:os";
import { describe, expect, it } from "vitest";

import { runCommand } from "./run";

describe("runCommand", () => {
  it("survives a command that exits before reading its input", async () => {
    // A large input to a process that never reads stdin used to raise EPIPE.
    const result = await runCommand("sh", ["-c", "exit 3"], {
      cwd: tmpdir(),
      input: "x".repeat(8 * 1024 * 1024),
    });
    expect(result.code).toBe(3);
  });

  it("gives commands without input no stdin to write to", async () => {
    const result = await runCommand("sh", ["-c", "cat; echo done"], { cwd: tmpdir() });
    expect(result).toMatchObject({ code: 0, stdout: "done\n" });
  });
});
