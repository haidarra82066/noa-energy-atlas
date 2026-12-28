import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { expect, it } from "vitest";

const smoke = resolve("scripts/smoke-production.mjs");
const priorLedger = '{"version":1,"records":[],"releases":[]}\n';
const candidateLedger = '{"version":1,"records":[{"id":"test-only"}],"releases":[]}\n';
const sha = (body: string) => createHash("sha256").update(body).digest("hex");
const prior = { publicationId: "prior-exact-marker", mode: "design" };
const candidate = { publicationId: sha(candidateLedger).slice(0, 20), mode: "provisional", provisionalLedgerSha256: sha(candidateLedger) };
const price = '<main data-tariff-version="41a9a20ec9aacae7931d">' + "x".repeat(110) + "</main>";

it("rejects stale public bytes and verifies rollback against the prior artifact", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "atlas-smoke-"));
  let live = { marker: candidate as typeof prior, ledger: candidateLedger, htmlDigest: sha(candidateLedger) };
  const server = createServer((req, res) => {
    const path = new URL(req.url!, "http://localhost").pathname;
    if (path === "/deployment-marker.json") res.end(JSON.stringify(live.marker));
    else if (path === "/provisional-ledger.json") res.end(live.ledger);
    else if (path === "/updates/") res.end(`<section data-provisional-ledger="${live.htmlDigest}">` + "x".repeat(110) + "</section>");
    else res.end(price);
  });
  try {
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Expected a local test port");
    for (const [dir, marker, ledger] of [["dist", candidate, candidateLedger], ["rollback-dist", prior, priorLedger]] as const) {
      await mkdir(join(cwd, dir, "prices"), { recursive: true });
      await Promise.all([
        writeFile(join(cwd, dir, "deployment-marker.json"), JSON.stringify(marker)),
        writeFile(join(cwd, dir, "provisional-ledger.json"), ledger),
        writeFile(join(cwd, dir, "prices/index.html"), price)
      ]);
    }
    const run = (id: string, artifact: string) => new Promise<{ code: number | null; output: string }>((done, reject) => {
      const child = spawn(process.execPath, [smoke, `http://127.0.0.1:${address.port}`, id], {
        cwd, env: { ...process.env, SMOKE_TIMEOUT_MS: "1000", VERIFY_PROVISIONAL_LEDGER: "1", SMOKE_ARTIFACT_DIR: artifact }
      });
      let output = "";
      child.stdout.on("data", (data) => { output += data; });
      child.stderr.on("data", (data) => { output += data; });
      child.on("error", reject);
      child.on("close", (code) => done({ code, output }));
    });
    expect(await run(candidate.publicationId, "dist")).toMatchObject({ code: 0 });
    live = { marker: candidate, ledger: priorLedger, htmlDigest: sha(priorLedger) };
    const stale = await run(candidate.publicationId, "dist");
    expect(stale.code).toBe(1);
    expect(stale.output).toContain("Live provisional ledger or briefing did not reach");
    live = { marker: prior, ledger: priorLedger, htmlDigest: sha(priorLedger) };
    const restored = await run(prior.publicationId, "rollback-dist");
    expect(restored.code).toBe(0);
    expect(restored.output).toContain(sha(priorLedger));
  } finally {
    server.close();
    await rm(cwd, { recursive: true, force: true });
  }
}, 15_000);
