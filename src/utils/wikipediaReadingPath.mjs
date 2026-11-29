// Keep existing simple IDs stable; the reserved prefix makes encoded IDs disjoint.
export function wikipediaReadingPath(id) {
  if (typeof id !== 'string' || !id.length) throw new Error('Invalid Wikipedia reading ID')
  const simple = /^[a-z\d][a-z\d_-]*$/i.test(id)
    && !/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(id)
  const path = simple ? id : `~${Array.from({ length: id.length }, (_, i) => id.charCodeAt(i).toString(16).padStart(4, '0')).join('')}`
  if (path.length > 255) throw new Error('Wikipedia reading ID exceeds portable path length')
  return path
}
