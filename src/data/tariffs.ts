import { z } from "zod";

export const generatorArchive = "https://energyandwater.gov.lb/ar/prices?type=2";
export const edlBillingNotice = "https://www.edl.gov.lb/news.php?nid=429";
const date = z.iso.date();
const pounds = z.number().int().positive().max(100_000_000);
const cents = z.number().int().nonnegative().max(10000);
const common = {
  effectiveFrom: date, issuedOn: date, sourceUrl: z.url(),
  sourceLocator: z.string().min(4).max(240),
};
const grid = z.object({
  ...common, kind: z.literal("edl-residential"), currency: z.literal("USD"),
  firstBlockKwh: z.number().int().positive().max(10000),
  firstRateCents: cents, excessRateCents: cents,
  fixedCentsPerAmp: cents.nullable(),
}).strict();
const generator = z.object({
  ...common, kind: z.literal("generator"), currency: z.literal("LBP"),
  standardLbpPerKwh: pounds, eligibleLbpPerKwh: pounds.nullable(),
  fee5ALbp: pounds, fee10ALbp: pounds, extra5ALbp: pounds.nullable(),
}).strict();
export const tariffScheduleSchema = z.discriminatedUnion("kind",[grid,generator]).superRefine((rate,ctx)=>{
  const host=new URL(rate.sourceUrl);
  const domain=host.hostname.replace(/^www\./,"");
  const invalid=host.protocol!=="https:" || host.port || host.username || host.password ||
    (rate.kind==="generator" ? domain!=="energyandwater.gov.lb" :
      !["edl.gov.lb","energyandwater.gov.lb","pcm.gov.lb"].includes(domain));
  if(invalid) ctx.addIssue({code:"custom",path:["sourceUrl"],message:"Use an official controlling source"});
  if(rate.kind==="generator" && !rate.effectiveFrom.endsWith("-01"))
    ctx.addIssue({code:"custom",path:["effectiveFrom"],message:"Use the first day of the generator billing month"});
});
export type TariffSchedule = z.infer<typeof tariffScheduleSchema>;
export type GridTariff = Extract<TariffSchedule,{kind:"edl-residential"}>;
export type GeneratorTariff = Extract<TariffSchedule,{kind:"generator"}>;

export const baselineTariffs: readonly TariffSchedule[] = [
  tariffScheduleSchema.parse({
    kind:"edl-residential",currency:"USD",effectiveFrom:"2022-11-01",issuedOn:"2022-11-02",
    firstBlockKwh:100,firstRateCents:10,excessRateCents:27,fixedCentsPerAmp:null,
    sourceUrl:edlBillingNotice,sourceLocator:"EDL low-voltage billing; residential energy blocks",
  }),
  tariffScheduleSchema.parse({
    kind:"generator",currency:"LBP",effectiveFrom:"2026-11-01",issuedOn:"2026-11-26",
    standardLbpPerKwh:50382,eligibleLbpPerKwh:55420,fee5ALbp:385000,fee10ALbp:685000,extra5ALbp:300000,
    sourceUrl:generatorArchive,sourceLocator:"26 November 2026 archive row; full November bulletin for the higher rate and increments",
  }),
];
export function beirutDate(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Beirut",year:"numeric",month:"2-digit",day:"2-digit"}).format(now);
}
export function latestTariff<K extends TariffSchedule["kind"]>(
  rates: readonly TariffSchedule[], kind:K, asOf:string,
): Extract<TariffSchedule,{kind:K}> | undefined {
  return rates.filter((rate): rate is Extract<TariffSchedule,{kind:K}>=>
    rate.kind===kind && rate.effectiveFrom<=asOf && rate.issuedOn<=asOf)
    .sort((a,b)=>b.effectiveFrom.localeCompare(a.effectiveFrom)||b.issuedOn.localeCompare(a.issuedOn))[0];
}
export function sameTariffAmounts(a:TariffSchedule|undefined,b:TariffSchedule):boolean {
  if(!a || a.kind!==b.kind) return false;
  if(a.kind==="generator"&&b.kind==="generator")
    return a.standardLbpPerKwh===b.standardLbpPerKwh&&a.eligibleLbpPerKwh===b.eligibleLbpPerKwh&&
      a.fee5ALbp===b.fee5ALbp&&a.fee10ALbp===b.fee10ALbp&&a.extra5ALbp===b.extra5ALbp;
  if(a.kind==="edl-residential"&&b.kind==="edl-residential")
    return a.firstBlockKwh===b.firstBlockKwh&&a.firstRateCents===b.firstRateCents&&
      a.excessRateCents===b.excessRateCents&&a.fixedCentsPerAmp===b.fixedCentsPerAmp;
  return false;
}
