#!/usr/bin/env node
// Fetch one explicitly identified revision. Output is a source artifact, not a publication.
import { writeFile, mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { JSDOM } from 'jsdom';

const allowed = new Set('p div span section h1 h2 h3 h4 h5 h6 ul ol li dl dt dd blockquote pre code em strong b i u s small sub sup cite q abbr time br hr table caption thead tbody tfoot tr th td a'.split(' '));
const discard = new Set('script style link meta base iframe object embed form input button select textarea video audio source track canvas svg noscript template picture'.split(' '));
const sleep = ms => new Promise(resolveSleep => setTimeout(resolveSleep, ms));

export function wikipediaFragmentId(href) {
  const fragment = href.slice(1);
  try {
    return decodeURIComponent(fragment);
  } catch (error) {
    if (!(error instanceof URIError)) throw error;
    return fragment;
  }
}

// Never copy style, event handlers, remote resources, forms, or arbitrary attributes.
export function cleanHtml(html, origin) {
  const dom = new JSDOM('<!doctype html><body></body>');
  const doc = dom.window.document;
  const template = doc.createElement('template');
  template.innerHTML = html;
  function copy(node, parent) {
    if (node.nodeType === 3) { parent.append(doc.createTextNode(node.data)); return; }
    if (node.nodeType !== 1) return;
    const tag = node.localName.toLowerCase();
    if (discard.has(tag)) return;
    // Mathematical alternatives are text, not permission to reuse the image.
    if (tag === 'img') {
      if (node.classList.contains('mwe-math-fallback-image-inline') || node.classList.contains('mwe-math-fallback-image-display')) parent.append(doc.createTextNode(node.getAttribute('alt') || ''));
      return;
    }
    if (node.classList.contains('mw-editsection') || node.classList.contains('navbox') || node.classList.contains('noprint')) return;
    const out = allowed.has(tag) ? doc.createElement(tag) : parent;
    if (out !== parent) {
      for (const name of ['id', 'lang', 'dir', 'colspan', 'rowspan', 'scope']) {
        const value = node.getAttribute(name);
        if (value && (name !== 'dir' || /^(ltr|rtl|auto)$/.test(value)) && (!['colspan', 'rowspan'].includes(name) || /^\d{1,3}$/.test(value))) out.setAttribute(name, value);
      }
      const value = tag === 'li' && node.getAttribute('value');
      if (value && /^\d{1,6}$/.test(value)) out.setAttribute('value', value);
      if (tag === 'a') {
        const href = node.getAttribute('href');
        try {
          const url = new URL(href, origin + '/');
          if (href?.startsWith('#')) {
            out.setAttribute('href', href);
          } else if (href && ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password) {
            out.setAttribute('href', url.href);
            out.setAttribute('rel', 'noreferrer');
          }
        } catch { /* Leave unsafe or invalid links as text. */ }
      }
      parent.append(out);
    }
    for (const child of node.childNodes) copy(child, out);
  }
  for (const node of template.content.childNodes) copy(node, doc.body);
  return doc.body.innerHTML;
}

export function retryDelay(header, attempt, now = Date.now()) {
  const seconds = Number(header);
  const server = header && Number.isFinite(seconds) ? seconds * 1000 : header ? Date.parse(header) - now : 0;
  return Math.max(1000 * 2 ** attempt, Number.isFinite(server) ? server : 0);
}

export function createRequester({ userAgent, intervalMs = 1000, retries = 3, fetchImpl = fetch, wait = sleep }) {
  if (!userAgent || !/\S+\/\S+/.test(userAgent) || !/(@|https?:\/\/|User:)/i.test(userAgent)) throw new Error('Provide a descriptive --user-agent with version and contact URL, email or wiki User: name');
  if (!Number.isInteger(intervalMs) || intervalMs < 1000 || !Number.isInteger(retries) || retries < 0 || retries > 8) throw new Error('interval must be >= 1000 ms; retries must be 0..8');
  let last = 0;
  return async function request(url) {
    for (let attempt = 0; ; attempt++) {
      const delay = Math.max(0, last + intervalMs - Date.now());
      if (delay) await wait(delay);
      last = Date.now();
      let response;
      try { response = await fetchImpl(url, { headers: { 'User-Agent': userAgent, Accept: 'application/json' }, redirect: 'error', signal: AbortSignal.timeout(30000) }); }
      catch (error) { if (attempt >= retries) throw error; await wait(retryDelay(null, attempt)); continue; }
      if ([429, 500, 502, 503, 504].includes(response.status) && attempt < retries) { await wait(retryDelay(response.headers.get('retry-after'), attempt)); continue; }
      if (!response.ok) throw new Error(`Wikipedia HTTP ${response.status}`);
      if (!/^application\/json\b/i.test(response.headers.get('content-type') || '')) throw new Error('Wikipedia response is not JSON');
      const json = await response.json();
      if (json.error?.code === 'maxlag' && attempt < retries) { await wait(retryDelay(response.headers.get('retry-after'), attempt)); continue; }
      if (json.error) throw new Error(`Wikipedia API: ${json.error.code}: ${json.error.info}`);
      return json;
    }
  };
}

export async function fetchReading({ language, title, oldid, request }) {
  if (!['en', 'zh'].includes(language) || !title || !/^[1-9]\d*$/.test(String(oldid))) throw new Error('Expected --lang en|zh, --title and numeric --oldid');
  const origin = `https://${language}.wikipedia.org`;
  const api = params => `${origin}/w/api.php?${new URLSearchParams({ format: 'json', formatversion: '2', maxlag: '5', ...params })}`;
  const meta = await request(api({ action: 'query', prop: 'revisions', revids: String(oldid), rvprop: 'ids|timestamp' }));
  const pages = meta.query?.pages;
  const page = pages?.[0];
  const rev = page?.revisions?.[0];
  if (pages?.length !== 1 || page.title !== title || !Number.isSafeInteger(page.pageid) || rev?.revid !== Number(oldid) || !rev.timestamp) throw new Error('Revision identity does not match the requested title and oldid');
  const result = await request(api({ action: 'parse', oldid: String(oldid), prop: 'text|revid', ...(language === 'zh' ? { variant: 'zh-hans' } : {}) }));
  const parsed = result.parse;
  if (parsed?.title !== title || parsed.pageid !== page.pageid || parsed.revid !== rev.revid || typeof parsed.text !== 'string' || !parsed.text.trim()) throw new Error('Parsed response identity or content does not match the requested revision');
  const html = cleanHtml(parsed.text, origin);
  if (!html.trim()) throw new Error('Empty content after cleaning');
  const sourceUrl = `${origin}/w/index.php?title=${encodeURIComponent(title.replaceAll(' ', '_'))}&oldid=${oldid}`;
  return {
    schemaVersion: 1,
    source: { project: `${language}wiki`, language, variant: language === 'zh' ? 'zh-hans' : null, title, pageId: page.pageid, revisionId: rev.revid, revisionTimestamp: rev.timestamp, sourceUrl, attribution: `Wikipedia contributors, “${title}”`, attributionUrl: sourceUrl, historyUrl: `${origin}/w/index.php?title=${encodeURIComponent(title.replaceAll(' ', '_'))}&action=history`, license: { name: 'CC BY-SA 4.0', url: 'https://creativecommons.org/licenses/by-sa/4.0/' }, changes: 'HTML adapted for Evo; media and active content removed' },
    content: { format: 'sanitized-html', html, media: [] },
  };
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes('--help')) { console.log('Usage: node scripts/fetch-wikipedia-reading.mjs --lang en|zh --title TITLE --oldid ID --user-agent "App/1.0 (contact)" --out FILE [--interval-ms 1000] [--retries 3]'); return; }
  if (args.length % 2 || args.some((arg, i) => i % 2 === 0 && !['--lang', '--title', '--oldid', '--user-agent', '--out', '--interval-ms', '--retries'].includes(arg))) throw new Error('Invalid arguments; use --help');
  const options = Object.fromEntries(Array.from({ length: args.length / 2 }, (_, i) => [args[i * 2], args[i * 2 + 1]]));
  if (!options['--out']) throw new Error('--out is required');
  const request = createRequester({ userAgent: options['--user-agent'] || process.env.WIKIMEDIA_USER_AGENT, intervalMs: Number(options['--interval-ms'] ?? 1000), retries: Number(options['--retries'] ?? 3) });
  const result = await fetchReading({ language: options['--lang'], title: options['--title'], oldid: options['--oldid'], request });
  const output = resolve(options['--out']);
  await mkdir(dirname(output), { recursive: true });
  await writeFile(output, JSON.stringify(result, null, 2) + '\n', { flag: 'wx' });
  console.log(`Saved ${result.source.project} revision ${result.source.revisionId} to ${output}`);
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) main().catch(error => { console.error(error.message); process.exitCode = 1; });
