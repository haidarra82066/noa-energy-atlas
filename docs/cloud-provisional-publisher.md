# Cloud provisional publisher

The two existing news and law Cloud tasks each perform two tracks in one fresh invocation. The first track publishes corroborated reporting in **Provisional reports** on Energy Briefing. The second checks original evidence and uses the existing strict news, law, or tariff procedure. The tracks can finish independently. Provisional records and history stay outside the legal map, RSS, official tariffs, and bill calculator.

## Editorial contract

1. Fetch authenticated current `origin/main`. Check the routine’s existing schedule, Beirut date, coverage window, and promoted state. Read the shared `src/data/provisional-publications.json`. A date already promoted for official publication can still have new eligible provisional work or reconciliation. In every invocation, review older open reports, including when the current window yields no findings. Reuse the same bounded research pass.
2. Retrieve the official Gazette and supplements, Parliament, relevant ministry and regulator decisions, and dated Cabinet agenda, announcements and adopted decisions where material. First-party announcements establish only the reported stage they support. Use Gherbal’s [legislation](https://www.eljaride.org/ar/legislation) and [notices](https://www.eljaride.org/ar/official-notices) and [Mizan Latest](https://mizanlebanon.com/latest) for issue, date, title, and locator leads. The same Gazette original in both indexes has one evidence lineage. Use public links. Exclude restricted downloads, login material, search snippets, and copied source text.
3. Require a record-specific first-party announcement or decision, or original reporting with independent corroboration. Two newsrooms must have separate reporting. A Gazette-index entry can corroborate a newsroom’s original reporting when it identifies the issue and exact item, and the reporting comes from a different underlying source. An article repeating a Gazette item, official statement, or another newsroom shares that source’s `documentKey` and is `derived`. Two derivative indexes alone are insufficient. Record the exact URL, actual retrieval time, source publication date, event date, issue and printed or PDF page when available, and the exact item/article/paragraph locator. Write concise independent English and Arabic summaries, stage and uncertainty. The validator enforces the bounded data contract, registered publishers, timestamps, document URL and declared provenance. Editorial research establishes materiality, actual retrieval, authority and independence.
4. Use one stable identity across both routines. Prefer `law-YYYY-N` for numbered laws and established Atlas slugs where available. Tariff IDs use `tariff-generator-YYYY-MM` and `tariff-edl-residential-YYYY-MM-DD`. For an undated proposal use `tariff-proposal-<issuer-action>` and leave the effective date unverified. For other reports use a stable issuer/action/identifier slug. Compare dates, identities, sources and all provisional history against verified records before adding a finding. Tariff leads belong here as reported context without structured tariff data. New findings must fall within the normal editorial window.
5. Review every saved `open` report. Use `pending` with `check: "blocked"` when relevant evidence cannot be retrieved or is inadequate. Use `"checked"` after reopening relevant evidence. Put the attempted routes and their results in `coverage` and link the relevant entries from each pending review’s `urls`. Pending-only rechecks do not move the public ledger. A `correct` preserves the identity and archives the earlier text and sources. `retract` requires fresh first-party evidence disproving the report. `supersede` links to an eligible successor on the same topic. `confirm` archives a report only after its matching record has reached main through existing verified gates and the exact fresh primary citation matches the verified entry. Tariff confirmation requires the verified rate and primary notice. Leave a report pending if an official lead cannot pass the existing gates. Every correction or terminal decision has a date, reason and evidence.
6. Complete eligible official publication first and monitor its result, then fetch main before provisional validation. If official coverage fails, keep official state unchanged. A qualifying provisional release can still proceed. Check active publication runs and branches for both tracks. Wait for an active deployment before submitting from current main. If main advances, regenerate against it using the same evidence while it is still current. A stale branch fails validation. GitHub can replace a queued job in the shared production group, so verify the exact workflow and SHA.

## Commands and input

Use a clean worktree, the corresponding routine `news` or `law`, and a unique release suffix for the Beirut date.

```bash
git fetch origin main
base=$(git rev-parse origin/main)
branch="automation/provisional-release/$routine/$beirut_date-$unique"
git switch --create "$branch" "$base"
npm ci
mkdir -p updates/provisional
# Write the bounded public-safe packet to updates/provisional/release.json.
npx --no-install tsx scripts/check-provisional-release.ts prepare "$base"
```

The input contract is `provisionalPacketSchema` in [provisional.ts](../src/data/provisional.ts). Include `routine`, `cutoff` (UTC ISO instant after retrieval), `window.start/end` (Beirut dates), `officialCoverage`, `discoveryCoverage`, `coverageNotes`, `coverage`, `findings`, and `reviews`. Coverage entries include exact `url`, `result` (retrieved, inadequate, unavailable), and a note. Sources use `url`, `publishedAt`, `retrievedAt`, `locator`, optional `issue` and `page`, `documentKey`, `basis`, and bilingual `support`. Bilingual objects have `en` and `ar`. Review actions and fields are enumerated in the schema. All committed data is public.

Only `provisional-only` is eligible to push. Run the full checks, refresh main and commit the three allowed files in one data commit.

```bash
npm run validate:content
npm test
npm audit --omit=dev --audit-level=high
URL=https://haidarra82066.github.io BASE_PATH=/noa-energy-atlas npm run build
git fetch origin main
test "$(git rev-parse origin/main)" = "$base" || exit 1
git add updates/provisional/release.json src/data/provisional-publications.json public/deployment-marker.json
git commit -m ':newspaper: Publish provisional reporting [skip pages]'
candidate=$(git rev-parse HEAD)
git push origin "HEAD:refs/heads/$branch"
```

[Validate provisional Atlas intelligence](https://github.com/haidarra82066/noa-energy-atlas/actions/workflows/provisional-update.yml) uses trusted main to verify the exact candidate under the provisional allowlist. The candidate must be a single direct successor. It can change only the three named regular data files. The trusted verifier re-integrates the packet and checks the exact generated ledger and marker. The local verification command, from a checkout at the trusted base, is `npx --no-install tsx scripts/check-provisional-release.ts verify "$base" "$candidate" "$branch"`.

[Deploy validated Atlas intelligence from main](https://github.com/haidarra82066/noa-energy-atlas/actions/workflows/intelligence-publish.yml) repeats verification under the common production lock, validates, tests, audits, builds both artifacts and compares the candidate and rollback Prices snapshots. It deploys the immutable artifact, checks the exact public marker, ledger and Energy Briefing HTML and advances main with a lease. A post-deploy failure redeploys and checks the prior marker, Prices, briefing and ledger from the rollback artifact. Only GitHub Actions deploys or advances main.

## Results and verification

- **Verified success** or **verified no-op** requires the full existing official gates and official state promotion. Report it separately from the provisional outcome.
- **Provisional-only** requires the production workflow to complete for the candidate SHA, promotion to main, and exact marker and live ledger verification. Report cutoff, source gaps, added/reconciled/open counts, workflow URL and public links. The official task can be source-blocked at the same time.
- **No-op** means complete coverage for the provisional pass with no eligible new or changed record. There is no provisional branch or deployment.
- **Source-blocked** means incomplete coverage with no eligible provisional change. Report the unresolved coverage gap. Report failed, canceled and rolled-back runs separately.

Compare exact workflow SHAs and the live [marker](https://haidarra82066.github.io/noa-energy-atlas/deployment-marker.json), [provisional ledger](https://haidarra82066.github.io/noa-energy-atlas/provisional-ledger.json), and [Energy Briefing](https://haidarra82066.github.io/noa-energy-atlas/updates/#provisional). The provisional marker’s `provisionalLedgerSha256` hashes the exact ledger response bytes. Its first 20 hex characters form the publication ID. A subsequent verified deployment replaces the top-level marker. In that case compare the live provisional digest against the ledger on current main. With a local build of the deployed SHA, use `VERIFY_PROVISIONAL_LEDGER=1 npm run smoke:production -- <publication-id>` to verify the marker, briefing digest, ledger and Prices snapshot. Report both deployment IDs if the two tracks deploy sequentially.

## Schedule prompt amendments

Append the following to each existing prompt after maintenance is deployed.

> In this same fresh Cloud run, also follow docs/cloud-provisional-publisher.md from authenticated current origin/main. Read and check the shared open backlog, including older reports, in one bounded pass. Seek original official evidence first and distinguish stage, dates and uncertainty. Use Gherbal and Mizan only as secondary Gazette leads and treat entries for the same original as one evidence lineage. Publish only qualified bilingual provisional reports through their separate workflow and allowlist. Preserve strict verified gates and state. Finish any eligible verified release first, then refresh main and reconcile only against already published Atlas records with exact official citations. An official source gap can permit a separately qualified provisional release, never a verified success or unchanged result. Follow each exact publication through production and report both outcomes, gaps, counts, marker, ledger and workflow links. Do not dispatch another task or change cadence, model, or coverage window.

Append to the existing news prompt.

> Use routine=news for the provisional packet. Keep the existing news, tariff verification and Prices calculator isolated. Cover meaningful news and market leads within the news window and recheck the shared open backlog for verified matches.

Append to the existing law prompt.

> Use routine=law for the provisional packet. Keep controlling Gazette/Parliament coverage, amendment and implementation checks and the strict law procedure. Cover material legal, regulatory, standards, institutional and policy leads within the law window and recheck the shared open backlog for verified matches.
