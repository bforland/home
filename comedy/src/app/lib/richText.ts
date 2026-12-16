// Version text is plain text with simple bullets: a line starting with "- " (or "* " or "• ") is a
// bullet, and every two leading spaces nest it one level deeper. Stored as typed, so it stays
// readable anywhere and diffs line by line.

export const MAX_LEVEL = 3
const INDENT = '  '
const BULLET = /^([ \t]*)[-*•][ \t]+(.*)$/
const BARE_BULLET = /^([ \t]*)[-*•][ \t]*$/

export interface ListItem { text: string; level: number }
export type Block = { type: 'paragraph'; text: string } | { type: 'list'; items: ListItem[] }

const levelOf = (indent: string) => Math.min(MAX_LEVEL, Math.floor(indent.replace(/\t/g, INDENT).length / INDENT.length))

export function parseBlocks(text: string): Block[] {
  const blocks: Block[] = []
  let paragraph: string[] = []
  const endParagraph = () => {
    if (paragraph.some(line => line.trim())) blocks.push({ type: 'paragraph', text: paragraph.join('\n').trim() })
    paragraph = []
  }
  for (const line of text.replace(/\r/g, '').split('\n')) {
    const bullet = line.match(BULLET)
    if (bullet) {
      endParagraph()
      const last = blocks[blocks.length - 1]
      const item = { text: bullet[2].trim(), level: levelOf(bullet[1]) }
      if (last?.type === 'list') last.items.push(item)
      else blocks.push({ type: 'list', items: [item] })
    } else if (!line.trim()) {
      endParagraph()
      // A blank line ends a list, so two lists can sit one after another.
      if (blocks[blocks.length - 1]?.type === 'list') blocks.push({ type: 'paragraph', text: '' })
    } else {
      paragraph.push(line)
    }
  }
  endParagraph()
  return blocks.filter(block => block.type === 'list' || block.text)
}

export interface TreeItem { text: string; children: TreeItem[] }

// Nest a flat list by level. A jump of more than one level is treated as one level deeper.
export function nestItems(items: ListItem[]): TreeItem[] {
  const root: TreeItem[] = []
  const stack: { level: number; children: TreeItem[] }[] = [{ level: -1, children: root }]
  for (const item of items) {
    while (stack.length > 1 && stack[stack.length - 1].level >= item.level) stack.pop()
    const node = { text: item.text, children: [] }
    stack[stack.length - 1].children.push(node)
    stack.push({ level: item.level, children: node.children })
  }
  return root
}

export interface Edit { text: string; start: number; end: number }

// The lines a selection touches, as [lineStartOffset, line] pairs.
function touchedLines(text: string, start: number, end: number) {
  const lines: { offset: number; line: string }[] = []
  let offset = 0
  for (const line of text.split('\n')) {
    const lineEnd = offset + line.length
    if (lineEnd >= start && offset <= Math.max(start, end)) lines.push({ offset, line })
    if (offset > end) break
    offset = lineEnd + 1
  }
  return lines
}

function rewriteLines(text: string, start: number, end: number, rewrite: (line: string) => string): Edit {
  const lines = touchedLines(text, start, end)
  if (lines.length === 0) return { text, start, end }
  const first = lines[0].offset
  const last = lines[lines.length - 1]
  const before = text.slice(0, first)
  const after = text.slice(last.offset + last.line.length)
  const original = lines.map(entry => entry.line)
  const rewritten = original.map(rewrite)
  const firstDelta = rewritten[0].length - original[0].length
  const totalDelta = rewritten.join('\n').length - original.join('\n').length
  return {
    text: before + rewritten.join('\n') + after,
    start: Math.max(first, start + firstDelta),
    end: Math.max(first, end + totalDelta),
  }
}

// Turn the selected lines into bullets, or back into plain lines if they all are bullets already.
export function toggleBullets(text: string, start: number, end: number): Edit {
  const lines = touchedLines(text, start, end).map(entry => entry.line)
  const allBullets = lines.filter(line => line.trim()).every(line => BULLET.test(line) || BARE_BULLET.test(line))
    && lines.some(line => line.trim())
  return rewriteLines(text, start, end, line => {
    if (allBullets) return line.replace(/^([ \t]*)[-*•][ \t]?/, '$1')
    if (BULLET.test(line) || BARE_BULLET.test(line)) return line
    if (!line.trim() && lines.length > 1) return line
    return `${line.match(/^[ \t]*/)?.[0] ?? ''}- ${line.trimStart()}`
  })
}

// Indent or outdent the selected bullet lines by one level.
export function shiftBullets(text: string, start: number, end: number, direction: 1 | -1): Edit {
  return rewriteLines(text, start, end, line => {
    const bullet = line.match(BULLET) ?? line.match(BARE_BULLET)
    if (!bullet) return line
    const level = levelOf(bullet[1])
    const next = Math.max(0, Math.min(MAX_LEVEL, level + direction))
    return INDENT.repeat(next) + line.trimStart()
  })
}

// Enter on a bullet line starts the next bullet at the same level; Enter on an empty bullet ends
// the list. Returns null when the cursor isn't on a bullet, so the textarea behaves normally.
export function continueList(text: string, cursor: number): Edit | null {
  const lineStart = text.lastIndexOf('\n', cursor - 1) + 1
  const lineEndIndex = text.indexOf('\n', cursor)
  const lineEnd = lineEndIndex === -1 ? text.length : lineEndIndex
  const line = text.slice(lineStart, lineEnd)
  const bare = line.match(BARE_BULLET)
  if (bare) {
    const cleared = text.slice(0, lineStart) + text.slice(lineEnd)
    return { text: cleared, start: lineStart, end: lineStart }
  }
  const bullet = line.match(BULLET)
  if (!bullet) return null
  const insert = `\n${bullet[1]}- `
  const next = text.slice(0, cursor) + insert + text.slice(cursor)
  return { text: next, start: cursor + insert.length, end: cursor + insert.length }
}

export const isBulletLineAt = (text: string, cursor: number) => {
  const lineStart = text.lastIndexOf('\n', cursor - 1) + 1
  const lineEndIndex = text.indexOf('\n', cursor)
  const line = text.slice(lineStart, lineEndIndex === -1 ? text.length : lineEndIndex)
  return BULLET.test(line) || BARE_BULLET.test(line)
}
