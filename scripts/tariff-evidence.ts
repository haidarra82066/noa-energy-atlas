import { baselineTariffs, latestTariff, tariffScheduleSchema, type TariffSchedule } from "../src/data/tariffs";
import type { NormalizedNewsCandidate } from "../src/data/intelligence";

export type TariffEvidenceSource = { url:string; finalUrl:string; ok:boolean; priority:number; sourceType:string; excerpt?:string };
export const canonicalTariffUrl=(url:string)=>{
  const parsed=new URL(url);parsed.hash="";parsed.hostname=parsed.hostname.replace(/^www\./i,"");return parsed.href;
};
function sourceCanSetRate(source:TariffEvidenceSource, rate:TariffSchedule) {
  if(!source.ok) return false;
  try {
    const actual=canonicalTariffUrl(source.finalUrl);
    const proposed=canonicalTariffUrl(rate.sourceUrl);
    return actual===proposed && tariffScheduleSchema.safeParse({...rate,sourceUrl:source.finalUrl}).success;
  } catch { return false; }
}
function numberTokens(input:string) {
  const clean=input.replace(/[٠-٩۰-۹]/g,c=>String(c.charCodeAt(0)%16))
    .replace(/[٫٬]/g,c=>c==="٫"?".":",");
  return (clean.match(/[0-9]+(?:[.,][0-9]+)*/g)||[]).map(word=>
    Number(word.match(/^\d{1,3}(?:[.,]\d{3})+$/)?word.replace(/[.,]/g,""):word.replace(",", ".")));
}
export function tariffEvidenceProblems(candidate:NormalizedNewsCandidate, sources:readonly TariffEvidenceSource[],
  history:readonly TariffSchedule[], asOf:string):string[] {
  const rate=candidate.tariffSchedule;
  if(!rate) return [];
  const problems:string[]=[];
  if(candidate.status!=="Confirmed") problems.push("Tariff must be confirmed in force, not proposed or pending");
  if(rate.issuedOn>asOf||rate.effectiveFrom>asOf) problems.push("Tariff is not yet effective at the research cutoff");
  if(rate.issuedOn!==candidate.publishedAt && rate.effectiveFrom!==candidate.eventDate)
    problems.push("Tariff issue or effective date must match the candidate");
  const allows=[candidate.sourceUrl,...candidate.corroboratingSources.map(s=>s.url)].map(canonicalTariffUrl);
  if(!allows.includes(canonicalTariffUrl(rate.sourceUrl))) problems.push("Tariff source must be cited in the candidate");
  const matches=sources.filter(s=>sourceCanSetRate(s,rate)&&["official-institution","official-decision","official-utility","official-law"].includes(s.sourceType));
  if(!matches.length) problems.push("Tariff requires a directly retrieved official source at the cited URL");
  const tokens=numberTokens(matches.map(s=>s.excerpt||"").join("\n"));
  const includes=(value:number|null)=>value===null||tokens.includes(value);
  const cents=(value:number|null)=>value===null||tokens.includes(value)||tokens.includes(value/100);
  if(rate.kind==="generator" ? ![rate.standardLbpPerKwh,rate.eligibleLbpPerKwh,rate.fee5ALbp,rate.fee10ALbp,rate.extra5ALbp].every(includes) :
    !includes(rate.firstBlockKwh)||![rate.firstRateCents,rate.excessRateCents,rate.fixedCentsPerAmp].every(cents))
    problems.push("One or more submitted rates or fees are absent from the official evidence excerpt");
  const previous=latestTariff([...baselineTariffs,...history],rate.kind,asOf);
  if(previous&&(rate.effectiveFrom<previous.effectiveFrom||
    (rate.effectiveFrom===previous.effectiveFrom&&rate.issuedOn<=previous.issuedOn)))
    problems.push("Tariff is an older period or a duplicate; corrections require a newer official issue date");
  return problems;
}
