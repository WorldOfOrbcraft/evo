import { searchContent } from '@dajiaohuang/orbcraft/content'
import { buildSearchIndex } from '@dajiaohuang/orbcraft/content/search-index'
import type { SearchDocument, SearchIndex } from '@dajiaohuang/orbcraft/content'
import type { TreeNode } from '../../types/tree'

// Name search over the nodes of one tree: scientific name, English and Chinese
// common names, rank. The index is built once per tree (the Orbcraft full-text
// index, built from /content/search-index), and a query returns nodes with the
// path that locates them. Nothing here reads or changes the tree itself.

export interface TreeSearchHit {
  node: TreeNode
  /** Ids from the root of the searched tree to the node (inclusive). */
  path: readonly string[]
  /** Names along the same path. */
  lineage: readonly string[]
  score: number
}

export interface TreeSearch {
  size: number
  query(text: string, limit?: number): TreeSearchHit[]
}

export function treeSearchDocuments(root: TreeNode): { documents: SearchDocument[]; nodes: Map<string, { node: TreeNode; path: string[]; lineage: string[] }> } {
  const documents: SearchDocument[] = []
  const nodes = new Map<string, { node: TreeNode; path: string[]; lineage: string[] }>()
  const visit = (node: TreeNode, path: string[], lineage: string[]) => {
    const here = [...path, node.id], names = [...lineage, node.name]
    if (!nodes.has(node.id)) {
      nodes.set(node.id, { node, path: here, lineage: names })
      documents.push({
        ref: node.id,
        kind: node.rank,
        fields: { name: node.name, alias: [node.commonName, node.commonNameZh].filter((value): value is string => Boolean(value)), rank: node.rank },
      })
    }
    for (const child of node.children ?? []) visit(child, here, names)
  }
  visit(root, [], [])
  return { documents, nodes }
}

export function createTreeSearch(root: TreeNode, index?: SearchIndex): TreeSearch {
  const { documents, nodes } = treeSearchDocuments(root)
  const built = index ?? buildSearchIndex(documents, { weights: { name: 8, alias: 6, rank: 1 }, labelFields: ['name', 'alias'] })
  return {
    size: documents.length,
    query(text, limit = 12) {
      if (!text.trim()) return []
      const hits: TreeSearchHit[] = []
      for (const hit of searchContent(built, text, { limit, within: true })) {
        const entry = nodes.get(hit.ref)
        if (entry) hits.push({ node: entry.node, path: entry.path, lineage: entry.lineage, score: hit.score })
      }
      return hits
    },
  }
}
