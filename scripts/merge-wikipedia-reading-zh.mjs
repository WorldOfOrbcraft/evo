import { JSDOM } from 'jsdom'
import { cleanHtml } from './fetch-wikipedia-reading.mjs'

const enOrigin = 'https://en.wikipedia.org'
const zhOrigin = 'https://zh.wikipedia.org'

// The translation editor cites the displayed numbers of this exact English revision.
export function mergeWikipediaReadingZh({ chineseHtml, englishHtml, englishRevision, sections }) {
  if (!Number.isSafeInteger(englishRevision) || englishRevision < 1 || !sections.length) {
    throw new Error('An English revision and reviewed Chinese sections are required')
  }
  const { document } = new JSDOM(cleanHtml(chineseHtml, zhOrigin)).window
  const english = new JSDOM(cleanHtml(englishHtml, enOrigin)).window.document
  const citations = new Map()
  for (const link of english.querySelectorAll('a[href^="#cite_note"]')) {
    const number = /^\[(\d+)\]$/.exec(link.textContent.trim())?.[1]
    if (!number) continue
    const target = english.getElementById(decodeURIComponent(link.getAttribute('href').slice(1)))
    if (!target) continue
    if (citations.has(number) && citations.get(number) !== target) throw new Error(`Ambiguous English citation ${number}`)
    citations.set(number, target)
  }
  const citationsUsed = new Map()
  const revisionUrl = `${enOrigin}/w/index.php?oldid=${englishRevision}`
  for (const [index, { heading, paragraphs }] of sections.entries()) {
    if (typeof heading !== 'string' || !heading.trim() || !Array.isArray(paragraphs) || !paragraphs.length) {
      throw new Error('Every translated section needs a heading and paragraphs')
    }
    const section = document.createElement('section')
    const title = document.createElement('h2')
    title.id = `evo-english-translation-${index + 1}`
    title.textContent = heading
    section.append(title)
    for (const { text, references = [] } of paragraphs) {
      if (typeof text !== 'string' || !text.trim() || !Array.isArray(references)) {
        throw new Error(`Invalid translation paragraph in ${heading}`)
      }
      const paragraph = document.createElement('p')
      let offset = 0
      for (const match of text.matchAll(/\[([^\]\n]+)\]\((https:\/\/en\.wikipedia\.org\/wiki\/[^\s)]+)\)/g)) {
        paragraph.append(text.slice(offset, match.index))
        const anchor = document.createElement('a')
        anchor.href = match[2]
        anchor.textContent = match[1]
        paragraph.append(anchor)
        offset = match.index + match[0].length
      }
      paragraph.append(text.slice(offset))
      for (const number of new Set(references.map(String))) {
        const source = citations.get(number)
        if (!source) throw new Error(`English citation ${number} is absent from revision ${englishRevision}`)
        citationsUsed.set(number, source)
        const superscript = document.createElement('sup')
        const anchor = document.createElement('a')
        anchor.href = `#evo-en-cite-${number}`
        anchor.textContent = `[英 ${number}]`
        superscript.append(anchor)
        paragraph.append(superscript)
      }
      section.append(paragraph)
    }
    document.body.append(section)
  }
  if (citationsUsed.size) {
    const heading = document.createElement('h2')
    heading.textContent = '英文补译的参考文献'
    const list = document.createElement('ol')
    for (const [number, source] of [...citationsUsed].sort(([left], [right]) => Number(left) - Number(right))) {
      const entry = document.importNode(source, true)
      entry.id = `evo-en-cite-${number}`
      entry.value = Number(number)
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
