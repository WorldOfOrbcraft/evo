import assert from 'node:assert/strict'
import test from 'node:test'
import { JSDOM } from 'jsdom'
import { mergeWikipediaReadingZh } from './merge-wikipedia-reading-zh.mjs'

const fixture = {
  chineseHtml: '<p>原有中文<a href="#cite_note-1">[1]</a></p><ol><li id="cite_note-1">中文来源</li></ol>',
  englishHtml: '<p>English text<sup id="cite_ref-2"><a href="#cite_note-English-2">[2]</a></sup></p>'
    + '<ol><li id="cite_note-English-2"><a href="#cite_ref-2">↑</a><cite id="bib"><a href="https://doi.org/10.0000/example">English paper</a></cite></li></ol>',
  englishRevision: 42,
  sections: [{ heading: '补充', paragraphs: [{ text: '补译内容', references: [2, 2] }] }],
}

test('keeps Chinese citations and connects translated paragraphs to the English bibliography', () => {
  const doc = new JSDOM(mergeWikipediaReadingZh(fixture)).window.document
  assert.equal(doc.getElementById('cite_note-1').textContent, '中文来源')
  assert.equal(doc.querySelectorAll('a[href="#evo-en-cite-2"]').length, 1)
  assert.equal(doc.getElementById('evo-en-cite-2').value, 2)
  assert.equal(doc.querySelector('#evo-en-cite-2 cite a').href, 'https://doi.org/10.0000/example')
  assert.equal(doc.querySelector('a[href="#cite_ref-2"]'), null)
})

test('rejects references missing from the pinned English revision', () => {
  assert.throws(() => mergeWikipediaReadingZh({
    ...fixture, sections: [{ heading: '补充', paragraphs: [{ text: '补译内容', references: [3] }] }],
  }), /English citation 3 is absent from revision 42/)
})

test('preserves translated table cells, nested branches and pinned references', () => {
  const doc = new JSDOM(mergeWikipediaReadingZh({
    ...fixture,
    sections: [{ heading: '补充', paragraphs: [{
      text: '补译内容', references: [2],
      table: { caption: '物种数', columns: ['类群', '数目'], rows: [['鸟纲', '3']] },
      tree: [{ label: '恐龙总目', children: [{ label: '兽脚类', children: [{ label: '鸟纲' }] }] }],
    }] }],
  })).window.document
  assert.equal(doc.querySelector('table caption').textContent, '物种数')
  assert.deepEqual([...doc.querySelectorAll('table tbody td')].map(cell => cell.textContent), ['鸟纲', '3'])
  assert.equal(doc.querySelector('section > ul > li > ul > li > ul > li').textContent, '鸟纲')
  assert.equal(doc.querySelector('section a[href="#evo-en-cite-2"]').textContent, '[英 2]')
})

test('resolves a citation whose original anchor contains a literal percent sign', () => {
  const content = mergeWikipediaReadingZh({
    ...fixture,
    englishHtml: fixture.englishHtml.replaceAll('cite_note-English-2', 'cite_note-Author%Author-2'),
  })
  const doc = new JSDOM(content).window.document
  assert.match(doc.getElementById('evo-en-cite-2').textContent, /English paper/)
})

test('keeps paragraph source links that occur in the verified English source', () => {
  const url = 'https://doi.org/10.0000/example'
  const html = mergeWikipediaReadingZh({
    ...fixture,
    sections: [{ heading: '补充', paragraphs: [{ text: '补译内容', sourceLinks: [
      { label: '来源研究', url },
      { label: '重复', url },
      { label: '错误链接', url: 'https://example.org/absent' },
      { label: '固定版本', url: 'https://en.wikipedia.org/w/index.php?oldid=42' },
    ] }] }],
  })
  const section = new JSDOM(html).window.document.querySelector('section')
  assert.deepEqual([...section.querySelectorAll('small a')].map(link => [link.textContent, link.href]), [
    ['来源研究', url], ['固定版本', 'https://en.wikipedia.org/w/index.php?oldid=42'],
  ])
})

test('renders inline external links found in the pinned revision', () => {
  const url = 'https://doi.org/10.0000/example'
  const html = mergeWikipediaReadingZh({
    ...fixture,
    sections: [{ heading: '补充', paragraphs: [{
      text: `[来源研究](${url})、[未核实](https://example.org/absent)`,
      sourceLinks: [{ label: '来源研究', url }],
    }] }],
  })
  const section = new JSDOM(html).window.document.querySelector('section')
  assert.equal(section.querySelector('p a').href, url)
  assert.equal(section.querySelectorAll('a').length, 1)
})

test('keeps letter and grouped note references distinct from numbered references', () => {
  const content = mergeWikipediaReadingZh({
    ...fixture,
    englishHtml: fixture.englishHtml + '<p><a href="#cite_note-note-a">[a]</a> <a href="#cite_note-lower-roman">[note 1]</a></p>'
      + '<ol><li id="cite_note-note-a">Letter note</li><li id="cite_note-lower-roman">Grouped note</li></ol>',
    sections: [{ heading: '补充', paragraphs: [{ text: '补译内容', references: [2, 'a', 'note 1'] }] }],
  })
  const doc = new JSDOM(content).window.document
  assert.match(doc.getElementById('evo-en-cite-a').textContent, /\[英 a\] Letter note/)
  assert.ok(doc.querySelector('a[href="#evo-en-cite-note%201"]'))
  assert.ok(doc.getElementById('evo-en-cite-note 1'))
  assert.ok(doc.getElementById('evo-en-cite-2'))
})

test('links a decimal reference label to its own pinned reference entry', () => {
  const content = mergeWikipediaReadingZh({
    ...fixture,
    englishHtml: fixture.englishHtml + '<p><a href="#cite_note-original-7">[1.2]</a></p>'
      + '<ol><li id="cite_note-original-7">Page-specific reference</li></ol>',
    sections: [{ heading: '补充', paragraphs: [{ text: '补译内容', references: ['1.2'] }] }],
  })
  const doc = new JSDOM(content).window.document
  assert.ok(doc.querySelector('a[href="#evo-en-cite-1.2"]'))
  assert.match(doc.getElementById('evo-en-cite-1.2').textContent, /Page-specific reference/)
})
