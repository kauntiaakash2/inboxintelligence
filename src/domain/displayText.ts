/**
 * Removes characters that reorder the text around them, such as U+202E. They
 * can make "fdp.exe" read as "exe.pdf". Right-to-left scripts do not need them.
 */
export const removeDirectionOverrides = (text: string) =>
  text.replace(/[\u202a-\u202e\u2066-\u2069]/gu, '')
