// @vitest-environment node
import {
  type IncomingMessage,
  type RequestListener,
  type ServerResponse,
  createServer,
} from "node:http";
import type { AddressInfo } from "node:net";
import { describe, expect, it } from "vitest";

import type { ServerConfig } from "./config";
import { type ProbeResult, ensureServer, probe, reportUrl } from "./ensure";
import { HEALTH } from "./http";
import { proofFor } from "./identity";

const cfg: ServerConfig = {
  port: 4380,
  host: "127.0.0.1",
  reportsDir: "/tmp/mr-reports-test",
  webRoot: "/tmp/web",
};

function sequence(...results: ProbeResult[]) {
  let i = 0;
  return () => Promise.resolve(results[Math.min(i++, results.length - 1)] ?? "free");
}

const noSleep = () => Promise.resolve();

describe("ensureServer", () => {
  it("starts the server when the port is free and waits until it answers", async () => {
    let spawned = 0;
    await ensureServer(cfg, {
      probe: sequence("free", "free", "ours"),
      spawnServer: () => spawned++,
      sleep: noSleep,
    });
    expect(spawned).toBe(1);
  });

  it("does nothing when our server is already running", async () => {
    let spawned = 0;
    await ensureServer(cfg, {
      probe: sequence("ours"),
      spawnServer: () => spawned++,
      sleep: noSleep,
    });
    expect(spawned).toBe(0);
  });

  it("refuses when another program holds the port", async () => {
    let spawned = 0;
    await expect(
      ensureServer(cfg, {
        probe: sequence("other"),
        spawnServer: () => spawned++,
        sleep: noSleep,
      }),
    ).rejects.toThrow(
      "Port 4380 is used by another program. Set MR_REPORT_PORT to a free port.",
    );
    expect(spawned).toBe(0);
  });

  it("gives up with a pointer to the log when the server never answers", async () => {
    await expect(
      ensureServer(cfg, {
        probe: sequence("free"),
        spawnServer: () => undefined,
        sleep: noSleep,
      }),
    ).rejects.toThrow(
      "The report server did not start; see /tmp/mr-reports-test/server.log",
    );
  });
});

describe("probe", () => {
  async function listen(handler: RequestListener) {
    const server = createServer(handler);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    return { server, port: (server.address() as AddressInfo).port };
  }

  /** A server that answers the nonce challenge with the given token. */
  const answering = (token: string) => (req: IncomingMessage, res: ServerResponse) => {
    const nonce = new URL(req.url ?? "/", "http://x").searchParams.get("nonce") ?? "";
    res.end(JSON.stringify({ ...HEALTH, proof: proofFor(token, nonce) }));
  };

  it("recognises our own server by its answer to a fresh nonce", async () => {
    const { server, port } = await listen(answering("abc"));
    expect(await probe(port, "abc")).toBe("ours");
    server.close();
  });

  it("does not trust a server that only claims our name (port squatting)", async () => {
    const { server, port } = await listen((_req, res) => res.end(JSON.stringify(HEALTH)));
    expect(await probe(port, "abc")).toBe("other");
    expect(await probe(port, null)).toBe("other");
    server.close();
  });

  it("does not trust a server that replays a token instead of answering", async () => {
    const { server, port } = await listen((_req, res) =>
      res.end(JSON.stringify({ ...HEALTH, token: "abc" })),
    );
    expect(await probe(port, "abc")).toBe("other");
    server.close();
  });

  it("does not trust a server that holds a different token", async () => {
    const { server, port } = await listen(answering("zzz"));
    expect(await probe(port, "abc")).toBe("other");
    server.close();
  });

  it("does not trust a server that repeats an old answer", async () => {
    const stale = proofFor("abc", "0".repeat(32));
    const { server, port } = await listen((_req, res) =>
      res.end(JSON.stringify({ ...HEALTH, proof: stale })),
    );
    expect(await probe(port, "abc")).toBe("other");
    server.close();
  });

  it("reports another program on the port", async () => {
    const { server, port } = await listen((_req, res) =>
      res.end("<html>someone else</html>"),
    );
    expect(await probe(port, "abc")).toBe("other");
    server.close();
  });

  it("reports a free port", async () => {
    const { server, port } = await listen((_req, res) => res.end());
    await new Promise((resolve) => server.close(resolve));
    expect(await probe(port, "abc")).toBe("free");
  });
});

describe("reportUrl", () => {
  it("builds loopback URLs with an encoded project", () => {
    expect(reportUrl(4380, "a b", 7)).toBe("http://127.0.0.1:4380/r/a%20b/mr-7");
    expect(reportUrl(4380, "sample-app", 42, "20261111T120000Z-abc1234")).toBe(
      "http://127.0.0.1:4380/r/sample-app/mr-42/20261111T120000Z-abc1234",
    );
  });
});
