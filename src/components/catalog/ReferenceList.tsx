import { useI18n } from '../../i18n'
import type { ReferenceRecord } from '../../types'

export function ReferenceList({ records }: { records: ReferenceRecord[] }) {
  const { t } = useI18n()
  return (
    <div className="reference-list">
      {records.map((reference, index) => (
        <a key={reference.id} href={reference.url} target="_blank" rel="noreferrer">
          <span>{String(index + 1).padStart(2, '0')}</span>
          <div>
            <strong>{reference.title}</strong>
            <small>{Array.isArray(reference.authors) ? reference.authors.join('; ') : reference.authors} · {reference.publishedYear ?? t('n.d.')}{reference.version ? ` · v${reference.version}` : ''}{reference.accessedAt ? ` · ${t('accessed {date}', { date: reference.accessedAt })}` : ''}{reference.doi ? ` · DOI ${reference.doi}` : ''}</small>
          </div>
          {reference.url && <i>↗</i>}
        </a>
      ))}
    </div>
  )
}
