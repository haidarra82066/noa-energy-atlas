# Open the atlas on a connected law and a dated briefing

Baseline revision `89f157b`. This plan covers the two public entry pages in the GitHub Pages build. The English and Arabic editions use the same instrument, relationship and news records.

| Priority | Baseline evidence | Design decision | Acceptance criterion |
| --- | --- | --- | --- |
| 1 | `src/components/RelationshipAtlas.astro:73` starts the graph with `data-mode="sectors"`. `src/styles/map.css:84` hides the instrument graph in that state. | Open on a readable subgraph around Law 318. Select positions deliberately on desktop and phone. Render edges only when the ledger documents a relationship between two visible records. | A reader can see a named law immediately, select it, read the direction of a documented relationship and open the neighbor’s legal record. |
| 2 | `src/layouts/BaseLayout.astro:28` puts the instrument directory between the map and briefing in the rail. The mobile navigation button is at line 72 in the baseline. | Give Law Network and Energy Briefing adjacent links in a shared masthead. Retain the full map with its sector, search, pan and zoom tools at `/evidence/`. Resolve existing map query links there. | Both destinations appear in the opening viewport at 390px and 1440px. Existing record and sector links lead to the selected record or sector. |
| 3 | `src/pages/updates.astro:22` starts the briefing with a companion avatar. All stories use the same summary structure at line 39. | Use the latest dated record as the lead. Pair it with an editorial illustration, give the headline space, and keep source links and affected instruments inside the story. | Filtering, reading the analysis and opening source links work in either language. |
| 4 | `src/styles/map.css:169` repeats the selected edge trace indefinitely. | Keep nodes stationary. Run a 750ms signal once along the selected record’s edges. Use the existing ease-out curve `cubic-bezier(.23,1,.32,1)` and fade the selected note over 180ms on pointer input. Suppress both effects for keyboard selection or reduced motion. | Connections remain visibly highlighted after playback ends, and rapid selection shows the last record. With reduced motion active, the same selection and evidence are available immediately. |

## Execution order

1. Build the landing component in `src/components/LawNetwork.astro` using the existing relationship and localization exports. The focused panel states each edge in its original direction.
2. Connect `src/pages/index.astro` and `src/pages/updates.astro` through the shared navigation in `src/layouts/BaseLayout.astro`. Place the new front-page styles in `src/styles/edition.css`.
3. Give Energy Briefing a lead story while retaining each existing fragment ID, publication date, filter, translation and source link.
4. Exercise node selection, legal-record navigation, both primary links, filters, keyboard input, mobile, RTL, dark mode and reduced motion. Check the production build at the GitHub Pages base path.

## Verification record

The original browser checks failed on the previous compiled atlas because the opening desktop and phone views hid named laws, and the phone view required a menu to reach the briefing. All eight checks passed on the rebuilt site at the GitHub Pages base path. The test compares the destination of a clicked relationship against the rendered relationship ledger. It also checks named sources, navigation in both directions, viewport overflow and reduced motion.

Run `npm test` and `npm run build` with `BASE_PATH=/noa-energy-atlas`. Use a local Playwright installation and Chrome to run `node scripts/check-landing-journeys.cjs dist`. Set `PLAYWRIGHT_MODULE` and `CHROME_BINARY` when either dependency lives outside the normal discovery path.

Review in Chrome also covered Arabic layout and dark mode, selecting a law by keyboard with motion on and off, filtering the briefing, opening a saved instrument URL, the reference-page navigation drawer and the Noa note. Phone checks used browser emulation.

## Visual treatment

A white diagram sits on a pale gray page. Sans-serif headings, thin rules and blue selection states carry across the atlas and briefing. Sector symbols and labels identify records; arrows follow each relationship from its source to its target. The opening figure shows the selected neighborhood. The full graph and relationship ledger remain one click away.

The briefing illustration is original artwork made with the built-in ImageGen tool. It depicts an imagined landscape. Source file in the website: `public/assets/briefing-grid.webp`.

Generation prompt:

> Wide horizontal editorial print illustration, no lettering. A single bold high voltage lattice transmission tower in the foreground on the right, with taut wires arcing across stepped Mediterranean hills above the coast of Lebanon. Crisp fine copperplate engraved hatching on faded celadon and ivory paper, flat blocks of deep petroleum green, muted mint, a small coral sun against the sky. A contemporary energy journal cover, strong human editorial composition, beautifully spare landscape, exceptionally precise graphic silhouette, horizontal 3:2 crop. No map, labels, frame, icons or text.
