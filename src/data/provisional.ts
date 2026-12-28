import { z } from "zod";

export const provisionalLedgerPath = "src/data/provisional-publications.json";
export const provisionalPacketPath = "updates/provisional/release.json";
export const deploymentMarkerPath = "public/deployment-marker.json";

const date = z.iso.date();
const timestamp = z.iso.datetime();
const key = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)+$/).max(110);
const text = (min: number, max: number) => z.string().trim().min(min).max(max);
const bilingual = (min: number, max: number) => z.strictObject({
  en: text(min, max),
  ar: text(min, max).regex(/[\u0600-\u06ff]/)
});

const source = z.strictObject({
  url: z.url({ protocol: /^https$/ }),
  publishedAt: date,
  retrievedAt: timestamp,
  locator: text(3, 180),
  issue: text(2, 55).optional(),
  page: text(1, 55).optional(),
  documentKey: key,
  basis: z.enum(["first-party", "original-reporting", "derived"]),
  // An independently written account of what this citation actually supports.
  support: bilingual(12, 400)
});
export type ProvisionalSource = z.infer<typeof source>;

const evidence = z.array(source).min(1).max(8);
const finding = z.strictObject({
  id: key,
  topic: z.enum(["law", "regulation", "tariff", "policy", "market", "institutions", "standards", "petroleum", "climate"]),
  stage: z.enum(["reported", "announced", "proposed", "deferred", "adopted", "published", "effective", "implemented"]),
  eventDate: date,
  title: bilingual(5, 140),
  summary: bilingual(20, 750),
  uncertainty: bilingual(12, 400),
  sources: evidence
});
export type ProvisionalFinding = z.infer<typeof finding>;

const historyEntry = z.strictObject({
  at: timestamp,
  action: z.enum(["corrected", "retracted", "superseded", "confirmed"]),
  reason: bilingual(12, 420),
  sources: evidence,
  prior: finding,
  target: key.optional()
});
const record = z.strictObject({
  finding,
  state: z.enum(["open", "retracted", "superseded", "confirmed"]),
  openedAt: timestamp,
  lastChecked: timestamp,
  history: z.array(historyEntry),
  verifiedId: key.optional(),
  successorId: key.optional()
});
export type ProvisionalRecord = z.infer<typeof record>;

const sourceCoverage = z.strictObject({
  url: z.url({ protocol: /^https$/ }),
  result: z.enum(["retrieved", "inadequate", "unavailable"]),
  note: text(8, 400)
});
const run = z.strictObject({
  routine: z.enum(["news", "law"]),
  cutoff: timestamp,
  window: z.strictObject({ start: date, end: date }),
  officialCoverage: z.enum(["complete", "incomplete"]),
  discoveryCoverage: z.enum(["complete", "incomplete"]),
  coverageNotes: text(12, 600),
  coverage: z.array(sourceCoverage).min(1).max(70)
});
const explanation = z.strictObject({ reason: bilingual(12, 420), sources: evidence });
const review = z.discriminatedUnion("action", [
  z.strictObject({ id: key, action: z.literal("pending"), check: z.enum(["checked", "blocked"]), urls: z.array(z.url({ protocol: /^https$/ })).min(1).max(12) }),
  z.strictObject({ id: key, action: z.literal("correct"), reason: bilingual(12, 420), replacement: finding }),
  z.strictObject({ id: key, action: z.literal("retract"), ...explanation.shape }),
  z.strictObject({ id: key, action: z.literal("supersede"), successorId: key, ...explanation.shape }),
  z.strictObject({ id: key, action: z.literal("confirm"), verifiedId: key, ...explanation.shape })
]);

export const provisionalPacketSchema = run.extend({
  findings: z.array(finding).max(30),
  reviews: z.array(review)
});
export const provisionalLedgerSchema = z.strictObject({
  version: z.literal(1),
  records: z.array(record),
  releases: z.array(run.extend({
    added: z.array(key),
    reconciled: z.array(key)
  }))
});
export type ProvisionalLedger = z.infer<typeof provisionalLedgerSchema>;

const publishers: Readonly<Record<string, readonly [string, "official" | "gazette-index" | "news"]>> = {
  "jo.pcm.gov.lb": ["Lebanese Official Gazette", "official"],
  "pcm.gov.lb": ["Presidency of the Council of Ministers", "official"],
  "lp.gov.lb": ["Lebanese Parliament", "official"],
  "presidency.gov.lb": ["Presidency of Lebanon", "official"],
  "energyandwater.gov.lb": ["Ministry of Energy and Water", "official"],
  "edl.gov.lb": ["Electricité du Liban", "official"],
  "economy.gov.lb": ["Ministry of Economy and Trade", "official"],
  "moe.gov.lb": ["Ministry of Environment", "official"],
  "libnor.gov.lb": ["Lebanese Standards Institution", "official"],
  "lpa.gov.lb": ["Lebanese Petroleum Administration", "official"],
  "litani.gov.lb": ["Litani River Authority", "official"],
  "ppa.gov.lb": ["Public Procurement Authority", "official"],
  "lcec.org.lb": ["Lebanese Center for Energy Conservation", "official"],
  "worldbank.org": ["World Bank", "official"],
  "documents1.worldbank.org": ["World Bank", "official"],
  "undp.org": ["UNDP", "official"],
  "unfccc.int": ["UNFCCC", "official"],
  "eljaride.org": ["Gherbal Initiative", "gazette-index"],
  "mizanlebanon.com": ["Mizan", "gazette-index"],
  "nna-leb.gov.lb": ["National News Agency", "news"],
  "lorientlejour.com": ["L’Orient-Le Jour", "news"],
  "today.lorientlejour.com": ["L’Orient-Le Jour", "news"],
  "reuters.com": ["Reuters", "news"],
  "apnews.com": ["Associated Press", "news"]
};

export function publisherFor(url: string) {
  const address = new URL(url);
  const domain = address.hostname.replace(/^www\./, "");
  const publisher = Object.hasOwn(publishers, domain) ? publishers[domain] : undefined;
  return publisher && { name: publisher[0], type: publisher[1] };
}

export function publicSourceUrl(url: string) {
  const address = new URL(url);
  if (address.protocol !== "https:" || address.username || address.password || address.port ||
      [...address.searchParams.keys()].some((name) => !/^(id|page|pageid|nid|did|recordid|year|section|type|lang)$/i.test(name))) {
    throw new Error("Evidence links must be public HTTPS URLs with document parameters only");
  }
  return address;
}

export function locatorUrl(url: string) {
  const address = new URL(url);
  address.hostname = address.hostname.replace(/^www\./, "");
  address.searchParams.sort();
  const path = address.pathname.replace(/\/+$/, "");
  return `${address.hostname}${path}${address.search}${address.hash}`;
}

export function isDocumentUrl(url: string) {
  const address = new URL(url);
  const path = address.pathname.toLowerCase().replace(/\/+$/, "");
  if (/\.(pdf|docx?)$/.test(path)) return true;
  if (address.searchParams.has("id") || /[?&](pageid|nid|did|recordid)=\d+/i.test(address.search)) return true;
  return /\d/.test(path) || path.split("/").some((part) => part.length > 16 && part.includes("-") &&
    !["legislative-framework", "official-gazette", "cabinet-decisions"].includes(part));
}
