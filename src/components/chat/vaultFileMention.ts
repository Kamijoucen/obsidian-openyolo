export function findVaultFileMention(
  value: string,
  start: number,
  end: number,
): { start: number; end: number; query: string } | null {
  if (start !== end) return null
  let tokenStart = start
  while (tokenStart > 0 && !/\s/.test(value[tokenStart - 1])) tokenStart--
  const token = value.slice(tokenStart, start)
  if (!token.startsWith('@') || token.includes('@', 1)) return null
  return { start: tokenStart, end: start, query: token.slice(1) }
}

export function isTextAttachmentName(name: string): boolean {
  return /\.(md|markdown|txt|text|json|jsonc|csv|tsv|log|ya?ml|xml|toml|ini)$/i.test(
    name,
  )
}
