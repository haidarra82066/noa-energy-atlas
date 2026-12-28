import { execFileSync } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { deploymentMarkerPath, provisionalLedgerPath, provisionalPacketPath, provisionalPacketSchema } from "../src/data/provisional";
import { verifiedReferences } from "./provisional-authority";
import { applyProvisionalPacket, formatLedger, provisionalMarker } from "./provisional-release";

const git = (...args: string[]) => execFileSync("git", args, { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 });
const readAt = (rev: string, file: string) => git("show", `${rev}:${file}`);
const [action, base, candidate, branch] = process.argv.slice(2);
if (action !== "prepare" && action !== "verify") throw new Error("Use prepare or verify");
if (!base || !/^[0-9a-f]{40}$/.test(base) || git("rev-parse", "HEAD").trim() !== base) {
  throw new Error("Run on the exact trusted base commit");
}

if (action === "verify") {
  if (!candidate || !/^[0-9a-f]{40}$/.test(candidate) || candidate === base ||
      git("rev-list", "--parents", "-n", "1", candidate).trim() !== `${candidate} ${base}`) {
    throw new Error("A provisional release must be one commit directly on current main");
  }
  if (!git("show", "-s", "--format=%s", candidate).trim().endsWith("[skip pages]")) {
    throw new Error("Provisional releases require [skip pages] in the commit subject");
  }
  const allowed = new Set([provisionalLedgerPath, provisionalPacketPath, deploymentMarkerPath]);
  const entries = git("diff", "--raw", "--no-renames", "-z", base, candidate, "--").split("\0");
  for (let i = 0; i < entries.length - 1; i += 2) {
    const file = entries[i + 1];
    if (!file || !allowed.delete(file) ||
        !/^:(000000|100644) 100644 [0-9a-f]+ [0-9a-f]+ [AM]$/.test(entries[i]!)) {
      throw new Error(`Non-data or out-of-scope provisional change: ${JSON.stringify(file)}`);
    }
  }
  if (allowed.size) throw new Error("Release must change the packet, provisional ledger and deployment marker");
}

const packetText = action === "verify"
  ? readAt(candidate!, provisionalPacketPath)
  : await readFile(provisionalPacketPath, "utf8");
if (Buffer.byteLength(packetText) > 512 * 1024) throw new Error("Provisional packet exceeds the release input limit");
const packet = provisionalPacketSchema.parse(JSON.parse(packetText));
const cutoff = Date.parse(packet.cutoff);
if (cutoff > Date.now() + 60_000 || Date.now() - cutoff > 48 * 3600_000) {
  throw new Error("Provisional release cutoff is stale or in the future");
}
const releaseBranch = branch ?? git("branch", "--show-current").trim();
const prefix = `automation/provisional-release/${packet.routine}/${packet.window.end}-`;
if (!releaseBranch.startsWith(prefix) || !/^[a-z0-9][a-z0-9-]{2,50}$/.test(releaseBranch.slice(prefix.length))) {
  throw new Error("Provisional branch must identify the routine, Beirut date, and unique suffix");
}

const baseText = readAt(base, provisionalLedgerPath);
const result = applyProvisionalPacket(JSON.parse(baseText), packet, verifiedReferences());
if (result.outcome !== "provisional-only") {
  if (action === "verify") throw new Error(`Refusing to deploy ${result.outcome} packet`);
  // A second prepare in the same worktree must not leave an earlier release staged on disk.
  const ledger = await readFile(provisionalLedgerPath, "utf8");
  const marker = await readFile(deploymentMarkerPath, "utf8");
  if (ledger !== baseText || marker !== readAt(base, deploymentMarkerPath)) {
    throw new Error("Ledger or marker differs from base. Use a clean worktree for the next packet.");
  }
  console.log(JSON.stringify({ outcome: result.outcome, open: result.ledger.records.filter((r) => r.state === "open").length }));
} else {
  const ledger = formatLedger(result.ledger);
  const marker = JSON.stringify(provisionalMarker(result.ledger), null, 2) + "\n";
  if (action === "verify") {
    if (readAt(candidate!, provisionalLedgerPath) !== ledger || readAt(candidate!, deploymentMarkerPath) !== marker) {
      throw new Error("Ledger or marker does not match deterministic integration of the reviewed packet");
    }
  } else {
    await writeFile(provisionalLedgerPath, ledger);
    await writeFile(deploymentMarkerPath, marker);
  }
  console.log(JSON.stringify({
    outcome: result.outcome, added: result.added.length, reconciled: result.reconciled.length,
    open: result.ledger.records.filter((r) => r.state === "open").length, marker: provisionalMarker(result.ledger)
  }));
}
