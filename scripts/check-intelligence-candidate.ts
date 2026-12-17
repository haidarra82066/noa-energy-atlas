import { instruments, news } from "../src/data/atlas";
import { baselineTariffs, latestTariff, sameTariffAmounts } from "../src/data/tariffs";
import { automatedPublicationSchema } from "./auto-publication-schema";
import { intelligenceBriefingSchema, validateCandidateAgainstAtlas } from "../src/data/intelligence";
import { tariffEvidenceProblems, type TariffEvidenceSource } from "./tariff-evidence";
import { execFileSync } from "node:child_process";
import { isAllowedUpdateFile } from "./update-scope-policy";

const [mode, base, candidate] = process.argv.slice(2);
if ((mode !== "news" && mode !== "law") || !base || !candidate ||
    !/^[0-9a-f]{40}$/.test(base) || !/^[0-9a-f]{40}$/.test(candidate) ||
    base === candidate) throw new Error("Expected mode and distinct full commit IDs");
execFileSync("git", ["merge-base", "--is-ancestor", base, candidate]);
const entries = execFileSync("git", ["diff", "--raw", "--no-renames", "-z", base, candidate, "--"], { encoding: "utf8" }).split("\0");
for (let i = 0; i < entries.length - 1; i += 2) {
  const file = entries[i + 1];
  const match = /^:(000000|100644) (000000|100644) [0-9a-f]+ [0-9a-f]+ [ADM]$/.exec(entries[i] ?? "");
  if (!match || !file || /[^\x20-\x7e]/.test(file) || !isAllowedUpdateFile(mode, file)) {
    throw new Error(`Release contains a non-data or out-of-scope change: ${JSON.stringify(file)}`);
  }
}

// Prices are part of accepted news records; no extra branch paths or deployment bypass.
const readAt = (rev:string,file:string): unknown =>
  JSON.parse(execFileSync("git",["show",rev+":"+file],{encoding:"utf8"}));
const ledgerPath="src/data/automated-publications.json";
const before=automatedPublicationSchema.parse(readAt(base,ledgerPath));
const after=automatedPublicationSchema.parse(readAt(candidate,ledgerPath));
const history = before.news.flatMap(item=>item.tariffSchedule?[item.tariffSchedule]:[]);
const oldTariffs = new Map(before.news.filter(item=>item.tariffSchedule).map(item=>[item.id,item]));
for(const [id,record] of oldTariffs) {
  const next=after.news.find(item=>item.id===id);
  if(!next || next.tariffOnly!==record.tariffOnly || JSON.stringify(next.tariffSchedule)!==JSON.stringify(record.tariffSchedule))
    throw new Error("Cannot replace or remove a published tariff history entry");
}
if(after.news.some(item=>item.tariffOnly&&!item.tariffSchedule))
  throw new Error("A tariff-only record must contain a structured tariff");
const additions=after.news.filter(item=>item.tariffSchedule&&!oldTariffs.has(item.id));
if(additions.length){
  if(mode!=="news") throw new Error("Only the news publisher may add tariff records");
  const input=intelligenceBriefingSchema.parse(readAt(candidate,"updates/candidates/news.json"));
  const evidence=readAt(candidate,"updates/research/news-evidence.json") as {researchCutoff:string; sources:TariffEvidenceSource[]};
  if(input.researchCutoff!==evidence.researchCutoff) throw new Error("Tariff evidence cutoff does not match");
  for(const entry of additions){
    const original=input.candidates.find(item=>"news-auto-"+item.slug===entry.id&&item.confidence==="High");
    if(!original||JSON.stringify(original.tariffSchedule)!==JSON.stringify(entry.tariffSchedule))
      throw new Error("Published tariff does not match a High-confidence candidate");
    const legalIds=new Set([...instruments,...before.instruments,...before.instrumentUpdates].map(item=>item.id));
    const slugs=new Set([...news,...before.news].map(item=>item.slug));
    const problems=[...validateCandidateAgainstAtlas(original,legalIds,slugs),
      ...tariffEvidenceProblems(original,evidence.sources,history,input.coveragePeriod.end)];
    if(problems.length) throw new Error(problems.join("; "));
    const rate=entry.tariffSchedule!;
    const prior=latestTariff([...baselineTariffs,...history],rate.kind,input.coveragePeriod.end);
    if(Boolean(entry.tariffOnly)!==sameTariffAmounts(prior,rate))
      throw new Error("Tariff-only flag does not match the previous published rates");
    history.push(rate);
  }
}
