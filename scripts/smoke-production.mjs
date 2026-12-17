const base=(process.argv[2]||process.env.DEPLOY_URL||"https://haidarra82066.github.io/noa-energy-atlas").replace(/\/$/,"");
const expected=process.argv[3]||process.env.PUBLICATION_ID||"";
const deadline=Date.now()+Number(process.env.SMOKE_TIMEOUT_MS||240000);
const wait=(ms)=>new Promise((resolve)=>setTimeout(resolve,ms));
let marker=null,lastError="";
while(Date.now()<deadline){
  try{
    const response=await fetch(`${base}/deployment-marker.json`,{cache:"no-store",signal:AbortSignal.timeout(15000)});
    if(response.ok){marker=await response.json();if(!expected||marker.publicationId===expected)break}
    lastError=`marker HTTP ${response.status}`;
  }catch(error){lastError=String(error)}
  await wait(10000);
}
if(expected&&marker?.publicationId!==expected)throw new Error(`Deployment marker did not reach ${expected}: ${lastError}`);
for(const path of ["/","/updates/","/instruments/","/relationships/","/manifest.webmanifest"]){
  const response=await fetch(`${base}${path}`,{redirect:"follow",cache:"no-store",signal:AbortSignal.timeout(20000)});
  if(!response.ok)throw new Error(`${path} returned HTTP ${response.status}`);
  const text=await response.text();if(text.length<100)throw new Error(`${path} returned an unexpectedly short body`);
}
console.log(JSON.stringify({status:"PASS",base,publicationId:marker?.publicationId||null,routes:5}));

// On a new deployment, compare the live structured tariff snapshot to the artifact that was built.
// Rollback uses its own prior marker; never compare it with the candidate's prices.
const { readFile } = await import("node:fs/promises");
const localMarker = await readFile("dist/deployment-marker.json","utf8").then(JSON.parse).catch(error=>{
  if(error.code==="ENOENT") return null;
  throw error;
});
if(localMarker && localMarker.publicationId===marker?.publicationId) {
  const localPrices=await readFile("dist/prices/index.html","utf8");
  const priceVersion=/data-tariff-version="([a-f0-9]{20})"/.exec(localPrices)?.[1];
  if(!priceVersion) throw new Error("Built Prices page is missing its tariff snapshot");
  let verified=false;
  // A routine UI release can leave the general publication marker unchanged.
  while(Date.now()<deadline){
    const live=await fetch(`${base}/prices/?version=${priceVersion}`,{cache:"no-store",signal:AbortSignal.timeout(15000)})
      .then(async r=>r.ok?await r.text():"").catch(()=>"");
    if(live.includes(`data-tariff-version="${priceVersion}"`)){verified=true;break;}
    await wait(5000);
  }
  if(!verified) throw new Error("Live Prices page did not reach the built tariff snapshot");
  console.log(JSON.stringify({status:"PASS",tariffSnapshot:priceVersion,route:"/prices/"}));
}
