# Interface design system

Inter Variable is the primary typeface. JetBrains Mono marks opaque IDs, digests, state indicators and measured counts. Fonts ship locally. The application uses dark obsidian surfaces with mint actions, amber review indicators and blue information markers. Light and system themes are selectable in Settings. Status labels include text and a shape cue. The chart repeats totals as text.

The wide desktop sidebar is 248 px and collapses to 64 px. A 64 px header contains breadcrumbs and the search shortcut. Large navigation groups scroll independently. Narrow screens use a Radix navigation dialog. Cards use 10 px corners. Primary actions sit alongside the page title and move below it on narrow screens. The public reference imagery is confined to the design research.

The text, secondary text and accent tokens were measured against the background, sidebar, panel and control surface in both themes. All 24 pairs exceeded 4.5:1, with a minimum of 5.78:1. The measurements cover these text tokens. Chart series, focus indicators and every page state require separate evaluation. Run python3 tests/responsive/contrast.py to repeat the calculation. [Measured contrast ratios](../testing/results/contrast.json)
