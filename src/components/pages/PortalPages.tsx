import manifest from '../../../data/manifest.json'
import { buildEvidenceIssueUrl } from '../../services/publication'
import type { AppRoute } from '../../utils/routing'
import { useI18n } from '../../i18n'
import { isPagesPreview } from '../../config/pagesPreview'
import './PortalPages.css'

interface PortalPageProps {
  onNavigate: (route: AppRoute, params?: Record<string, string>) => void
}


export function ResearchHubPage({ onNavigate }: PortalPageProps) {
  const { language } = useI18n()
  const zh = language === 'zh'
  const tools: Array<{route: AppRoute; title: string; text: string}> = [
    {route:'compare',title:zh ? '比较生物与时间' : 'Compare organisms and times',text:zh ? '把已有类群材料放在一起，比较形态描述、生活方式或不同年代的记录。' : 'Bring recorded group material together to compare descriptions of form, ways of life or records from different times.'},
    {route:'lab',title:zh ? '筛选化石发现' : 'Filter fossil discoveries',text:zh ? '按鉴定名称、年代、地层或集合找到记录，查看它们实际保留了哪些地点和材料。' : 'Find records by identification, time, formation or collection, then inspect their retained places and material.'},
    {route:'lab',title:zh ? '导出筛选结果' : 'Export your selection',text:zh ? '筛选后下载表格或带来源与查询条件的数据包，保留这次结果的范围。' : 'After filtering, download a table or a bundle with sources and query conditions to retain the scope of the result.'},
  ]
  return <main className="portal-page">
    <header className="portal-hero"><h1>{zh ? '把发现放在一起看' : 'Look at discoveries together'}</h1><p>{zh ? '同一结构在不同生物上有什么差异？换一个时间窗口，记录又怎样变化？先选定对象与范围，再比较或导出。' : 'How does a structure differ between organisms? What changes in the records when the time window changes? Choose the material and scope before comparing or exporting.'}</p></header>
    <div className="portal-card-grid">{tools.map((tool,index) => <button key={index} onClick={() => onNavigate(tool.route)}><h2>{tool.title}</h2><p>{tool.text}</p><i>→</i></button>)}</div>
    <p>{zh ? 'SQL、自带数据与查询笔记保留在筛选窗的高级工具中。' : 'SQL, your own data and query notes are available in the filter window’s advanced tools.'}</p>
  </main>
}

export function AboutPage({ onNavigate }: PortalPageProps) {
  const { language, t } = useI18n()
  const staticBase = `${import.meta.env.BASE_URL}${language === 'zh' ? 'zh/' : ''}`
  return (
    <main className="portal-page">
      <header className="portal-hero portal-hero--about">
        <span className="section-label">{t('About / open evidence atlas')}</span>
        <h1>{t('A small atlas that shows its seams.')}</h1>
        <p>{t('Evo Atlas is a static, bilingual, source-aware learning and research interface. It does not claim to cover all life, and it never treats missing fossil rows as biological absence.')}</p>
        <div className="portal-actions">
          <a className="button button--primary" href="https://github.com/WorldOfOrbcraft/evo" target="_blank" rel="noreferrer">{t('View source on GitHub')} ↗</a>
          <button className="button button--ghost" onClick={() => onNavigate('info', { tab: 'science' })}>{t('Read methods')}</button>
        </div>
      </header>
      <section className="portal-section portal-promise">
        <div className="portal-section__heading"><span>01</span><div><small>{t('Public promise')}</small><h2>{t('What every entry should tell you')}</h2></div></div>
        <div className="portal-card-grid">
          {[['What is known', 'Claims are separated from interface copy and linked to fit sources.'], ['Why we think so', 'References retain roles, locators, versions and evidence relations.'], ['What remains uncertain', 'Sampling limits, conflicts and provisional ranges remain visible.']].map(([title, description], index) => <article key={title}><small>{String(index + 1).padStart(2, '0')}</small><h3>{t(title)}</h3><p>{t(description)}</p></article>)}
        </div>
      </section>
      <section className="portal-section portal-community">
        <div className="portal-section__heading"><span>02</span><div><small>{t('Open collaboration')}</small><h2>{t('Review, reproduce, correct')}</h2></div></div>
        <div className="community-links">
          <a href="https://github.com/WorldOfOrbcraft/evo/blob/main/CONTRIBUTING.md" target="_blank" rel="noreferrer"><strong>{t('Contributing guide')}</strong><span>{t('Code, content and translation paths')}</span></a>
          <a href="https://github.com/WorldOfOrbcraft/evo/blob/main/docs/species-dossier-standard.md" target="_blank" rel="noreferrer"><strong>{t('Content and source standards')}</strong><span>{t('Source identity, scope and limitations')}</span></a>
          <a href="https://github.com/WorldOfOrbcraft/evo/blob/main/ROADMAP.md" target="_blank" rel="noreferrer"><strong>{t('Public roadmap')}</strong><span>{t('Vertical slices before breadth')}</span></a>
          {isPagesPreview
            ? <span className="community-link community-link--locked" aria-disabled="true"><strong>{t('Release history')}</strong><span>{language === 'zh' ? '完整发布历史请使用完整版 Web。' : 'The complete release history is available in the full Web edition.'}</span></span>
            : <a href={`${staticBase}datasets/`}><strong>{t('Release history')}</strong><span>{t('Versioned datasets and machine-readable artifacts')}</span></a>}
          <a href="https://github.com/WorldOfOrbcraft/evo/blob/main/DATA_LICENSES.md" target="_blank" rel="noreferrer"><strong>{t('Data and content licenses')}</strong><span>{t('Source-specific rights and redistribution boundaries')}</span></a>
          <a href={buildEvidenceIssueUrl()} target="_blank" rel="noreferrer"><strong>{t('Report an evidence issue')}</strong><span>{t('Version and page context are prefilled')}</span></a>
        </div>
      </section>
      <section className="portal-section portal-citation">
        <div><span className="section-label">{t('Citation')}</span><h2>Evo Atlas {manifest.appVersion}</h2><p>{t('Cite the repository metadata together with the dataset version shown on the page you used.')}</p></div>
        <code>{manifest.datasetVersion}</code>
      </section>
    </main>
  )
}
