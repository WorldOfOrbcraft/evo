# Evo content verification brief (fact-checker)

You verify one draft file written by another writer for the Evo Atlas deep-time science site.
You did not write it. Assume nothing in it is correct until you have re-opened the source.

For EVERY citation object in the draft (in `time.cite`, `facts[].cites`, `causes[].supports`,
`causes[].contradicts`):
1. Open the source yourself (https://doi.org/<doi>, the publisher HTML, PMC, arXiv/EarthArXiv, or the
   `url` the writer listed in `sourcesRead`). If you cannot open the full text or the page that
   contains the quote, the verdict is `unverifiable`.
2. Check that the `quote` appears in the source (verbatim, allowing whitespace/typography differences),
   and that the `locator` (page/table/figure/section) is right.
3. Check DOI, title, first author and year against the source.
4. Check every number that the entry derives from that quote: `time` ages and uncertainties
   (and their level 2σ/1σ), `measures[].value/low/high/unit`, and numbers inside `facts[].en/zh`.
   Unit conversions: Myr→kyr ×1000, ka→Ma ÷1000.
5. Check that the English and Chinese statements say the same thing and do not claim more than the
   source does (causal language, "global" vs local, taxonomic level, dataset).

Verdicts per item: `pass`, `corrected` (you fixed a number/locator/quote and give the corrected value
and the evidence), `unverifiable` (could not open or could not find it), `wrong` (source says
something else; give what it says).

Output a JSON file (the path is in your task) with:
```json
{ "package": "P3", "checker": "haiku", "items": [
  { "entryId": "...", "path": "facts[1].cites[0]", "doi": "...", "verdict": "pass|corrected|unverifiable|wrong",
    "checkedNumbers": ["90 kyr", "84–97 kyr"], "note": "what you checked / what is wrong",
    "correction": { "field": "measures[0].value", "from": 90, "to": 92, "evidence": "verbatim quote + locator" } } ],
  "entryVerdicts": [ { "entryId": "...", "verdict": "pass|needs-correction|drop", "reason": "..." } ],
  "sourcesOpened": [ { "doi": "...", "url": "...", "accessible": "full-text|abstract-only|blocked" } ] }
```
Rules: never invent a correction. If the source cannot be opened, say `unverifiable`, do not guess.
Do not edit the draft or any other file — write only your own output file.
