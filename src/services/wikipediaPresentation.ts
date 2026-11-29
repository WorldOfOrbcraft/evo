export function wikipediaArticle(value: string): { url: string; language: string; title: string } | null {
  try {
    const url = new URL(value)
    if (url.protocol !== 'https:' || url.username || url.password || url.port || !/^[a-z0-9-]+\.wikipedia\.org$/.test(url.hostname) || !url.pathname.startsWith('/wiki/')) return null
    const title = decodeURIComponent(url.pathname.slice('/wiki/'.length)).replaceAll('_', ' ')
    if (!title) return null
    return { url: url.href, language: url.hostname.split('.')[0], title }
  } catch { return null }
}

export function wikipediaLanguage(code: string, language: string): string {
  try { return new Intl.DisplayNames([language], { type: 'language' }).of(code) ?? code }
  catch { return code }
}

// These descriptions are recorded matching evidence, not article summaries.
export function wikipediaContext(value: string, language: string): string {
  const parts = value.split(' / ')
  if (parts.length === 2 && /\p{Script=Han}/u.test(parts[0]) && !/\p{Script=Han}/u.test(parts[1])) return parts[language === 'zh' ? 0 : 1]
  return value
}

export function isRelatedWikipediaContext(values: string[]): boolean {
  return values.some(value => /关联|另一节点|其他节点|属级条目|父级条目|related article|another node|different node|genus article|parent article/i.test(value))
}
