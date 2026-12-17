import type { GridTariff, GeneratorTariff } from "./tariffs";

function validKwh(value:number) { return Number.isFinite(value)&&value>=0&&value<=100000; }
export function estimateGrid(rate:GridTariff,kwh:number,amps:number) {
  if(!validKwh(kwh)||!Number.isInteger(amps)||amps<1||amps>200) return null;
  const energy=Math.round(Math.min(kwh,rate.firstBlockKwh)*rate.firstRateCents+
    Math.max(0,kwh-rate.firstBlockKwh)*rate.excessRateCents)/100;
  const fixed=rate.fixedCentsPerAmp===null?null:rate.fixedCentsPerAmp*amps/100;
  return {energy,fixed,total:fixed===null?null:energy+fixed};
}
export function estimateGenerator(rate:GeneratorTariff,kwh:number,amps:number,eligible:boolean) {
  if(!validKwh(kwh)||!Number.isInteger(amps)||amps<5||amps>100||amps%5!==0) return null;
  const unitRate=eligible?rate.eligibleLbpPerKwh:rate.standardLbpPerKwh;
  if(unitRate===null||(amps>10&&rate.extra5ALbp===null)) return null;
  const fixed=amps===5?rate.fee5ALbp:rate.fee10ALbp+(amps-10)/5*(rate.extra5ALbp??0);
  const energy=Math.round(unitRate*kwh);
  return {energy,fixed,total:energy+fixed};
}

