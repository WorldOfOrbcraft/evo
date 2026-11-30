import { useEffect, useState } from 'react'
import { wikipediaReadingPath } from '../../utils/wikipediaReadingPath.mjs'

// These identities were individually checked against the pinned PBDB snapshot.
const bindings: Record<string, string> = {
  'txn:38483': 'txn:38483',
  'txn:156748': 'txn:156748',
  'txn:294081': 'txn:294081',
  'txn:254448': 'txn:254448',
  'txn:186110': 'txn:186110',
  'txn:49711': 'palaeotherium',
  'txn:92597': 'eosimias',
  'txn:42935': 'pakicetus',
  'txn:40704': 'purgatorius',
  'txn:40764': 'notharctus',
  'txn:147599': 'darwinius',
  'txn:43197': 'coelodonta',
  'txn:371114': 'txn:371114',
  'txn:140492': 'txn:140492',
  'txn:38498': 'txn:38498',
  'txn:174001': 'txn:174001',
}

export function PbdbWikipediaLinks({ id, zh }: { id: string; zh: boolean }) {
  const atlasId = Object.hasOwn(bindings, id) ? bindings[id] : undefined
  const [result, setResult] = useState<{ id: string; languages: ('en' | 'zh')[] } | null>(null)
  useEffect(() => {
    if (!atlasId) return
    let active = true
    void fetch(`${import.meta.env.BASE_URL}wikipedia-reading/manifest.json`)
      .then(response => response.ok ? response.json() : null)
      .then(manifest => {
        if (!active || manifest?.formatVersion !== 1) return
        const entries = manifest.entries?.atlas
        const entry = entries && Object.hasOwn(entries, atlasId) ? entries[atlasId] : null
        setResult({ id: atlasId, languages: (['en', 'zh'] as const).filter(code => entry?.[code] === true) })
      }).catch(() => {})
    return () => { active = false }
  }, [atlasId])
  if (!atlasId || result?.id !== atlasId || !result.languages.length) return null
  const path = wikipediaReadingPath(atlasId)
  return <section aria-label={zh ? '站内完整阅读' : 'Read on this site'}>
    <h2>{zh ? '站内完整阅读' : 'Read on this site'}</h2>
    {result.languages.map(code => {
      const pageLanguage = code === 'zh' ? 'zh-Hans' : 'en'
      return <p key={code}><a
        href={`${import.meta.env.BASE_URL}wikipedia-reading/atlas/${path}/${code}/index.html`}
        lang={pageLanguage}
        hrefLang={pageLanguage}
      >{code === 'zh' ? '中文全文' : 'Read in English'}</a></p>
    })}
  </section>
}
