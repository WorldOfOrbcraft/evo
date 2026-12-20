import { useEffect, useMemo, useRef, useState } from 'react'
import type { TreeNode } from '../../types/tree'
import { createTreeSearch } from './treeSearch'

// Name search for the tree on screen: type a scientific, English or Chinese name, pick a hit, and the tree opens the
// path to it and centres it. The index is built the first time the box is focused, not when the tree opens.

interface Props {
  root: TreeNode
  language: 'zh' | 'en'
  label: (node: TreeNode) => string
  onPick: (nodeId: string) => void
}

export function TreeSearchBox({ root, language, label, onPick }: Props) {
  const [armed, setArmed] = useState(false)
  const [text, setText] = useState('')
  const [active, setActive] = useState(0)
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const search = useMemo(() => armed ? createTreeSearch(root) : null, [armed, root])
  const hits = useMemo(() => search?.query(text, 10) ?? [], [search, text])
  useEffect(() => {
    if (!open) return
    const close = (event: PointerEvent) => { if (!box.current?.contains(event.target as Node)) setOpen(false) }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [open])
  const pick = (index: number) => {
    const hit = hits[index]
    if (!hit) return
    onPick(hit.node.id)
    setOpen(false)
  }
  const zh = language === 'zh'
  return (
    <div className="tree-search" ref={box}>
      <label>
        <span>{zh ? '找类群' : 'Find clade'}</span>
        <input
          type="search"
          role="combobox"
          aria-expanded={open && hits.length > 0}
          aria-controls="tree-search-hits"
          aria-activedescendant={open && hits[active] ? `tree-search-hit-${active}` : undefined}
          aria-autocomplete="list"
          placeholder={zh ? '学名、俗名或中文名' : 'Scientific, common or Chinese name'}
          value={text}
          onFocus={() => { setArmed(true); setOpen(true) }}
          onChange={(event) => { setText(event.target.value); setActive(0); setOpen(true) }}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown') { event.preventDefault(); setOpen(true); setActive((index) => Math.min(hits.length - 1, index + 1)) }
            else if (event.key === 'ArrowUp') { event.preventDefault(); setActive((index) => Math.max(0, index - 1)) }
            else if (event.key === 'Enter') { event.preventDefault(); pick(active) }
            else if (event.key === 'Escape') setOpen(false)
          }}
        />
      </label>
      {open && text.trim() && (
        hits.length > 0
          ? <ul id="tree-search-hits" role="listbox" aria-label={zh ? '匹配的类群' : 'Matching clades'}>
            {hits.map((hit, index) => (
              <li key={hit.node.id} id={`tree-search-hit-${index}`} role="option" aria-selected={index === active}>
                <button type="button" tabIndex={-1} onPointerEnter={() => setActive(index)} onClick={() => pick(index)}>
                  <b>{label(hit.node)}{hit.node.extinct ? ' †' : ''}</b>
                  {label(hit.node) !== hit.node.name && <i>{hit.node.name}</i>}
                  <small>{hit.lineage.slice(-4, -1).join(' › ')}</small>
                </button>
              </li>
            ))}
          </ul>
          : <p role="status">{zh ? '这棵树里没有匹配的类群。' : 'No clade in this tree matches.'}</p>
      )}
    </div>
  )
}
