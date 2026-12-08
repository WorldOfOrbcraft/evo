import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { JSDOM } from 'jsdom'
import { cleanHtml, wikipediaFragmentId } from './fetch-wikipedia-reading.mjs'
import { wikipediaReadingPath } from '../src/utils/wikipediaReadingPath.mjs'

const licenseUrl = 'https://creativecommons.org/licenses/by-sa/4.0/'
const escape = value => String(value).replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char])

function sourceLinks(source, zh) {
  const { language, title, revisionId } = source
  if (!['en', 'zh'].includes(language) || typeof title !== 'string' || !title.trim()
    || !Number.isSafeInteger(revisionId) || revisionId < 1) {
    throw new Error('Missing verified Wikipedia source identity')
  }
  const origin = `https://${language}.wikipedia.org`
  const key = encodeURIComponent(title.replaceAll(' ', '_'))
  const history = `${origin}/w/index.php?title=${key}&action=history`
  return `<li><a href="${origin}/wiki/${key}">${escape(title)} (${language})</a> ·
    <a href="${origin}/w/index.php?oldid=${revisionId}">${zh ? '固定版本' : 'Revision'} ${revisionId}</a> ·
    <a href="${escape(history)}">${zh ? '编辑历史与贡献者' : 'History and contributors'}</a></li>`
}

export function buildWikipediaReading(pages, out) {
  const manifest = { formatVersion: 1, entries: { atlas: Object.create(null), catalogue: Object.create(null) } }
  const files = new Map()
  const paths = new Map()
  for (const page of pages) {
    const { namespace, id, language, title, sources, html, changes, additionalAttribution, relatedSources = [], authored = false } = page
    if (!Object.hasOwn(manifest.entries, namespace) || !['en', 'zh'].includes(language)
      || typeof id !== 'string' || !id.length
      || typeof title !== 'string' || !title.trim() || typeof changes !== 'string' || !changes.trim()
      || !Array.isArray(sources) || (!authored && !sources.length) || !Array.isArray(relatedSources) || typeof html !== 'string') {
      throw new Error('Invalid Wikipedia reading page')
    }
    const segment = wikipediaReadingPath(id)
    const pathKey = `${namespace}/${segment.toLowerCase()}`
    if (paths.has(pathKey) && paths.get(pathKey) !== id) throw new Error(`Conflicting Wikipedia reading paths: ${paths.get(pathKey)} and ${id}`)
    paths.set(pathKey, id)
    const languages = manifest.entries[namespace][id] ??= {}
    if (languages[language]) throw new Error(`Duplicate Wikipedia reading page: ${namespace}/${id}/${language}`)
    languages[language] = true
    const zh = language === 'zh'
    const firstSource = sources[0]
    const links = sources.map(source => sourceLinks(source, zh)).join('')
    const relatedLinks = relatedSources.map(source => {
      if (typeof source.reason !== 'string' || !source.reason.trim()) throw new Error('Related Wikipedia source needs a scope reason')
      return sourceLinks(source, zh).replace('</li>', ` <small>${escape(source.reason)}</small></li>`)
    }).join('')
    if (namespace === 'atlas' && (relatedSources.length || (authored && sources.length))) {
      const relatedAtlas = manifest.relatedAtlas ??= Object.create(null)
      const entries = relatedAtlas[id] ??= []
      for (const { language, title, revisionId } of [...relatedSources, ...(authored ? sources : [])]) {
        if (!entries.some(source => source.language === language && source.title === title && source.revisionId === revisionId)) {
          entries.push({ language, title, revisionId })
        }
      }
    }
    const related = relatedLinks ? `<p>${zh ? '维基百科相关阅读' : 'Related Wikipedia articles'}</p><ul>${relatedLinks}</ul>` : ''
    const content = new JSDOM(cleanHtml(html, firstSource ? `https://${firstSource.language}.wikipedia.org` : 'https://evo.invalid')).window.document.body
    if (!content.textContent.trim()) throw new Error(`Empty Wikipedia reading page: ${id}/${language}`)
    if (zh && [title, changes, content.textContent, additionalAttribution].some(value => /\?{4,}|\uFFFD/u.test(value ?? ''))) {
      throw new Error(`Corrupted Chinese text in Wikipedia reading page: ${id}/${language}`)
    }
    for (const link of content.querySelectorAll('cite a:not([href])')) {
      const doi = link.textContent.trim()
      if (!/^10\.\d{4,9}\/[^\s<>"\u0000-\u001f]+$/u.test(doi)) continue
      link.href = 'https://doi.org/' + doi.split('/').map(encodeURIComponent).join('/')
      link.rel = 'noreferrer'
    }
    for (const link of content.querySelectorAll('a[href]')) {
      const href = link.getAttribute('href')
      if (!/^https?:\/\//i.test(href)) continue
      const url = new URL(href)
      if (!url.hostname.endsWith('.wikipedia.org') || url.pathname !== '/w/index.php'
        || url.searchParams.get('action') !== 'edit' || url.searchParams.get('redlink') !== '1') continue
      const label = content.ownerDocument.createElement('span')
      for (const name of ['id', 'lang', 'dir']) {
        if (link.hasAttribute(name)) label.setAttribute(name, link.getAttribute(name))
      }
      label.append(...link.childNodes)
      link.replaceWith(label)
    }
    const anchors = new Set()
    for (const element of content.querySelectorAll('[id]')) {
      // Repeated citation templates can carry the same id in the original revision.
      if (anchors.has(element.id)) element.removeAttribute('id')
      else anchors.add(element.id)
    }
    for (const link of content.querySelectorAll('a[href^="#"]')) {
      const fragment = wikipediaFragmentId(link.getAttribute('href'))
      if (fragment && !anchors.has(fragment)) {
        throw new Error(`Missing anchor #${fragment} in ${id}/${language}`)
      }
    }
    const attribution = additionalAttribution ? `<p>${escape(additionalAttribution)}</p>` : ''
    const translatedLanguage = zh ? 'zh-Hans' : 'en'
    const file = join(out, namespace, segment, language, 'index.html')
    files.set(file, `<!doctype html>
<html lang="${translatedLanguage}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; form-action 'none'; base-uri 'none'">
<title>${escape(title)} · Evo</title>
<style>
:root { color-scheme: light dark; font: 100%/1.65 system-ui, sans-serif; }
body { max-width: 72ch; margin: auto; padding: 1.5rem 1rem 3rem; overflow-wrap: anywhere; }
article { margin: 2rem 0; overflow-x: auto; }
header { border-block-end: 1px solid; padding-bottom: 1rem; }
h1 { line-height: 1.2; }
a { text-underline-offset: .18em; }
th, td { padding: .25rem .5rem; text-align: start; }
</style>
</head>
<body>
<header>
<nav><a href="../../../../?lang=${language}">Evo</a></nav>
<h1>${escape(title)}</h1>
${!authored ? `<p>${zh ? '来源：维基百科贡献者' : 'Source: Wikipedia contributors'} · <a href="${licenseUrl}">CC BY-SA 4.0</a></p>` : links ? `<p>${zh ? '维基百科相关阅读' : 'Related Wikipedia articles'}</p>` : ''}
${links ? `<ul>${links}</ul>` : ''}
${related}
${attribution}
<p>${escape(changes)}</p>
</header>
<main><article>${content.innerHTML}</article></main>
</body>
</html>
`)
  }
  if (!files.size) throw new Error('No Wikipedia reading pages supplied')
  // Only advertise the other language when both pages are included in this publication.
  for (const { namespace, id, language } of pages) {
    const other = language === 'en' ? 'zh' : 'en'
    if (!manifest.entries[namespace][id][other]) continue
    const file = join(out, namespace, wikipediaReadingPath(id), language, 'index.html')
    const link = ` · <a href="../${other}/index.html" lang="${other === 'zh' ? 'zh-Hans' : 'en'}">${other === 'zh' ? '中文全文' : 'Read in English'}</a>`
    files.set(file, files.get(file).replace('</nav>', link + '</nav>'))
  }
  for (const [file, html] of files) {
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, html)
  }
  writeFileSync(join(out, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n')
  return manifest
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [input, output] = process.argv.slice(2)
  if (!input || !output) throw new Error('Usage: node scripts/build-wikipedia-reading.mjs <pages.json> <output-directory>')
  buildWikipediaReading(JSON.parse(readFileSync(input, 'utf8')), output)
}
