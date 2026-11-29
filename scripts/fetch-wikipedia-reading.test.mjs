import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { JSDOM } from 'jsdom';
import { cleanHtml, createRequester, fetchReading, retryDelay } from './fetch-wikipedia-reading.mjs';

test('keeps sections, citations and bibliography while discarding active content and media', () => {
  const html = cleanHtml(`<h2 id="Description" onclick="bad()">Description</h2><p>Text<sup id="cite_ref-1"><a href="#cite_note-1">[1]</a></sup><img src="https://tracker.test/pixel" onerror="bad()"><script>bad()</script><iframe src="https://tracker.test"></iframe><a href="javascript:bad()">unsafe</a><a href="https://tracker.test/?id=1">external citation</a></p><h2>References</h2><ol><li id="cite_note-1"><cite>Author. Book.</cite></li></ol><svg><script>bad()</script></svg>`, 'https://en.wikipedia.org');
  const document = new JSDOM(html).window.document;
  assert.equal(document.querySelector('h2').textContent, 'Description');
  assert.equal(document.querySelector('#cite_ref-1 a').getAttribute('href'), '#cite_note-1');
  assert.match(document.querySelector('#cite_note-1').textContent, /Author\. Book/);
  assert.equal(document.querySelectorAll('script,iframe,img,svg,[onclick],[onerror],a[href^="javascript:"]').length, 0);
  const external = document.querySelector('a[href="https://tracker.test/?id=1"]');
  assert.equal(external.textContent, 'external citation');
  assert.equal(external.rel, 'noreferrer');
});

test('validates both identities and requests simplified Chinese at the pinned revision', async () => {
  const calls = [];
  const request = async url => {
    calls.push(new URL(url));
    return calls.length === 1
      ? { query: { pages: [{ pageid: 7, title: '提塔利克鱼属', revisions: [{ revid: 123, timestamp: '2025-01-01T00:00:00Z' }] }] } }
      : { parse: { title: '提塔利克鱼属', pageid: 7, revid: 123, text: '<p>正文</p>' } };
  };
  const result = await fetchReading({ language: 'zh', title: '提塔利克鱼属', oldid: '123', request });
  assert.equal(calls[1].searchParams.get('variant'), 'zh-hans');
  assert.equal(calls[1].searchParams.get('oldid'), '123');
  assert.equal(result.source.revisionId, 123);
  assert.match(result.source.sourceUrl, /oldid=123/);
  assert.deepEqual(result.content.media, []);
  await assert.rejects(fetchReading({ language: 'zh', title: 'wrong', oldid: '123', request: async () => ({ query: { pages: [{ pageid: 7, title: 'other', revisions: [{ revid: 123, timestamp: 'x' }] }] } }) }), /identity/);
  let n = 0;
  await assert.rejects(fetchReading({ language: 'en', title: 'Tiktaalik', oldid: '123', request: async () => ++n === 1 ? { query: { pages: [{ pageid: 7, title: 'Tiktaalik', revisions: [{ revid: 123, timestamp: 'x' }] }] } } : { parse: { title: 'Tiktaalik', pageid: 7, revid: 124, text: '<p>x</p>' } } }), /identity/);
});

test('honors server throttling and rejects generic user agents', async () => {
  assert.throws(() => createRequester({ userAgent: 'node' }), /user-agent/i);
  assert.equal(retryDelay('10', 0), 10000);
  let calls = 0;
  const waits = [];
  const request = createRequester({ userAgent: 'Evo/1.0 (https://example.org/contact)', intervalMs: 1000, wait: async ms => waits.push(ms), fetchImpl: async () => ++calls === 1 ? new Response('', { status: 429, headers: { 'retry-after': '10' } }) : new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } }) });
  assert.deepEqual(await request('https://en.wikipedia.org/w/api.php'), {});
  assert.equal(calls, 2);
  assert.ok(waits.includes(10000));
});

test('local Tiktaalik samples preserve sections and references', async t => {
  for (const lang of ['en', 'zh']) {
    let sample;
    try { sample = JSON.parse(await readFile(`.local/wikipedia-reading/tiktaalik-${lang}.json`, 'utf8')); }
    catch (error) { if (error.code === 'ENOENT') { t.diagnostic(`Optional local ${lang} sample absent`); continue; } throw error; }
    const doc = new JSDOM(sample.content.html).window.document;
    assert.equal(sample.source.project, `${lang}wiki`);
    assert.ok(doc.querySelectorAll('h2, h3').length >= 2);
    assert.ok(doc.querySelector('[id^="cite_note"]'));
    assert.ok(doc.querySelectorAll('p').length >= 3);
    assert.equal(doc.querySelectorAll('script, iframe, img, video, audio, [style], [onclick]').length, 0);
  }
});
