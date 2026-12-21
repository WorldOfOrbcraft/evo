import { useEffect, useId, useRef, useState } from 'react'
import { useI18n } from '../../i18n'
import { chooseOrbClimateScenario, launchOrbClimateLab, type OrbClimateBundleLoader } from './orbClimateLab'
import './OrbClimateLabLauncher.css'

type LaunchState = 'idle' | 'loading' | 'error'

interface OrbClimateLabLauncherProps {
  ageMa: number
  load?: OrbClimateBundleLoader
}

export function OrbClimateLabLauncher({ ageMa, load }: OrbClimateLabLauncherProps) {
  const { language } = useI18n()
  const zh = language === 'zh'
  const [state, setState] = useState<LaunchState>('idle')
  const mounted = useRef(true)
  const noteId = useId()
  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])

  const label = zh ? '打开气候实验（示意）' : 'Open climate lab (illustrative)'
  const note = zh
    ? '示意性气候模型，独立于本图鉴的证据，不代表这一时期的真实气候。'
    : 'An illustrative climate model, independent of this atlas’s evidence; it makes no claim about the real climate of this time.'
  const status = state === 'loading'
    ? (zh ? '正在载入气候实验…' : 'Loading climate lab…')
    : state === 'error'
      ? (zh ? '气候实验暂时无法载入。' : 'The climate lab could not be loaded.')
      : ''

  const launch = () => {
    if (state === 'loading') return
    setState('loading')
    launchOrbClimateLab(chooseOrbClimateScenario(ageMa), load).then(
      () => { if (mounted.current) setState('idle') },
      () => { if (mounted.current) setState('error') },
    )
  }

  return (
    <span className="orb-climate-launch">
      <button
        type="button"
        className="orb-climate-launch__button"
        onClick={launch}
        aria-label={label}
        aria-describedby={noteId}
        aria-busy={state === 'loading'}
        title={note}
      >
        <svg aria-hidden="true" focusable="false" viewBox="0 0 16 16" width="11" height="11"><circle cx="8" cy="8" r="5.5" fill="none" stroke="currentColor" strokeWidth="1.4" /><path d="M2.6 9.4c2.2-1.6 4.2.9 6.6-.4 1.6-.8 2.7-.3 4.2.5" fill="none" stroke="currentColor" strokeWidth="1.2" /></svg>
        <span className="orb-climate-launch__long">{zh ? '气候实验' : 'Climate lab'}</span>
        <span className="orb-climate-launch__short">{zh ? '气候' : 'Climate'}</span>
        <em>{zh ? '示意' : 'illustrative'}</em>
      </button>
      <span id={noteId} className="orb-climate-launch__sr">{note}</span>
      <span role="status" aria-live="polite" className={`orb-climate-launch__status${state === 'error' ? ' is-error' : ''}`}>{status}</span>
    </span>
  )
}
