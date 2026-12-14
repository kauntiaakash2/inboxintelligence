import type { ReadableLink } from '../../domain/messageContent'
import { ReaderError } from './readerErrors'
export const MAX_READER_LINKS = 200
export function inspectableDestination(href: string): string | null {
  if (
    href.length > 8192 ||
    [...href].some((character) => {
      const code = character.codePointAt(0) ?? 0
      return code <= 32 || code === 127
    })
  )
    return null
  try {
    const url = new URL(href)
    return (url.protocol === 'https:' || url.protocol === 'http:') &&
      !url.username &&
      !url.password &&
      url.href.length <= 8192
      ? url.href
      : null
  } catch {
    return null
  }
}
export function mergeReaderLinks(
  links: readonly ReadableLink[],
): ReadableLink[] {
  const seen = new Set<string>()
  const result: ReadableLink[] = []
  for (const link of links) {
    const key = JSON.stringify([link.label, link.destination])
    if (seen.has(key)) continue
    seen.add(key)
    result.push(link)
    if (result.length > MAX_READER_LINKS) throw new ReaderError('oversized')
  }
  return result
}
