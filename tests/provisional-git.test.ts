import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { deploymentMarkerPath, provisionalLedgerPath, provisionalPacketPath } from "../src/data/provisional";
import { dateInBeirut } from "../scripts/intelligence-core";

const command = resolve("scripts/check-provisional-release.ts");
const tsx = resolve("node_modules/tsx/dist/cli.mjs");
let cwd: string;
let base: string;
let branch: string;
const json = (file: string, input: unknown) => {
  const target = join(cwd, file);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, JSON.stringify(input, null, 2) + "\n");
};
const git = (...args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const commit = (message: string) => {
  git("add", ".");
  git("-c", "user.name=Test", "-c", "user.email=test@example.invalid", "commit", "-qm", message);
  return git("rev-parse", "HEAD");
};
const call = (...args: string[]) => {
  const result = spawnSync(process.execPath, [tsx, command, ...args], { cwd, encoding: "utf8" });
  return { status: result.status, output: result.stdout + result.stderr };
};

beforeEach(() => {
  cwd = mkdtempSync(join(tmpdir(), "atlas-provisional-"));
  git("init", "-b", "main");
  json(provisionalLedgerPath, { version: 1, records: [], releases: [] });
  json(deploymentMarkerPath, { publicationId: "baseline-marker" });
  json("src/data/automated-publications.json", { news: [] });
  base = commit("baseline");
  const cutoff = new Date().toISOString();
  const date = dateInBeirut(new Date(cutoff));
  branch = `automation/provisional-release/law/${date}-fixture`;
  git("switch", "-c", branch);
  const text = { en: "Isolated verification fixture for the proposed rule.", ar: "نص تجريبي معزول للتحقق من القاعدة المقترحة" };
  const url = "https://energyandwater.gov.lb/ar/details/800001";
  json(provisionalPacketPath, {
    routine: "law", cutoff, window: { start: date, end: date }, officialCoverage: "incomplete",
    discoveryCoverage: "complete", coverageNotes: "A primary announcement is available but the legal index is not.",
    coverage: [{ url, result: "retrieved", note: "Fixture directly identifies the announcement." }],
    findings: [{ id: "fixture-law-proposal", topic: "law", stage: "proposed", eventDate: date,
      title: text, summary: text, uncertainty: text, sources: [{
        url, publishedAt: date, retrievedAt: cutoff, locator: "Paragraph 2", documentKey: "fixture-source-document",
        basis: "first-party", support: text
      }]
    }], reviews: []
  });
});
afterEach(() => rmSync(cwd, { recursive: true, force: true }));

describe("trusted provisional branch intake", () => {
  it("reproduces the generated release, detects stale ancestry and rejects marker tampering", () => {
    expect(call("prepare", base)).toMatchObject({ status: 0 });
    const candidate = commit("valid provisional release [skip pages]");
    git("checkout", "-q", "main");
    expect(call("verify", base, candidate, branch)).toMatchObject({ status: 0 });
    git("checkout", "-q", branch);
    json(deploymentMarkerPath, { publicationId: "tampered" });
    git("add", deploymentMarkerPath);
    git("-c", "user.name=Test", "-c", "user.email=test@example.invalid", "commit", "--amend", "--no-edit", "-q");
    const invalid = git("rev-parse", "HEAD");
    git("checkout", "-q", "main");
    expect(call("verify", base, invalid, branch).output).toContain("does not match deterministic integration");
    json("concurrent-release.json", { changed: true });
    const newerBase = commit("main advanced during preparation");
    expect(call("verify", newerBase, candidate, branch).output).toContain("directly on current main");
  }, 20_000);

  it("rejects a branch attempting to mutate the verified legal or official tariff ledger", () => {
    expect(call("prepare", base).status).toBe(0);
    json("src/data/automated-publications.json", { news: [{ tariffSchedule: {} }], instruments: [{ status: "In force" }] });
    const candidate = commit("invalid verified ledger mutation [skip pages]");
    const stored = readFileSync(join(cwd, provisionalLedgerPath), "utf8");
    git("checkout", "-q", "main");
    expect(call("verify", base, candidate, branch).output).toContain("out-of-scope provisional change");
    expect(JSON.parse(stored).records).toHaveLength(1);
  }, 15_000);
});
