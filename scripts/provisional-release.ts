import { createHash } from "node:crypto";
import {
  isDocumentUrl, locatorUrl, provisionalLedgerSchema, provisionalPacketSchema, publicSourceUrl,
  publisherFor, type ProvisionalFinding, type ProvisionalLedger, type ProvisionalRecord, type ProvisionalSource
} from "../src/data/provisional";
import { dateInBeirut } from "./intelligence-core";

export interface VerifiedReference {
  id: string;
  keys: string[];
  citations: string[];
  kind: "law" | "news" | "tariff";
}

export const formatLedger = (ledger: ProvisionalLedger) => JSON.stringify(ledger, null, 2) + "\n";

export function provisionalMarker(ledger: ProvisionalLedger) {
  const release = ledger.releases.at(-1);
  if (!release) throw new Error("Cannot publish an empty provisional ledger");
  const ledgerHash = createHash("sha256").update(formatLedger(ledger)).digest("hex");
  return {
    publicationId: ledgerHash.slice(0, 20),
    mode: "provisional",
    publishedAt: release.cutoff,
    publishedRecords: release.added.length + release.reconciled.length,
    provisionalLedgerSha256: ledgerHash
  };
}

function usableEvidence(sources: ProvisionalSource[], cutoff: string) {
  const end = Date.parse(cutoff);
  const seen = new Set<string>();
  return sources.map((source) => {
    publicSourceUrl(source.url);
    const publisher = publisherFor(source.url);
    if (!publisher) throw new Error(`Unregistered evidence publisher: ${new URL(source.url).hostname}`);
    const citation = locatorUrl(source.url) + "|" + source.locator.toLowerCase();
    if (seen.has(citation)) throw new Error("Duplicate evidence citation");
    seen.add(citation);
    const retrieval = Date.parse(source.retrievedAt);
    if (retrieval > end || end - retrieval > 48 * 3600_000 || source.publishedAt > dateInBeirut(new Date(retrieval))) {
      throw new Error("Evidence must be dated and directly retrieved within 48 hours before cutoff");
    }
    const direct = isDocumentUrl(source.url);
    if (source.basis === "first-party" && (publisher.type !== "official" || !direct)) {
      throw new Error("First-party evidence requires an official document or item link");
    }
    if (source.basis === "original-reporting" && (publisher.type !== "news" || !direct)) {
      throw new Error("Original reporting requires a linked article from a registered newsroom");
    }
    return { source, publisher };
  });
}

function supportFinding(finding: ProvisionalFinding, cutoff: string) {
  const items = usableEvidence(finding.sources, cutoff);
  const original = items.filter(({ source }) => source.basis === "original-reporting");
  const independent = original.some((a) =>
    original.some((b) => a.publisher.name !== b.publisher.name && a.source.documentKey !== b.source.documentKey) ||
    items.some(({ source, publisher }) => publisher.type === "gazette-index" && source.basis === "derived" &&
      source.issue && source.documentKey !== a.source.documentKey));
  if (!independent && !items.some(({ source }) => source.basis === "first-party")) {
    throw new Error(`${finding.id}: no first-party item or independent corroboration`);
  }
}

function officialDocuments(sources: ProvisionalSource[], cutoff: string) {
  const originals = usableEvidence(sources, cutoff).filter(({ source }) => source.basis === "first-party");
  if (!originals.length) throw new Error("Closing a record requires freshly retrieved official first-party evidence");
  return originals.map(({ source }) => locatorUrl(source.url));
}

function sameFinding(a: ProvisionalFinding, b: ProvisionalFinding) {
  const { sources: _left, ...left } = a;
  const { sources: _right, ...right } = b;
  return JSON.stringify(left) === JSON.stringify(right);
}

function sameEvidence(a: ProvisionalSource[], b: ProvisionalSource[]) {
  const normalized = (items: ProvisionalSource[]) => items
    .map(({ retrievedAt: _retrievedAt, ...source }) => JSON.stringify(source)).sort();
  return JSON.stringify(normalized(a)) === JSON.stringify(normalized(b));
}

function matchesCitation(finding: ProvisionalFinding, urls: string[]) {
  return finding.sources.some((source) =>
    source.basis === "first-party" && isDocumentUrl(source.url) && urls.includes(locatorUrl(source.url)));
}

function duplicateIdentity(finding: ProvisionalFinding, previous: ProvisionalFinding) {
  if (finding.topic !== previous.topic || finding.stage !== previous.stage) return false;
  const documents = previous.sources.filter((source) => source.basis !== "derived");
  return finding.sources.some((source) => source.basis !== "derived" && documents.some((prior) =>
    (source.documentKey === prior.documentKey || locatorUrl(source.url) === locatorUrl(prior.url)) &&
    source.locator.toLowerCase() === prior.locator.toLowerCase()));
}

export function applyProvisionalPacket(baseInput: unknown, packetInput: unknown, verified: VerifiedReference[]) {
  const ledger = provisionalLedgerSchema.parse(baseInput);
  const packet = provisionalPacketSchema.parse(packetInput);
  const { findings, reviews, ...run } = packet;
  const end = new Date(run.cutoff);
  const periodDays = (Date.parse(run.window.end) - Date.parse(run.window.start)) / 86_400_000;
  if (run.window.end !== dateInBeirut(end) || periodDays < 0 || periodDays > 7) {
    throw new Error("Invalid editorial window for the Beirut cutoff");
  }
  for (const attempt of run.coverage) publicSourceUrl(attempt.url);
  const previousRelease = ledger.releases.at(-1);
  if (previousRelease && Date.parse(run.cutoff) <= Date.parse(previousRelease.cutoff)) {
    throw new Error("Cutoff must follow the latest provisional release");
  }
  const records = new Map(ledger.records.map((item) => [item.finding.id, item]));
  if (records.size !== ledger.records.length) throw new Error("Duplicate stored provisional identity");
  const open = new Set(ledger.records.filter((item) => item.state === "open").map((item) => item.finding.id));
  const reviewIds = new Set(reviews.map((review) => review.id));
  if (reviews.length !== reviewIds.size || reviewIds.size !== open.size || [...reviewIds].some((id) => !open.has(id))) {
    throw new Error("Review every previously open record exactly once, including older records and blocked checks");
  }

  const attempts = new Map(run.coverage.map((item) => [locatorUrl(item.url), item.result]));
  for (const review of reviews) {
    if (review.action !== "pending") continue;
    const results = review.urls.map((url) => attempts.get(locatorUrl(publicSourceUrl(url).href)));
    if (results.includes(undefined) || (review.check === "checked" && !results.includes("retrieved"))) {
      throw new Error("A pending review must refer to logged checks of the relevant sources");
    }
  }
  const retrieved = run.coverage.some((item) => item.result === "retrieved");
  if (!retrieved) {
    if (findings.length || reviews.some((review) => review.action !== "pending" || review.check !== "blocked")) {
      throw new Error("No sources were successfully retrieved for the proposed release");
    }
    return { outcome: "source-blocked", ledger, added: [], reconciled: [] } as const;
  }

  const added: string[] = [];
  const reconciled: string[] = [];
  const encountered = new Set<string>();
  for (const finding of findings) {
    if (encountered.has(finding.id)) throw new Error(`Duplicate finding in packet: ${finding.id}`);
    encountered.add(finding.id);
    if (finding.eventDate < run.window.start || finding.eventDate > run.window.end ||
        !finding.sources.some((source) => source.basis !== "derived" && source.publishedAt >= run.window.start)) {
      throw new Error(`${finding.id}: new report must have an in-window event and dated supporting evidence`);
    }
    if (finding.topic === "tariff" && !/^tariff-(generator-\d{4}-\d{2}|edl-residential-\d{4}-\d{2}-\d{2}|proposal-[a-z0-9-]+)$/.test(finding.id)) {
      throw new Error("Tariff reports use the schedule kind and billing period as their identity");
    }
    supportFinding(finding, run.cutoff);
    const prior = records.get(finding.id);
    if (prior) {
      if (prior.state === "open" && !sameFinding(finding, prior.finding)) {
        throw new Error(`${finding.id}: revise the existing record through a correction`);
      }
      continue;
    }
    if (verified.some((target) => target.keys.includes(finding.id) || matchesCitation(finding, target.citations))) continue;
    if ([...records.values()].some((item) => duplicateIdentity(finding, item.finding))) continue;
    records.set(finding.id, {
      finding, state: "open", openedAt: run.cutoff, lastChecked: run.cutoff, history: []
    });
    added.push(finding.id);
  }

  for (const review of reviews) {
    const record = records.get(review.id)!;
    if (review.action === "pending") continue;
    let next: ProvisionalRecord = { ...record, lastChecked: run.cutoff };
    let action: ProvisionalRecord["history"][number]["action"];
    let sources: ProvisionalSource[];
    let target: string | undefined;
    switch (review.action) {
      case "correct":
        if (review.replacement.id !== review.id || review.replacement.topic !== record.finding.topic ||
            review.replacement.eventDate > run.window.end) throw new Error("Correction changes the identity or has a future event");
        supportFinding(review.replacement, run.cutoff);
        if (sameFinding(record.finding, review.replacement) &&
            sameEvidence(record.finding.sources, review.replacement.sources)) continue;
        next.finding = review.replacement;
        sources = review.replacement.sources;
        action = "corrected";
        break;
      case "retract":
        officialDocuments(review.sources, run.cutoff);
        next.state = action = "retracted";
        sources = review.sources;
        break;
      case "supersede": {
        const successor = records.get(review.successorId);
        if (!successor || !added.includes(review.successorId) ||
            successor.finding.topic !== record.finding.topic ||
            successor.finding.eventDate < record.finding.eventDate) {
          throw new Error("Supersession requires a distinct, newly accepted successor on the same topic");
        }
        supportFinding({ ...successor.finding, sources: review.sources }, run.cutoff);
        next.state = action = "superseded";
        next.successorId = target = review.successorId;
        sources = review.sources;
        break;
      }
      case "confirm": {
        const originals = officialDocuments(review.sources.filter((source) =>
          source.publishedAt >= record.finding.eventDate), run.cutoff);
        const authority = verified.find((item) => item.id === review.verifiedId);
        const kind = record.finding.topic === "tariff" ? "tariff" :
          record.finding.topic === "law" || record.finding.topic === "regulation" ? "law" : undefined;
        if (!authority || (kind && authority.kind !== kind) ||
            !originals.some((url) => authority.citations.includes(url))) {
          throw new Error("Confirmation requires an existing verified Atlas entry and its exact official citation");
        }
        next.state = action = "confirmed";
        next.verifiedId = target = authority.id;
        sources = review.sources;
        break;
      }
    }
    next = { ...next, history: [...record.history, {
      at: run.cutoff, action, sources, target, reason: review.reason, prior: record.finding
    }] };
    records.set(review.id, next);
    reconciled.push(review.id);
  }

  if (!added.length && !reconciled.length) {
    const blocked = run.officialCoverage === "incomplete" || run.discoveryCoverage === "incomplete" ||
      run.coverage.some((attempt) => attempt.result !== "retrieved") ||
      reviews.some((review) => review.action === "pending" && review.check === "blocked");
    return { outcome: blocked ? "source-blocked" : "no-op", ledger, added, reconciled } as const;
  }
  for (const review of reviews) {
    if (review.action === "pending" && review.check === "checked") {
      records.get(review.id)!.lastChecked = run.cutoff;
    }
  }
  return {
    outcome: "provisional-only",
    ledger: provisionalLedgerSchema.parse({
      version: 1,
      records: [...records.values()],
      releases: [...ledger.releases, { ...run, added, reconciled }]
    }),
    added,
    reconciled
  } as const;
}
