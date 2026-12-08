import { JSDOM } from 'jsdom'
import { cleanHtml, wikipediaFragmentId } from './fetch-wikipedia-reading.mjs'

const enOrigin = 'https://en.wikipedia.org'
const zhOrigin = 'https://zh.wikipedia.org'

function renderTree(document, branches) {
  if (!Array.isArray(branches) || !branches.length) throw new Error('Invalid translated tree')
  const list = document.createElement('ul')
  for (const { label, children } of branches) {
    if (typeof label !== 'string' || !label.trim()) throw new Error('Missing translated tree label')
    const item = document.createElement('li')
    item.textContent = label
    if (children !== undefined) item.append(renderTree(document, children))
    list.append(item)
  }
  return list
}

function renderTable(document, { caption, columns, rows }) {
  if (typeof caption !== 'string' || !caption.trim() || !Array.isArray(columns) || !columns.length
    || !Array.isArray(rows) || !rows.length) throw new Error('Invalid translated table')
  const table = document.createElement('table')
  table.createCaption().textContent = caption
  const header = table.createTHead().insertRow()
  for (const column of columns) {
    if (typeof column !== 'string' || !column.trim()) throw new Error('Invalid translated table column')
    const cell = document.createElement('th')
    cell.scope = 'col'
    cell.textContent = column
    header.append(cell)
  }
  const body = table.createTBody()
  for (const values of rows) {
    if (!Array.isArray(values) || values.length !== columns.length || values.some(value => typeof value !== 'string')) {
      throw new Error('Invalid translated table row')
    }
    const row = body.insertRow()
    for (const value of values) row.insertCell().textContent = value
  }
  return table
}

// The translation editor cites displayed reference labels from this exact English revision.
export function mergeWikipediaReadingZh({ chineseHtml, englishHtml, englishRevision, sections }) {
  if (!Number.isSafeInteger(englishRevision) || englishRevision < 1 || !sections.length) {
    throw new Error('An English revision and reviewed Chinese sections are required')
  }
  const { document } = new JSDOM(cleanHtml(chineseHtml, zhOrigin)).window
  const english = new JSDOM(cleanHtml(englishHtml, enOrigin)).window.document
  const citations = new Map()
  for (const link of english.querySelectorAll('a[href^="#cite_note"]')) {
    const label = /^\[([a-z0-9]+(?: [a-z0-9]+)*|\d+(?:\.\d+)+)\]$/i.exec(link.textContent.trim())?.[1]
    if (!label) continue
    const target = english.getElementById(wikipediaFragmentId(link.getAttribute('href')))
    if (!target) continue
    if (citations.has(label) && citations.get(label) !== target) throw new Error(`Ambiguous English citation ${label}`)
    citations.set(label, target)
  }
  const citationsUsed = new Map()
  const revisionUrl = `${enOrigin}/w/index.php?oldid=${englishRevision}`
  const sourceUrls = new Set([revisionUrl, ...[...english.querySelectorAll('a[href]')]
    .map(link => link.getAttribute('href'))
    .filter(href => /^https?:\/\//i.test(href))])
  for (const [index, { heading, paragraphs }] of sections.entries()) {
    if (typeof heading !== 'string' || !heading.trim() || !Array.isArray(paragraphs) || !paragraphs.length) {
      throw new Error('Every translated section needs a heading and paragraphs')
    }
    const section = document.createElement('section')
    const title = document.createElement('h2')
    title.id = `evo-english-translation-${index + 1}`
    title.textContent = heading
    section.append(title)
    for (const { text, references = [], sourceLinks = [], table, tree } of paragraphs) {
      if (typeof text !== 'string' || !text.trim() || !Array.isArray(references) || !Array.isArray(sourceLinks)) {
        throw new Error(`Invalid translation paragraph in ${heading}`)
      }
      const paragraph = document.createElement('p')
      let offset = 0
      for (const match of text.matchAll(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g)) {
        if (!sourceUrls.has(match[2]) && !match[2].startsWith(`${enOrigin}/wiki/`)) continue
        paragraph.append(text.slice(offset, match.index))
        const anchor = document.createElement('a')
        anchor.href = match[2]
        anchor.textContent = match[1]
        paragraph.append(anchor)
        offset = match.index + match[0].length
      }
      paragraph.append(text.slice(offset))
      for (const label of new Set(references.map(String))) {
        const source = citations.get(label)
        if (!source) throw new Error(`English citation ${label} is absent from revision ${englishRevision}`)
        citationsUsed.set(label, source)
        const superscript = document.createElement('sup')
        const anchor = document.createElement('a')
        anchor.href = `#evo-en-cite-${encodeURIComponent(label)}`
        anchor.textContent = `[英 ${label}]`
        superscript.append(anchor)
        paragraph.append(superscript)
      }
      section.append(paragraph)
      if (table !== undefined) section.append(renderTable(document, table))
      if (tree !== undefined) section.append(renderTree(document, tree))
      const sourceList = document.createElement('small')
      const linked = new Set([...paragraph.querySelectorAll('a')].map(link => link.getAttribute('href')))
      for (const source of sourceLinks) {
        const { label, url } = source ?? {}
        if (!sourceUrls.has(url) || linked.has(url) || typeof label !== 'string' || !label.trim()) continue
        sourceList.append(sourceList.childNodes.length ? ' · ' : '英文原文链接：')
        const link = document.createElement('a')
        link.href = url
        link.textContent = label
        sourceList.append(link)
        linked.add(url)
      }
      if (sourceList.childNodes.length) section.append(sourceList)
    }
    document.body.append(section)
  }
  if (citationsUsed.size) {
    const heading = document.createElement('h2')
    heading.textContent = '英文补译的参考文献'
    const usesNonNumericLabels = [...citationsUsed.keys()].some(label => !/^\d+$/.test(label))
    const list = document.createElement(usesNonNumericLabels ? 'ul' : 'ol')
    for (const [label, source] of [...citationsUsed].sort(([left], [right]) => left.localeCompare(right, 'en', { numeric: true }))) {
      const entry = document.importNode(source, true)
      entry.id = `evo-en-cite-${label}`
      if (usesNonNumericLabels) entry.prepend(`[英 ${label}] `)
      else entry.value = Number(label)
      for (const tagged of entry.querySelectorAll('[id]')) tagged.removeAttribute('id')
      for (const link of entry.querySelectorAll('a[href^="#"]')) {
        // Drop reference backlinks into the original English prose; retain other source anchors.
        const fragment = link.getAttribute('href')
        if (fragment.startsWith('#cite_ref')) link.remove()
        else link.href = revisionUrl + fragment
      }
      list.append(entry)
    }
    document.body.append(heading, list)
  }
  return document.body.innerHTML
}
