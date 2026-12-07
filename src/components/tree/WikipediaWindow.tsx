import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { deadlineSignal, raceAbort } from '@dajiaohuang/orbcraft/data/concurrency'
import { useI18n } from '../../i18n'
import './WikipediaWindow.css'
import { loadCatalogueWikipedia, loadWikipediaMapping } from '../../services/wikipedia'
import { isRelatedWikipediaContext, wikipediaArticle, wikipediaContext, wikipediaLanguage } from '../../services/wikipediaPresentation'
import { NodeReadingSections } from '../reading/NodeReadingSections'
import { loadAtlasSupplement, type AtlasSupplement } from '../../services/atlasSupplement'
import { loadWikipediaReadingManifest } from '../../services/wikipediaReading'
import { wikipediaReadingPath } from '../../utils/wikipediaReadingPath.mjs'

interface ArticleLink {
  item: string
  article: NonNullable<ReturnType<typeof wikipediaArticle>>
  context: string[]
}

interface RelatedReading {
  language: 'en' | 'zh'
  title: string
  revisionId: number
}

function CandidateLink({ link, language }: { link: ArticleLink; language: string }) {
  const zh = language === 'zh'
  const related = isRelatedWikipediaContext(link.context)
  return <li className="wikipedia-link-card">
    <div className="wikipedia-link-card__labels"><span>{wikipediaLanguage(link.article.language, language)}</span><span>{related ? (zh ? '关联条目 · 身份未确认' : 'Related article · identity unverified') : (zh ? '候选链接 · 身份未确认' : 'Candidate link · identity unverified')}</span></div>
    <h3>{link.article.title}</h3>
    {link.context.length > 0 && <p className="wikipedia-link-card__context">{link.context.map(value => wikipediaContext(value, language)).join(' · ')}</p>}
    <a href={link.article.url} target="_blank" rel="noopener noreferrer">{zh ? '打开候选条目 ↗' : 'Open candidate ↗'}</a>
    {link.item && <details><summary>{zh ? '来源标识' : 'Source identifier'}</summary><code>{link.item}</code></details>}
  </li>
}

export function WikipediaWindow({ name, catalogueId, atlasId, onClose }: { name: string; catalogueId?: string; atlasId?: string; onClose: () => void }) {
  const { language } = useI18n()
  const [attempt, setAttempt] = useState(0)
  return <WikipediaLinkWindow key={JSON.stringify([name, catalogueId, atlasId, language, attempt])} name={name} catalogueId={catalogueId} atlasId={atlasId} onClose={onClose} onRetry={() => setAttempt(value => value + 1)} />
}

function WikipediaLinkWindow({ name, catalogueId, atlasId, onClose, onRetry }: { name: string; catalogueId?: string; atlasId?: string; onClose: () => void; onRetry: () => void }) {
  const { language } = useI18n()
  const zh = language === 'zh'
  const dialog = useRef<HTMLDialogElement>(null)
  const [status, setStatus] = useState<'loading' | 'ready' | 'candidates' | 'ambiguous' | 'unresolved' | 'not-assessed' | 'not-applicable' | 'error'>('loading')
  const [article, setArticle] = useState<ReturnType<typeof wikipediaArticle>>(null)
  const [options, setOptions] = useState<ArticleLink[]>([])
  const [genusArticle, setGenusArticle] = useState(false)
  const [errorKind, setErrorKind] = useState<'network' | 'timeout'>('network')
  const [supplement, setSupplement] = useState<AtlasSupplement | null>(null)
  const [readingLanguages, setReadingLanguages] = useState<('en' | 'zh')[]>([])
  const [relatedReading, setRelatedReading] = useState<RelatedReading[] | null>(atlasId && !catalogueId ? null : [])
  useEffect(() => {
    const kind = catalogueId ? 'catalogue' : 'atlas'
    const id = catalogueId || atlasId
    if (!id) return
    let active = true
    void loadWikipediaReadingManifest()
      .then(manifest => {
        if (!active || manifest?.formatVersion !== 1) return
        const entries = manifest.entries?.[kind]
        const entry = entries && Object.hasOwn(entries, id) ? entries[id] : null
        setReadingLanguages((['en', 'zh'] as const).filter(code => entry?.[code] === true))
        const related = manifest.relatedAtlas
        if (kind === 'atlas' && related && Object.hasOwn(related, id) && Array.isArray(related[id])) {
          setRelatedReading(related[id].filter((item: RelatedReading | null) =>
            item && (item.language === 'en' || item.language === 'zh') && typeof item.title === 'string'
            && item.title.trim() && Number.isSafeInteger(item.revisionId) && item.revisionId > 0))
        }
      }).catch(() => {}).finally(() => {
        if (active) setRelatedReading(previous => previous ?? [])
      })
    return () => { active = false }
  }, [atlasId, catalogueId])
  useEffect(() => {
    if (!zh || !atlasId) return
    let active = true
    void loadAtlasSupplement(atlasId).then(value => {
      if (active) setSupplement(value)
    }).catch(() => {})
    return () => { active = false }
  }, [atlasId, zh])
  useEffect(() => {
    const opener = document.activeElement
    const element = dialog.current
    element?.showModal()
    return () => {
      element?.close()
      if (opener instanceof HTMLElement || opener instanceof SVGElement) opener.focus()
    }
  }, [])
  useEffect(() => {
    let active = true
    // Closing the window stops waiting; a shard download still in flight is kept for the next one.
    // After 15 s the wait ends with a TimeoutError, shown as a timeout.
    const controller = new AbortController()
    const deadline = deadlineSignal(15000, { controller })
    const request = catalogueId ? loadCatalogueWikipedia(catalogueId, deadline.signal).then(entry => {
      if (!active) return
      if ((entry?.status === 'matched' || entry?.status === 'abstract-pending') && entry.url) {
        const link = wikipediaArticle(entry.url)
        if (!link) throw new Error('Invalid Wikipedia article link')
        setArticle(link)
        setStatus('ready')
      } else if (entry?.status === 'candidate' && entry.options?.length) {
        const links = entry.options.flatMap(option => {
          const article = wikipediaArticle(option.url)
          return article ? [{ item: option.item, article, context: option.parentNames ?? [] }] : []
        })
        if (!links.length) throw new Error('No valid Wikipedia candidate links')
        const priority = (code: string) => code === language ? 0 : code === 'en' ? 1 : 2
        setOptions(links.sort((a, b) => priority(a.article.language) - priority(b.article.language)))
        setStatus('candidates')
      } else if (entry?.status === 'ambiguous' || entry?.status === 'unresolved') {
        setStatus(entry.status)
      } else setStatus('not-assessed')
    }) : raceAbort(loadWikipediaMapping(), deadline.signal).then(mapping => {
      if (!active) return
      const entry = mapping.entries[name]
      if (entry?.status === 'matched' && entry.url) {
        const link = wikipediaArticle(zh && entry.zhTitle ? `https://zh.wikipedia.org/wiki/${encodeURIComponent(entry.zhTitle.replaceAll(' ', '_'))}` : entry.url)
        if (!link) throw new Error('Invalid Wikipedia article link')
        setArticle(link)
        setGenusArticle(entry.scope === 'species-mentioned-in-genus-lead')
        setStatus('ready')
      } else if (entry?.status === 'ambiguous' || entry?.status === 'not-applicable') {
        setStatus(entry.status)
      } else setStatus(entry?.status === 'missing' ? 'unresolved' : 'not-assessed')
    })
    void request.catch(error => {
      if (!active) return
      setErrorKind(error instanceof Error && error.name === 'TimeoutError' ? 'timeout' : 'network')
      setStatus('error')
    }).finally(() => { active = false; deadline.clear() })
    return () => { active = false; deadline.clear(); controller.abort() }
  }, [name, zh, language, catalogueId])
  const mappedArticle = relatedReading?.length === 0 ? article : null
  const displayedStatus = relatedReading?.length ? null : status
  return createPortal(<dialog className="wikipedia-window" ref={dialog} aria-labelledby="wikipedia-heading" aria-describedby="wikipedia-link-status" onCancel={onClose}>
    <header><div><small>{supplement ? '阅读资料' : 'Wikipedia'}</small><h2 id="wikipedia-heading">{name}</h2></div><button type="button" onClick={onClose} aria-label={supplement ? '关闭阅读资料' : zh ? '关闭维基百科浮窗' : 'Close Wikipedia window'}>×</button></header>
    <div className="wikipedia-window__body" aria-live="polite" id="wikipedia-link-status">
      {catalogueId && <p>{zh ? '目录节点' : 'Catalogue node'} <code>COL:{catalogueId}</code></p>}
      {supplement && <section aria-label="Evo 补充阅读" lang="zh-CN">
        <h3>Evo 补充阅读</h3>
        <NodeReadingSections sections={supplement.sections} sources={supplement.sources} language="zh" />
      </section>}
      {readingLanguages.length > 0 && <section className="wikipedia-reading-links" aria-label={zh ? '站内完整阅读' : 'Read on this site'}>
        <h3>{zh ? '站内完整阅读' : 'Read on this site'}</h3>
        {readingLanguages.map(code => <a key={code} href={`${import.meta.env.BASE_URL}wikipedia-reading/${catalogueId ? 'catalogue' : 'atlas'}/${wikipediaReadingPath((catalogueId || atlasId)!)}/${code}/index.html`} lang={code}>{code === 'zh' ? '中文全文' : 'Read in English'}</a>)}
      </section>}
      {!!relatedReading?.length && <section className="wikipedia-reading-links" aria-label={zh ? '相关维基资料' : 'Related Wikipedia sources'}>
        <h3>{zh ? '相关维基资料' : 'Related Wikipedia sources'}</h3>
        <p>{zh ? '以下固定版本讨论的是相关类群，或采用与本节点不同的分类范围。' : 'These pinned revisions cover related taxa or use a different taxonomic scope.'}</p>
        <ul>{relatedReading.map(({ language: code, title, revisionId }) => <li key={`${code}:${revisionId}`}>
          <a href={`https://${code}.wikipedia.org/w/index.php?title=${encodeURIComponent(title.replaceAll(' ', '_'))}&oldid=${revisionId}`} target="_blank" rel="noopener noreferrer" lang={code}>{title}</a>
          {' · '}{wikipediaLanguage(code, language)}
        </li>)}</ul>
      </section>}
      {genusArticle && mappedArticle && <p>{zh ? '该物种在属级条目中有记录，链接指向对应的属。' : 'This species is mentioned in the linked genus article.'}</p>}
      {displayedStatus === 'loading' && <p role="status">{zh ? '正在读取链接…' : 'Loading link…'}</p>}
      {displayedStatus === 'ready' && mappedArticle && <><p>{zh ? '已找到 Wikipedia 条目，点击下方链接查看。' : 'A Wikipedia article is available through the link below.'}</p><div className="wikipedia-link-card"><div className="wikipedia-link-card__labels"><span>{wikipediaLanguage(mappedArticle.language, language)}</span><span>{genusArticle ? (zh ? '属级关联条目' : 'Related genus article') : (zh ? '已确认链接' : 'Confirmed link')}</span></div><h3>{mappedArticle.title}</h3></div></>}
      {displayedStatus === 'candidates' && <><p>{zh ? '发现候选或关联条目，分类身份尚未确认。请核对条目说明。' : 'Candidate or related articles were found; taxonomic identity is unverified. Check each description.'}</p><ul className="wikipedia-link-list">{options.map(link => <CandidateLink key={`${link.item}:${link.article.url}`} link={link} language={language} />)}</ul></>}
      {displayedStatus === 'ambiguous' && <p>{zh ? '有多个可能的分类匹配，尚无法确定对应的 Wikipedia 条目。' : 'Several taxonomic matches are possible. The corresponding Wikipedia article is uncertain.'}</p>}
      {displayedStatus === 'unresolved' && <p>{zh ? '本次核对未找到可确认的 Wikipedia 链接。' : 'This lookup did not find a confirmed Wikipedia link.'}</p>}
      {displayedStatus === 'not-applicable' && <p>{zh ? '这是项目内的研究材料或导航分组，不是独立物种条目。' : 'This is a project research item or navigation group, not a taxon article.'}</p>}
      {displayedStatus === 'not-assessed' && <p>{zh ? '该节点的 Wikipedia 链接尚未确认。' : 'The Wikipedia link for this node has not been confirmed.'}</p>}
      {displayedStatus === 'error' && <div className="wikipedia-window__error"><p role="alert">{errorKind === 'timeout' ? (zh ? '读取链接超时，请重试或在 Wikipedia 搜索。' : 'Loading the link timed out. Retry or search Wikipedia.') : (zh ? '暂时无法读取链接，请检查网络后重试，或在 Wikipedia 搜索。' : 'The link could not be loaded. Check your connection and retry, or search Wikipedia.')}</p><button type="button" onClick={onRetry}>{zh ? '重试读取链接' : 'Retry loading links'}</button></div>}
    </div>
    <footer><a href={mappedArticle?.url ?? `https://${zh ? 'zh' : 'en'}.wikipedia.org/w/index.php?search=${encodeURIComponent(name)}`} target="_blank" rel="noopener noreferrer">{zh ? (mappedArticle ? '打开完整 Wikipedia 条目 ↗' : '在 Wikipedia 搜索 ↗') : (mappedArticle ? 'Open full Wikipedia article ↗' : 'Search Wikipedia ↗')}</a></footer>
  </dialog>, document.body)
}
