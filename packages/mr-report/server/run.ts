import { spawn } from "node:child_process";

export type RunResult = { code: number; stdout: string; stderr: string };

/** Runs a command; never throws on a non-zero exit. Injected in tests. */
export type Runner = (
  cmd: string,
  args: string[],
  opts: { cwd: string; input?: string; env?: Record<string, string> },
) => Promise<RunResult>;

function collect(
  cmd: string,
  args: string[],
  cwd: string,
  input?: string,
  env?: Record<string, string>,
): Promise<{ code: number; stdout: Buffer; stderr: Buffer }> {
  return new Promise((resolve) => {
    // No input: no stdin pipe at all, so nothing can be written to a process
    // that has already exited.
    const child = spawn(cmd, args, {
      cwd,
      stdio: [input === undefined ? "ignore" : "pipe", "pipe", "pipe"],
      env: env ? { ...process.env, ...env } : process.env,
    });
    const out: Buffer[] = [];
    const err: Buffer[] = [];
    child.stdout?.on("data", (chunk: Buffer) => out.push(chunk));
    child.stderr?.on("data", (chunk: Buffer) => err.push(chunk));
    // A missing binary (e.g. glab not installed) is reported like a failed run.
    child.on("error", (error) => {
      resolve({ code: 127, stdout: Buffer.alloc(0), stderr: Buffer.from(error.message) });
    });
    child.on("close", (code) => {
      resolve({
        code: code ?? 1,
        stdout: Buffer.concat(out),
        stderr: Buffer.concat(err),
      });
    });
    if (input !== undefined && child.stdin) {
      // A command may exit before reading all of its input (EPIPE); its exit
      // code still tells the caller what happened.
      child.stdin.on("error", () => undefined);
      child.stdin.end(input);
    }
  });
}

export const runCommand: Runner = async (cmd, args, { cwd, input, env }) => {
  const result = await collect(cmd, args, cwd, input, env);
  return {
    code: result.code,
    stdout: result.stdout.toString("utf8"),
    stderr: result.stderr.toString("utf8"),
  };
};

/** Exact bytes of a command's stdout (for `git show`); throws on failure. */
export async function runBuffer(
  cmd: string,
  args: string[],
  cwd: string,
  env?: Record<string, string>,
): Promise<Buffer> {
  const result = await collect(cmd, args, cwd, undefined, env);
  if (result.code !== 0) {
    throw new Error(
      `${cmd} ${args.join(" ")} failed: ${result.stderr.toString("utf8").trim()}`,
    );
  }
  return result.stdout;
}
