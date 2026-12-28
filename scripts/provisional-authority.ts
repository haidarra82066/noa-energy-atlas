import { instruments, news, resolveSources } from "../src/data/atlas";
import automated from "../src/data/automated-publications.json";
import { isDocumentUrl, locatorUrl } from "../src/data/provisional";
import { baselineTariffs, tariffScheduleSchema } from "../src/data/tariffs";
import type { VerifiedReference } from "./provisional-release";

export const tariffIdentity = (kind: string, effectiveFrom: string) =>
  `tariff-${kind}-${kind === "generator" ? effectiveFrom.slice(0, 7) : effectiveFrom}`;

export function verifiedReferences(): VerifiedReference[] {
  const citations = (ids: string[]) => resolveSources(ids).map((source) => source.url)
    .filter(isDocumentUrl).map(locatorUrl);
  const legal = instruments.map((item) => {
    const keys = [item.id, item.slug];
    const law = /^Law(?: No\.)? (\d+)\/(\d{4})\b/.exec(item.title);
    if (law) keys.push(`law-${law[2]}-${law[1]}`);
    return { id: item.id, keys, citations: citations(item.sourceIds), kind: "law" as const };
  });
  const briefings = news.map((item) => ({
    id: item.id, keys: [item.id, item.slug], citations: citations(item.sourceIds), kind: "news" as const
  }));
  const rates = [
    ...baselineTariffs.map((rate) => ({ rate, sources: [] as string[] })),
    ...automated.news.flatMap((item: { tariffSchedule?: unknown; sourceIds: string[] }) =>
      item.tariffSchedule ? [{ rate: tariffScheduleSchema.parse(item.tariffSchedule), sources: citations(item.sourceIds) }] : [])
  ];
  const tariffs = rates.map(({ rate, sources }) => {
    const id = tariffIdentity(rate.kind, rate.effectiveFrom);
    const source = new URL(rate.sourceUrl);
    // The calculator's archive URL can cover many months. Require a direct notice for confirmation.
    const direct = isDocumentUrl(source.href);
    return { id, keys: [id], citations: direct ? [locatorUrl(source.href), ...sources] : sources, kind: "tariff" as const };
  });
  return [...legal, ...briefings, ...tariffs];
}
