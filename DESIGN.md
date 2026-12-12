# Noa Energy Atlas

## Overview

The Law Network opens directly on the full interactive graph. Energy Briefing opens on the latest dated story. Both destinations share the same two masthead tabs.

## Colors

The default edition uses a white plotting field, a cool gray page and dark labels. Blue identifies selection and navigation. Muted sector colors repeat in the legend and the node symbols. Arrows mark the direction recorded in the ledger. An explicit theme choice persists across visits. See the [edition palette](src/styles/edition.css) and the [full-map palette](src/styles/map.css).

## Typography

Use the system sans serif throughout. A medium-weight heading introduces the page, followed by its subject and scope. Use tabular numerals for record counts, dates and figure captions. See [edition typography](src/styles/edition.css).

## Layout

The map fills the viewport below the masthead. The wide view groups records by sector around each sector’s most connected record. A portrait view lays out the same records in two sector columns. Search, sector selection and camera controls float over the canvas. A selected record opens a dismissible dossier.

In the briefing, pair the dated lead story with the editorial illustration of a transmission tower and coastal hills. On phones the illustration sits above the headline. Topic filters, an article count and expandable analyses support scanning. Keep links to affected instruments and named original sources inside the analysis. See [briefing stories](src/pages/updates.astro#L33).

## Components

**Law Network.** Use a circle for each record and an arrow for each documented relationship. Circle size reflects connection count in the wide view. Readers can move individual records, pan the background, zoom at the pointer or pinch. Selecting a record highlights its connected records. The dossier links to the source texts and shows the record’s own review date. The light theme uses the transparent phoenix on a paper-colored surface. See the [map component](src/components/RelationshipAtlas.astro) and [edition styles](src/styles/edition.css).

**Full map.** Full map opens the complete record view at `/evidence/?view=records`. Preserve the sector overview, search, filters, pan, pinch, zoom, draggable records, keyboard navigation and shareable view links. Keep the filtered directory and relationship ledger available alongside the graph. See [full atlas](src/components/RelationshipAtlas.astro) and [relationship ledger](src/pages/relationships.astro).

**Dossiers.** Lead with the instrument title, status, year and summary. Let readers follow an adjacent record, open the legal dossier and consult its sources. Preserve direct links for keyboard use, browser history and sharing. See [instrument page](src/pages/instruments/%5Bslug%5D.astro).

**Noa.** Retain the phoenix artwork in the masthead. The edition footer and reference-page rail offer Noa’s atlas note, which explains the review schedule and links to recent briefings. See [layout](src/layouts/BaseLayout.astro) and [atlas note](src/components/NoaPanel.astro).
