import { describe, expect, it } from "vitest";
import { applyProvisionalPacket, formatLedger, provisionalMarker, type VerifiedReference } from "../scripts/provisional-release";
import { isAllowedUpdateFile } from "../scripts/update-scope-policy";
import { provisionalLedgerPath, provisionalPacketPath, type ProvisionalFinding, type ProvisionalSource } from "../src/data/provisional";

const blank = { version: 1, records: [], releases: [] };
const first = "2026-12-28T08:00:00Z";
const later = "2026-12-29T08:00:00Z";
const bilingual = (en: string) => ({ en, ar: "وصف موجز للاختبار باللغة العربية" });
const cite = (host: string, key: string, basis: ProvisionalSource["basis"] = "original-reporting") => ({
  url: `https://${host}/article/5678/`,
  publishedAt: "2026-12-26", retrievedAt: "2026-12-28T07:40:00Z",
  locator: "Paragraph 4", documentKey: key, basis,
  support: bilingual("The publisher details the reported stage.")
});
const a = cite("reuters.com", "reuters-own-report");
const b = cite("today.lorientlejour.com", "lorient-own-interview");
const official = { ...cite("energyandwater.gov.lb", "ministry-decision-5678", "first-party") };
const law: ProvisionalFinding = {
  id: "law-2026-1234", topic: "law", stage: "adopted", eventDate: "2026-12-26",
  title: bilingual("Reported assembly vote"), summary: bilingual("Two sources report an assembly vote on an electricity proposal."),
  uncertainty: bilingual("The promulgation and statutory text remain unverified."), sources: [a, b]
};
const packet = (overrides: Record<string, unknown> = {}) => ({
  routine: "law", cutoff: first, window: { start: "2026-12-23", end: "2026-12-28" },
  officialCoverage: "incomplete", discoveryCoverage: "complete",
  coverageNotes: "The official Gazette archive is missing the issue for this week.",
  coverage: [{ url: a.url, result: "retrieved", note: "Dated original report retrieved directly." }],
  findings: [law], reviews: [], ...overrides
});
const laterPacket = (reviews: unknown[], options: Record<string, unknown> = {}) => packet({
  routine: "news", cutoff: later, window: { start: "2026-12-28", end: "2026-12-29" },
  findings: [], reviews, ...options
});
const reason = bilingual("The available official document was checked against the initial report.");

describe("provisional evidence and lifecycle", () => {
  it("publishes secondary reporting provisionally when official coverage is incomplete", () => {
    const result = applyProvisionalPacket(blank, packet(), []);
    expect(result.outcome).toBe("provisional-only");
    expect(result.ledger.records[0]).toMatchObject({ state: "open", finding: { stage: "adopted" } });
    expect(result.ledger.releases[0]?.officialCoverage).toBe("incomplete");
    expect(provisionalMarker(result.ledger)).toEqual(provisionalMarker(JSON.parse(formatLedger(result.ledger))));
    expect(isAllowedUpdateFile("law", provisionalLedgerPath)).toBe(false);
    expect(isAllowedUpdateFile("news", provisionalPacketPath)).toBe(false);
  });

  it("rejects two Gazette indexes, syndication, spoofed hosts and future evidence", () => {
    for (const sources of [
      [cite("eljaride.org", "gazette-2026-56", "derived"), cite("mizanlebanon.com", "gazette-2026-56", "derived")],
      [a, { ...b, documentKey: a.documentKey }],
      [b, { ...a, url: "https://reuters.com.example.org/news/5678" }],
      [a, { ...b, retrievedAt: "2026-12-28T08:00:01Z" }]
    ]) {
      expect(() => applyProvisionalPacket(blank, packet({ findings: [{ ...law, sources }] }), [])).toThrow();
    }
  });

  it("accepts a first-party announcement as provisional and excludes tariff schedule data", () => {
    const finding = { ...law, id: "tariff-generator-2026-12", topic: "tariff", stage: "announced", sources: [official] };
    expect(applyProvisionalPacket(blank, packet({ findings: [finding] }), []).outcome).toBe("provisional-only");
    expect(() => applyProvisionalPacket(blank, packet({ findings: [{ ...finding, tariffSchedule: {} }] }), [])).toThrow();
    expect(() => applyProvisionalPacket(blank, packet({ findings: [{ ...finding, id: "december-generator-rate" }] }), [])).toThrow("billing period");
  });

  it("requires a check of every older open item and never advances a failed or unchanged run", () => {
    const base = applyProvisionalPacket(blank, packet(), []).ledger;
    expect(() => applyProvisionalPacket(base, laterPacket([]), [])).toThrow("previously open");
    const blocked = laterPacket([{ id: law.id, action: "pending", check: "blocked", urls: [a.url] }]);
    const result = applyProvisionalPacket(base, blocked, []);
    expect(result.outcome).toBe("source-blocked");
    expect(result.ledger).toEqual(base);
    expect(applyProvisionalPacket(base, laterPacket([{ id: law.id, action: "pending", check: "checked", urls: [a.url] }],
      { officialCoverage: "complete" }), []).outcome).toBe("no-op");
    expect(applyProvisionalPacket(blank, packet({ findings: [], coverage: [
      { url: a.url, result: "unavailable", note: "Endpoint inaccessible" }
    ] }), []).outcome).toBe("source-blocked");
  });

  it("deduplicates cross-routine reports by identity and original citations, including verified laws", () => {
    const base = applyProvisionalPacket(blank, packet(), []).ledger;
    const target: VerifiedReference = { id: "ins-law-1234", keys: [law.id], citations: [], kind: "law" };
    expect(applyProvisionalPacket(blank, packet(), [target]).added).toEqual([]);
    const review = { id: law.id, action: "pending", check: "blocked", urls: [a.url] };
    const candidate = { ...law, id: "duplicate-with-different-slug", eventDate: "2026-12-28",
      sources: [{ ...a, publishedAt: "2026-12-28" }, b] };
    const result = applyProvisionalPacket(base, laterPacket([review], { findings: [candidate] }), []);
    expect(result.ledger).toEqual(base);
    expect(result.added).toEqual([]);
  });

  it("preserves correction history and requires real official evidence to retract", () => {
    const base = applyProvisionalPacket(blank, packet(), []).ledger;
    const correction = { id: law.id, action: "correct", reason,
      replacement: { ...law, stage: "deferred", sources: [official] } };
    const corrected = applyProvisionalPacket(base, laterPacket([correction]), []).ledger;
    expect(corrected.records[0]).toMatchObject({
      state: "open", finding: { stage: "deferred" }, lastChecked: later,
      history: [{ action: "corrected", prior: { stage: "adopted" } }]
    });
    expect(() => applyProvisionalPacket(base, laterPacket([{ id: law.id, action: "retract", reason, sources: [a, b] }]), []))
      .toThrow("official first-party");
    const retracted = applyProvisionalPacket(base, laterPacket([{ id: law.id, action: "retract", reason, sources: [official] }]), []);
    expect(retracted.ledger.records[0]?.state).toBe("retracted");
  });

  it("archives confirmation only after the verified record and exact dated primary citation exist", () => {
    const base = applyProvisionalPacket(blank, packet(), []).ledger;
    const target: VerifiedReference = { id: "ins-law-1234", keys: [law.id],
      citations: ["energyandwater.gov.lb/article/5678"], kind: "law" };
    const request = laterPacket([{ id: law.id, action: "confirm", verifiedId: target.id, reason, sources: [official] }]);
    expect(() => applyProvisionalPacket(base, request, [])).toThrow("existing verified Atlas entry");
    expect(() => applyProvisionalPacket(base, request, [{ ...target, kind: "news" }])).toThrow("existing verified Atlas entry");
    expect(() => applyProvisionalPacket(base, request, [{ ...target, citations: [] }])).toThrow("exact official citation");
    const confirmed = applyProvisionalPacket(base, request, [target]);
    expect(confirmed.ledger.records[0]).toMatchObject({ state: "confirmed", verifiedId: target.id,
      history: [{ action: "confirmed", target: target.id }] });
    expect(() => applyProvisionalPacket(confirmed.ledger, request, [target])).toThrow("latest provisional release");
  });

  it("supersedes an older report only with a distinct eligible successor and keeps the history", () => {
    const base = applyProvisionalPacket(blank, packet(), []).ledger;
    const fresh = { ...official, publishedAt: "2026-12-28", documentKey: "ministry-new-proposal", url: "https://energyandwater.gov.lb/ar/details/9912" };
    const successor = { ...law, id: "law-2026-1235", eventDate: "2026-12-28", sources: [fresh] };
    const review = { id: law.id, action: "supersede", successorId: successor.id, reason, sources: [fresh] };
    expect(() => applyProvisionalPacket(base, laterPacket([review]), [])).toThrow("newly accepted successor");
    const result = applyProvisionalPacket(base, laterPacket([review], { findings: [successor] }), []);
    expect(result.ledger.records.map((item) => item.state)).toEqual(["superseded", "open"]);
    expect(result.ledger.records[0]?.successorId).toBe(successor.id);
  });
});

it("can corroborate original reporting with a located Gazette index entry of distinct origin", () => {
  const index = { ...cite("eljaride.org", "gazette-2026-56", "derived"), issue: "56/2026", locator: "Issue 56, entry 17" };
  expect(applyProvisionalPacket(blank, packet({ findings: [{ ...law, sources: [a, index] }] }), []).outcome).toBe("provisional-only");
  expect(() => applyProvisionalPacket(blank, packet({ findings: [{ ...law, sources: [{ ...a, documentKey: index.documentKey }, index] }] }), []))
    .toThrow("independent corroboration");
});
