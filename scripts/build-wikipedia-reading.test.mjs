import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { buildWikipediaReading } from './build-wikipedia-reading.mjs'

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
  }], out)
  assert.equal(manifest.entries.atlas.example.zh, true)
  assert.equal(manifest.entries.atlas.example.en, true)
  const html = readFileSync(join(out, 'atlas', 'example', 'zh', 'index.html'), 'utf8')
  for (const marker of ['lang="zh-Hans"', '示例 &amp; 测试', 'oldid=123', 'oldid=456', 'action=history',
    '/wiki/Example_species', 'CC BY-SA 4.0', page.changes, 'href="#cite_note-1"', 'id="cite_note-1"',
    'href="../en/index.html"']) {
    assert.ok(html.includes(marker), marker)
  }
  assert.doesNotMatch(html, /<script|bad\(\)/)
})

test('rejects invalid identities and duplicate pages before writing', () => {
  assert.throws(() => buildWikipediaReading([{ ...page, id: '../outside' }]), /Invalid Wikipedia reading page/)
  assert.throws(() => buildWikipediaReading([page, page], tmpdir()), /Duplicate Wikipedia reading page/)
  assert.throws(() => buildWikipediaReading([{ ...page, sources: [{ language: 'en', title: 'Example', revisionId: 0 }] }]), /source identity/)
  assert.throws(() => buildWikipediaReading([{ ...page, html: '<p><a href="#missing">Text</a></p>' }]), /Missing anchor #missing/)
})
