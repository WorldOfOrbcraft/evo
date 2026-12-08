import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { buildWikipediaReading } from './build-wikipedia-reading.mjs'
import { wikipediaReadingPath } from '../src/utils/wikipediaReadingPath.mjs'

const page = {
  namespace: 'atlas',
  id: 'example',
  language: 'zh',
  title: '示例 & 测试',
  sources: [
    { language: 'zh', title: '示例', revisionId: 123 },
    { language: 'en', title: 'Example species', revisionId: 456 },
  ],
  changes: '英文独有内容已补译。',
  html: '<h2 id="Sources">资料</h2><p>正文<a href="#cite_note-1">[1]</a></p><ol><li id="cite_note-1">书目</li></ol><script>bad()</script>',
}

test('publishes the bilingual provenance, local citations and manifest entry', t => {
  const out = mkdtempSync(join(tmpdir(), 'evo-reading-test-'))
  t.after(() => rmSync(out, { recursive: true }))
  const manifest = buildWikipediaReading([page, {
    ...page, language: 'en', title: 'Example', sources: [page.sources[1]],
    relatedSources: [{ language: 'zh', title: '相关条目', revisionId: 789, reason: 'Species-level article' }],
  }], out)
  assert.equal(manifest.entries.atlas.example.zh, true)
  assert.equal(manifest.entries.atlas.example.en, true)
  assert.deepEqual(manifest.relatedAtlas.example, [{ language: 'zh', title: '相关条目', revisionId: 789 }])
  const html = readFileSync(join(out, 'atlas', 'example', 'zh', 'index.html'), 'utf8')
  for (const marker of ['lang="zh-Hans"', '示例 &amp; 测试', 'oldid=123', 'oldid=456', 'action=history',
    '/wiki/Example_species', 'CC BY-SA 4.0', page.changes, 'href="#cite_note-1"', 'id="cite_note-1"',
    'href="../en/index.html"']) {
    assert.ok(html.includes(marker), marker)
  }
  assert.doesNotMatch(html, /<script|bad\(\)/)
  const english = readFileSync(join(out, 'atlas', 'example', 'en', 'index.html'), 'utf8')
  assert.match(english, /Related Wikipedia articles[\s\S]*oldid=789[\s\S]*Species-level article/)
})

test('rejects invalid identities and duplicate pages before writing', () => {
  assert.throws(() => buildWikipediaReading([{ ...page, id: '' }]), /Invalid Wikipedia reading page/)
  assert.throws(() => buildWikipediaReading([{ ...page, id: 'Example' }, { ...page, id: 'example' }], tmpdir()), /Conflicting Wikipedia reading paths/)
  assert.throws(() => buildWikipediaReading([page, page], tmpdir()), /Duplicate Wikipedia reading page/)
  assert.throws(() => buildWikipediaReading([{ ...page, sources: [{ language: 'en', title: 'Example', revisionId: 0 }] }]), /source identity/)
  assert.throws(() => buildWikipediaReading([{ ...page, html: '<p><a href="#missing">Text</a></p>' }]), /Missing anchor #missing/)
})

test('renders Wikipedia red links as text and keeps their fragment targets', t => {
  const out = mkdtempSync(join(tmpdir(), 'evo-reading-redlink-'))
  t.after(() => rmSync(out, { recursive: true }))
  buildWikipediaReading([{ ...page, html: '<p><a href="#taxon">See taxon</a>'
    + '<a id="taxon" href="/w/index.php?title=Missing&amp;redlink=1&amp;action=edit"><i>Missing</i></a>'
    + '<a href="/wiki/Present">Present</a></p>' }], out)
  const html = readFileSync(join(out, 'atlas', 'example', 'zh', 'index.html'), 'utf8')
  assert.match(html, /<span id="taxon"><i>Missing<\/i><\/span>/)
  assert.match(html, /href="https:\/\/zh\.wikipedia\.org\/wiki\/Present"/)
  assert.doesNotMatch(html, /redlink=1/)
})

test('links bare DOI identifiers within citations', t => {
  const out = mkdtempSync(join(tmpdir(), 'evo-reading-doi-'))
  t.after(() => rmSync(out, { recursive: true }))
  buildWikipediaReading([{ ...page, html: '<p><cite><a>10.7554/eLife.80092</a></cite>'
    + '<a>10.7554/outside-citation</a><cite><a>10.invalid</a></cite></p>' }], out)
  const html = readFileSync(join(out, 'atlas', 'example', 'zh', 'index.html'), 'utf8')
  assert.match(html, /href="https:\/\/doi\.org\/10\.7554\/eLife\.80092"/)
  assert.match(html, /<a>10\.7554\/outside-citation<\/a>/)
  assert.match(html, /<a>10\.invalid<\/a>/)
})

test('rejects damaged Chinese text before publishing a bilingual batch', t => {
  const out = mkdtempSync(join(tmpdir(), 'evo-reading-encoding-'))
  t.after(() => rmSync(out, { recursive: true }))
  const zh = { ...page, language: 'zh' }
  for (const damaged of [{ title: '????' }, { changes: '????' }, { html: '<p>\uFFFD</p>' },
    { html: '<p>&#63;&#63;&#63;&#63;</p>' }, { additionalAttribution: '??\uFFFD' }]) {
    assert.throws(() => buildWikipediaReading([{ ...page, language: 'en' }, { ...zh, ...damaged }], out), /Corrupted Chinese text/)
  }
  assert.throws(() => readFileSync(join(out, 'manifest.json')), { code: 'ENOENT' })
})

test('publishes portable disjoint paths while preserving original manifest IDs', t => {
  const out = mkdtempSync(join(tmpdir(), 'evo-reading-path-'))
  t.after(() => rmSync(out, { recursive: true }))
  const ids = ['txn:157112', 'a/b', '../outside', 'CON', '~0078', '空', '__proto__']
  const pages = ids.flatMap(id => ['en', 'zh'].map(language => ({ ...page, id, language })))
  const manifest = buildWikipediaReading(pages, out)
  assert.equal(wikipediaReadingPath('example-1'), 'example-1')
  assert.equal(wikipediaReadingPath('txn:157112'), '~00740078006e003a003100350037003100310032')
  assert.equal(new Set(ids.map(wikipediaReadingPath)).size, ids.length)
  for (const id of ids) {
    const segment = wikipediaReadingPath(id)
    assert.match(segment, /^[a-z0-9_~-]+$/i)
    assert.equal(manifest.entries.atlas[id].en, true)
    assert.match(readFileSync(join(out, 'atlas', segment, 'zh', 'index.html'), 'utf8'), /href="..\/en\/index.html"/)
  }
  assert.throws(() => wikipediaReadingPath('a/'.repeat(128)), /portable path length/)
})
