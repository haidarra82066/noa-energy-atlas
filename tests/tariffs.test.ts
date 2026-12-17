import { estimateGenerator, estimateGrid } from "../src/data/tariff-calculator";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import { baselineTariffs, latestTariff, tariffScheduleSchema, type GeneratorTariff } from "../src/data/tariffs";
import type { NormalizedNewsCandidate } from "../src/data/intelligence";
import { tariffEvidenceProblems, type TariffEvidenceSource } from "../scripts/tariff-evidence";
import ledger from "../src/data/automated-publications.json";

const grid=latestTariff(baselineTariffs,"edl-residential","2026-12-17")!;
const generator=latestTariff(baselineTariffs,"generator","2026-12-17")!;
const update:GeneratorTariff={...generator,effectiveFrom:"2027-01-01",issuedOn:"2027-01-29",standardLbpPerKwh:51100,eligibleLbpPerKwh:56210};
const candidate:NormalizedNewsCandidate={
  id:"candidate-test-tariff",slug:"tariff-integration-fixture",title:"Test fixture for the generator tariff",
  summary:"Synthetic fixture for an isolated test. It is not a real published tariff.",
  whyItMatters:"This exercises the structured publication contract without changing production.",
  sourceType:"official-decision",sourceUrl:update.sourceUrl,publisher:"Ministry of Energy and Water",
  status:"Confirmed",confidence:"High",lastVerifiedAt:"2027-01-30T09:00:00+02:00",eventDate:"2027-01-01",
  publishedAt:update.issuedOn,topics:["electricity","tariff"],geography:"Lebanon",
  relevanceToLebanon:"The fixture exercises the private generator rates for Lebanon.",
  relatedLegalRecordIds:["ins-private-generator-rules"],corroboratingSources:[],uncertainties:[],correctionHistory:[],
  verification:{primarySourceRetrieved:true,sourceIdentityConfirmed:true,eventAndPublicationDatesSeparated:true,
    amendmentStatusChecked:true,implementationStatusChecked:true,articleOrPageLocators:["Test row"],
    contradictions:["No contradictions in this test fixture."],verificationNotes:"Public-data contract test with an explicitly synthetic and isolated excerpt."},
  verifiedFacts:[{claim:"This is a fictional example, only for the test.",sourceUrls:[update.sourceUrl]}],
  analysis:{firstOrderImpact:"Tests the pipeline without altering any live prices.",secondOrderImplications:[],
    affectedStakeholders:["Atlas readers"],whatToWatchNext:"The next genuine monthly tariff from the Ministry."},projectStage:null,numericalClaims:[],
  tariffSchedule:update
};
const official:TariffEvidenceSource={url:update.sourceUrl,finalUrl:update.sourceUrl,ok:true,priority:1,
  sourceType:"official-institution",excerpt:"Fixture: ٥١٬١٠٠ LBP; 56.210 LBP; 385,000; 685,000; 300,000"};

describe("electricity prices",()=>{
  it("uses an incremental EDL block, without inventing a fixed charge",()=>{
    expect(estimateGrid(grid,100,10)).toEqual({energy:10,fixed:null,total:null});
    expect(estimateGrid(grid,150,10)?.energy).toBe(23.5);
    expect(estimateGrid(grid,-1,10)).toBeNull();
  });
  it("uses the chosen generator tier and fixed charge in Lebanese pounds",()=>{
    expect(estimateGenerator(generator,100,5,false)?.total).toBe(5423200);
    expect(estimateGenerator(generator,100,10,true)?.total).toBe(6227000);
    expect(estimateGenerator(generator,0,15,false)?.total).toBe(985000);
    expect(estimateGenerator({...generator,eligibleLbpPerKwh:null},100,5,true)).toBeNull();
    expect(estimateGenerator({...generator,extra5ALbp:null},100,15,false)).toBeNull();
  });
  it("holds the previous schedule until the new bill period and issuance",()=>{
    const later={...grid,effectiveFrom:"2027-02-01",issuedOn:"2027-01-28",excessRateCents:30};
    expect(latestTariff([grid,later],grid.kind,"2027-01-31")).toBe(grid);
    expect(latestTariff([grid,later],grid.kind,"2027-02-01")).toBe(later);
    expect(tariffScheduleSchema.safeParse({...generator,sourceUrl:"https://energyandwater.gov.lb.example/prices"}).success).toBe(false);
  });
  it("checks official provenance, matching figures, effective date and duplicate periods",()=>{
    expect(tariffEvidenceProblems(candidate,[official],[],"2027-01-30")).toEqual([]);
    expect(tariffEvidenceProblems(candidate,[{...official,ok:false}],[],"2027-01-30").join(" ")).toContain("official source");
    expect(tariffEvidenceProblems(candidate,[{...official,excerpt:"51,000; 56,210"}],[],"2027-01-30").join(" ")).toContain("absent");
    expect(tariffEvidenceProblems(candidate,[official],[],"2026-12-30").join(" ")).toContain("not yet effective");
    expect(tariffEvidenceProblems(candidate,[official],[update],"2027-01-30").join(" ")).toContain("duplicate");
  });
  it("publishes an eligible structured rate and marker through the actual integrator in isolation",()=>{
    const fixture=mkdtempSync(resolve(tmpdir(),"noa-tariff-test-"));
    const root=process.cwd();
    for(const dir of ["src/data","public","updates/candidates","updates/research"])
      mkdirSync(resolve(fixture,dir),{recursive:true});
    const save=(path:string,data:unknown)=>writeFileSync(resolve(fixture,path),JSON.stringify(data));
    const read=(path:string)=>JSON.parse(readFileSync(resolve(fixture,path),"utf8"));
    save("src/data/automated-publications.json",ledger);
    save("public/deployment-marker.json",{publicationId:"test-fixture",mode:"design"});
    const cutoff="30 January 2027 at 09:00 Beirut";
    save("updates/research/news-evidence.json",{researchCutoff:cutoff,
      researchCutoffIso:"2027-01-30T07:00:00.000Z",sources:[official]});
    save("updates/candidates/news.json",{researchCutoff:cutoff,coveragePeriod:{start:"2027-01-27",end:"2027-01-30"},
      editorialTimezone:"Asia/Beirut",cadence:"twice-weekly",quietPeriod:false,executiveSummary:[],
      candidates:[candidate],sections:{electricityAvailabilityAndMarketSignals:[],gridEdlAndEnergySecurity:[],
      distributedEnergyStorageAndPrivateGeneration:[],regulationAndPolicyWatch:[],projectsCompaniesAndInvestment:[],
      regionalDevelopments:[],globalDevelopments:[],bessAndDistributedFlexibility:[],actionTakeaways:[]},
      watchlist:[],dataGaps:[],sourcesUsed:[]});
    try{
      const publish=()=>JSON.parse(execFileSync(process.execPath,["--import",
        pathToFileURL(resolve(root,"node_modules/tsx/dist/loader.mjs")).href,resolve(root,"scripts/auto-publish.ts"),"--mode","news"],
        {cwd:fixture,encoding:"utf8"}));
      expect(publish()).toMatchObject({publicChanged:true,published:1});
      const result=read("src/data/automated-publications.json");
      expect(result.news.at(-1).tariffSchedule).toEqual(update);
      expect(read("public/deployment-marker.json")).toMatchObject({mode:"news",publishedRecords:1});
      expect(publish()).toMatchObject({publicChanged:false,rejected:1});
    } finally { rmSync(fixture,{recursive:true,force:true}); }
  });
});
