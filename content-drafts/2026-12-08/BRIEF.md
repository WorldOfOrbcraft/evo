# Evo content drafts — batch 2026-12-08 (shared brief for every writer)

Evo Atlas (https://evo-lovat.vercel.app/evo/) is a real, bilingual (English + Simplified Chinese)
deep-time science site. You are drafting entries for its **extinction ledger** and its
**Earth-system event list**. An editor will verify every number against the cited source before
anything is published, and unverifiable statements are deleted. So:

## Hard rules (read twice)
1. **Never invent** a fact, number, age, uncertainty, page, figure/table number, DOI, author list,
   title or quote. If you cannot open and read the source text, do not cite it. Leave a field out and
   write the gap into the entry's `gaps` array instead.
2. Every number (age, percentage, duration, count, volume, diameter) must come with a citation whose
   `quote` is a **verbatim** sentence or table cell copied from the source you actually read (max ~40
   words), and a `locator` (page "p. 5" / "pp. 5–6", "Table 2", "Fig. 3", or section name if the
   source has no pages, e.g. "Results, para 2"). Open-access full text (PMC, journal OA pages,
   publisher HTML, arXiv/EarthArXiv, Wikipedia is NOT acceptable as a source — but you may use
   Wikipedia only to *find* the primary paper and its DOI) is the practical way to do this.
3. Prefer peer-reviewed primary papers and major reviews with DOIs. Give the DOI exactly as printed
   by the publisher. Check the DOI resolves (fetch https://doi.org/<doi> or the publisher page).
4. When studies disagree, include both values as separate measures and say whose 口径 each is
   (dataset, taxonomic level, region). Do not average or reconcile them.
5. Ages are in Ma (millions of years before present) unless the source gives ka; then convert
   (1 ka = 0.001 Ma) and keep the original in the quote. Use the uncertainty exactly as published
   and state its level (2σ, 1σ, 95% CI, or "unstated").
6. Chinese text: natural, concise scientific Simplified Chinese (not word-by-word translation).
   Use standard Chinese names for stages (e.g. 弗拉斯期, 法门期, 赫南特期) and taxa. Numbers keep
   Arabic numerals. Each statement 1–2 sentences, plain declarative tone, no hype ("catastrophic",
   "dramatic", "devastating" are banned).
7. Write ONLY your own output file. Do not edit any other file in the repository.

## Output format
A single JSON file (UTF-8, 2-space indent) at the path your package names:

```json
{
  "package": "<package id>",
  "writer": "haiku",
  "entries": [ <Entry>, ... ],
  "sourcesRead": [ { "doi": "...", "url": "url you actually read", "accessible": "full-text|abstract-only" } ],
  "packageGaps": [ "things you could not find" ]
}
```

`Entry`:

```json
{
  "id": "kebab-case-unique-id",
  "kind": "extinction | radiation | climate | volcanic | impact | anoxia",
  "title": { "en": "...", "zh": "..." },
  "time": {
    "olderMa": 372.2, "youngerMa": 371.8,
    "basis": "radiometric | astrochronologic | stratigraphic | modelled | editorial-window",
    "olderUncertaintyMa": 0.1, "youngerUncertaintyMa": 0.1, "uncertaintyLevel": "2sigma | 1sigma | unstated",
    "cite": <Citation>
  },
  "icsUnit": "age:frasnian",
  "regions": ["Global"],
  "facts": [
    { "id": "short-id", "en": "One or two sentences.", "zh": "一两句中文。", "cites": [<Citation>, ...] }
  ],
  "measures": [
    { "metric": "genus-loss | species-loss | family-loss | duration | recovery-time | pulse-count | phase-gap | temperature-anomaly | volume | diameter",
      "scope": { "en": "Marine genera (Sepkoski compilation)", "zh": "海洋属（Sepkoski 汇编）" },
      "value": 35, "low": 30, "high": 40, "unit": "% | kyr | count | °C | km3 | km",
      "method": "short English method, e.g. 'Range-through genus counts, stage resolution'",
      "factId": "id of the fact that carries the citation for this number" }
  ],
  "causes": [
    { "id": "short-id", "en": "...", "zh": "...", "status": "leading | contributing | contested",
      "supports": [<Citation>], "contradicts": [<Citation>] }
  ],
  "related": [ { "eventId": "existing-or-new-event-id", "type": "triggered | coincides-with | preceded | followed", "factId": "fact that states the link" } ],
  "gaps": [ "measure or statement you could not source" ]
}
```

`Citation`: `{ "doi": "10.xxxx/...", "title": "...", "authors": "Surname et al.", "year": 2020, "locator": "p. 5 | Table 2 | Fig. 3 | section", "quote": "verbatim text from the source" }`

Field notes
- `time.basis`: `radiometric` (U–Pb, Ar–Ar dates), `astrochronologic`, `stratigraphic` (biostratigraphic
  placement), `modelled` (age model), `editorial-window` (only when no published age exists: then
  use the ICS stage boundaries from `ics-units.txt` and say so in `gaps`).
- `icsUnit`: the stage (`age:*`) in which the event sits, chosen from `ics-units.txt` in this folder
  (IDs and ICS 2026/06 ages in Ma). For Precambrian events use the `period:*` ID.
- `measures` units: percentages `%`; durations and recovery times **kyr** (convert Myr × 1000);
  volumes km3; crater diameters km. `recovery-time` is the time to recover the stated metric.
- Each measure's `scope` must name dataset + taxonomic level + realm (marine/terrestrial) + region.
- `related.eventId` may refer to existing ledger IDs: ediacaran-white-sea-kotlin,
  terminal-ediacaran-extinction, botomian-sinsk-extinction, spice-trilobite-turnover,
  late-ordovician-mass-extinction, ireviken-extinction, mulde-extinction, lau-kozlowskii-extinction,
  kellwasser-extinction, hangenberg-extinction, capitanian-extinction, end-permian-extinction,
  carnian-pluvial-turnover, end-triassic-extinction, toarcian-oae-extinction,
  cenomanian-turonian-oae2, k-pg-extinction, petm-benthic-extinction, grande-coupure,
  quaternary-megafauna-extinction — or to IDs in your own package.

## Two existing high-quality entries (for tone and precision; they are in config/extinction-content.mjs)
1. Kellwasser: fact "The Steinbruch Schmidt age–depth model estimates the duration of the Upper
   Kellwasser black shale and the interval between the two shale beds. The bounds are interquartile
   ranges." / "Steinbruch Schmidt 剖面的年龄—深度模型估算了上凯尔瓦瑟黑色页岩的沉积时长及两层页岩之间的间隔。上下界为四分位区间。"
   cited to Hohmann et al. 2025, doi 10.5194/gchron-7-427-2025, "Section 3.1 and Fig. 3"; measure
   duration 90 kyr (84–97, interquartile), scope "Upper Kellwasser black shale, Steinbruch Schmidt".
2. End-Permian: fact "Meishan ash-bed ages bracket a short marine loss interval. The chronology is
   specific to that section." / "梅山火山灰层测年限定了当地短暂的海洋生物损失时段。该时序适用于这条剖面。"
   cited to Burgess et al. 2014, doi 10.1073/pnas.1317692111, "Abstract and Fig. 1"; measure duration
   60 kyr (12–108), method "U–Pb ash-bed brackets; published 60 ± 48 ka".

Quality over quantity: 8 well-sourced entries beat 15 thin ones. An entry with only a sourced age
and one sourced fact is acceptable; put everything you could not source in `gaps`.
