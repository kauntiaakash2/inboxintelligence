/** Evidence only: never edits source text, logs it, or infers a sender/category. */
export function plainTextEvidence(text: string) {
  let fenced = false
  const prose = text
    .split(/\r?\n/)
    .filter((line) => {
      if (/^\s*(?:```|~~~)/.test(line)) {
        fenced = !fenced
        return false
      }
      return !fenced
    })
    .join('\n')
  const runs =
    prose.match(
      /(?:\u034f|[\u00a0\u200b-\u200d\u2060\ufeff\u00ad \t]){64,}/gu,
    ) ?? []
  const invisiblePaddingRuns = runs.filter(
    (run) =>
      (run.match(/[\u034f\u200b-\u200d\u2060\ufeff\u00ad]/g)?.length ?? 0) >=
      64,
  ).length
  const invisiblePaddingCharacters = runs.reduce(
    (total, run) =>
      total +
      (run.match(/[\u034f\u200b-\u200d\u2060\ufeff\u00ad]/gu)?.length ?? 0),
    0,
  )
  const rules =
    prose.match(/[.#][a-zA-Z_][\w.-]*[^{}\n]{0,120}\{[^{}]{1,1200}\}/g) ?? []
  const cssRuleCount = rules.filter(
    (rule) =>
      rule
        .slice(rule.indexOf('{') + 1, -1)
        .split(';')
        .filter((declaration) =>
          /^\s*(?:color|background(?:-color)?|font-(?:size|family)|display|line-height|padding(?:-[a-z]+)?|margin(?:-[a-z]+)?|mso-[a-z-]+)\s*:/.test(
            declaration,
          ),
        ).length >= 2,
  ).length
  let tracking = 0
  for (const match of prose.matchAll(/https?:\/\/[^\s<>"']+/gi)) {
    if (match[0].length < 160) continue
    try {
      const url = new URL(match[0])
      if (
        [...url.searchParams.keys()].some((key) =>
          /^(?:utm_[a-z_]+|tracking_id|click_id|token|redirect)$/i.test(key),
        )
      )
        tracking++
    } catch {
      /* Invalid URLs are not positive evidence. */
    }
    if (tracking >= 2) break
  }
  return {
    padding: invisiblePaddingRuns > 0,
    stylesheet: cssRuleCount >= 2,
    tracking: tracking >= 2,
    contaminated:
      invisiblePaddingRuns > 0 && cssRuleCount >= 2 && tracking >= 2,
    cssRuleCount,
    invisiblePaddingRuns,
    invisiblePaddingCharacters,
    longTrackingUrlCount: tracking,
  }
}
const presentationPrefix =
  /^(?:[ \t]*[.#][a-zA-Z_][\w.-]*[^{}\n]{0,120}\{[^{}\n]{1,1200}\}[ \t]*\r?\n){2,}/
const paddingRun =
  /(?:\u034f|[\u00a0\u200b-\u200d\u2060\ufeff\u00ad \t]){64,}/gu
const longUrl = /https?:\/\/[^\s<>"']+/gi

/** Deliberately narrow: multiple stylesheet lines at the start plus large format-only padding. */
export function strongPresentationResidue(text: string) {
  const evidence = plainTextEvidence(text)
  return (
    evidence.cssRuleCount >= 2 &&
    evidence.invisiblePaddingCharacters >= 128 &&
    presentationPrefix.test(text)
  )
}

export function cleanPresentationPlain(text: string) {
  if (!strongPresentationResidue(text)) return text
  let readable = text.replace(presentationPrefix, '')
  readable = readable.replace(paddingRun, (run) =>
    (run.match(/[\u034f\u200b-\u200d\u2060\ufeff\u00ad]/gu)?.length ?? 0) >= 128
      ? '\n\n'
      : run,
  )
  const urls = [...readable.matchAll(longUrl)].filter(
    (match) => match[0].length >= 160 && match[0].includes('?'),
  )
  const visibleWithoutUrls = readable.replace(longUrl, '').length
  if (
    urls.length >= 2 &&
    urls.reduce((sum, match) => sum + match[0].length, 0) >
      visibleWithoutUrls * 2
  ) {
    readable = readable.replace(longUrl, (url) => {
      if (url.length < 160 || !url.includes('?')) return url
      try {
        const destination = new URL(url)
        return destination.protocol === 'https:' ||
          destination.protocol === 'http:'
          ? `Link to ${destination.hostname} (full URL in Original text)`
          : url
      } catch {
        return url
      }
    })
  }
  return readable.trim()
}

/** HTML must retain at least three substantive terms from the cleaned plain candidate. */
export function alternativesAgree(plain: string, html: string) {
  if (html.length < 30) return false
  const words = new Set(
    cleanPresentationPlain(plain)
      .toLowerCase()
      .match(/[\p{L}\p{N}]{4,}/gu) ?? [],
  )
  const htmlWords = new Set(
    html.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) ?? [],
  )
  let shared = 0
  for (const word of words)
    if (htmlWords.has(word) && ++shared >= 3) return true
  return false
}

/**
 * A small preservation gate, not semantic equivalence. If a source makes an
 * explicit amount, date, numeric condition or legal/action claim, the HTML
 * alternative must retain that exact normalized fact before it replaces plain.
 */
const materialFactPattern =
  /(?:₹|\$|€|£|\b(?:INR|USD|Rs\.?))\s*\d[\d,.]*|\b\d{1,2}\s+(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\b|\b\d{4}-\d{2}-\d{2}\b|\b\d+(?:\.\d+)?\s*(?:%|days?|weeks?|months?|years?|hours?|credits?|seats?)\b|\b(?:unsubscribe|terms apply|no refunds?|refunds?|cancel(?:lation)?|deadline)\b/giu
export function materialFactsPreserved(plain: string, html: string) {
  const source = cleanPresentationPlain(plain)
    .replace(longUrl, '')
    .split(/\r?\n/)
    .filter((line) => !/^\s*[.#][\w.-]+[^{}\n]*\{/.test(line))
    .join(' ')
  const normalize = (fact: string) => fact.toLowerCase().replace(/\s+/g, '')
  const facts = source.match(materialFactPattern) ?? []
  const htmlFacts = new Set(
    (html.match(materialFactPattern) ?? []).map(normalize),
  )
  return facts.every((fact) => htmlFacts.has(normalize(fact)))
}
export function hasVisibleText(text: string) {
  return /[^\s\u034f\u200b-\u200d\u2060\ufeff\u00ad]/u.test(text)
}
