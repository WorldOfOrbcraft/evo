import { useEffect, useState } from 'react'
import './DeploymentDownloads.css'

interface PackEntry { id: string; version: string; url: string; sha256: string }
interface Deployment {
  sourceCommit?: string
  contentPacks?: PackEntry[]
  dataRelease?: { url: string; sha256: string; bytes: number; datasetVersion: string }
  applicationDataSnapshot?: { url: string; documents: Record<string, { sha256: string; bytes: number }> }
}

let pending: Promise<Deployment> | null = null
/** The deployment manifest written by the build: content packs, data release and snapshot, each with SHA-256. */
export function loadDeployment(signal?: AbortSignal): Promise<Deployment> {
  pending ??= fetch('/evo/deployment.json', { signal })
    .then(response => response.ok ? response.json() as Promise<Deployment> : Promise.reject(new Error(`deployment.json ${response.status}`)))
    .catch(error => { pending = null; throw error })
  return pending
}

const mib = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(1)} MiB`

/** Download table for the content packs, the data release and the application-data snapshot. */
export function DeploymentDownloads({ language, compact = false }: { language: 'en' | 'zh'; compact?: boolean }) {
  const zh = language === 'zh'
  const [deployment, setDeployment] = useState<Deployment | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let active = true
    loadDeployment().then(value => { if (active) setDeployment(value) }, () => { if (active) setFailed(true) })
    return () => { active = false }
  }, [])
  if (failed) return <p role="alert">{zh ? '部署清单暂时无法读取。' : 'The deployment manifest could not be read.'}</p>
  if (!deployment) return <p role="status">{zh ? '正在读取部署清单…' : 'Reading the deployment manifest…'}</p>
  const snapshot = deployment.applicationDataSnapshot
  const snapshotBytes = snapshot ? Object.values(snapshot.documents).reduce((sum, item) => sum + item.bytes, 0) : 0
  return <div className="deployment-downloads">
    <table className="ledger-data-table">
      <caption>{zh ? '下载文件及其 SHA-256，可用 sha256sum 或 certutil -hashfile 核对' : 'Downloads with their SHA-256; check a file with sha256sum or certutil -hashfile'}</caption>
      <thead><tr><th scope="col">{zh ? '文件' : 'File'}</th><th scope="col">{zh ? '版本' : 'Version'}</th><th scope="col">SHA-256</th></tr></thead>
      <tbody>
        {(deployment.contentPacks ?? []).map(pack => <tr key={pack.id}>
          <td><a href={pack.url} download>{pack.id}.json</a>{!compact && <> · {zh ? '内容包（CC BY 4.0）' : 'content pack (CC BY 4.0)'}</>}</td>
          <td>{pack.version}</td>
          <td><code>{pack.sha256}</code></td>
        </tr>)}
        {!compact && deployment.dataRelease && <tr>
          <td><a href={deployment.dataRelease.url}>data.tar.gz</a> · {zh ? `完整数据发布，${mib(deployment.dataRelease.bytes)}` : `full data release, ${mib(deployment.dataRelease.bytes)}`}</td>
          <td>{deployment.dataRelease.datasetVersion}</td>
          <td><code>{deployment.dataRelease.sha256}</code></td>
        </tr>}
      </tbody>
    </table>
    <p>
      <a href="/evo/deployment.json">deployment.json</a>
      {snapshot && <>{' · '}<a href={snapshot.url}>{zh
        ? `应用数据快照索引（${Object.keys(snapshot.documents).length} 份文档，${mib(snapshotBytes)}，逐份附 SHA-256）`
        : `Application-data snapshot index (${Object.keys(snapshot.documents).length} documents, ${mib(snapshotBytes)}, SHA-256 for each)`}</a></>}
      {deployment.sourceCommit && <>{' · '}{zh ? '构建提交' : 'Build commit'} <code>{deployment.sourceCommit.slice(0, 12)}</code></>}
    </p>
  </div>
}
