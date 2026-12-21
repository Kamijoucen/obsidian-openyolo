/// <reference lib="es2022.intl" />

import type { Editor, TFile } from 'obsidian'

const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' })

export function selectionPreview(text: string, maxGraphemes = 32): string {
  let preview = ''
  let count = 0
  let space = false
  for (const { segment, index } of segmenter.segment(text)) {
    if (index + segment.length > 256) return `${preview}…`
    if (/^\s+$/u.test(segment)) {
      space = count > 0
      continue
    }
    count += space ? 2 : 1
    if (count > maxGraphemes) return `${preview}…`
    preview += space ? ` ${segment}` : segment
    space = false
  }
  return preview || '…'
}

export type EditorSelectionSnapshot = Readonly<{
  path: string
  text: string
  lines?: readonly [first: number, last: number]
}>

export function captureEditorSelection(
  editor: Editor | undefined,
  file: TFile | null,
): EditorSelectionSnapshot | null {
  if (!editor || file?.extension !== 'md') return null
  const text = editor.getSelection()
  if (!text) return null
  const path = file.path
  if (editor.listSelections().length !== 1) return { path, text }
  const from = editor.getCursor('from')
  const to = editor.getCursor('to')
  return {
    path,
    text,
    lines: [from.line + 1, to.line + (to.ch === 0 ? 0 : 1)],
  }
}

export function sameEditorSelection(
  a: EditorSelectionSnapshot | null,
  b: EditorSelectionSnapshot | null,
): boolean {
  return (
    a === b ||
    (a !== null &&
      b !== null &&
      a.path === b.path &&
      a.text === b.text &&
      a.lines?.[0] === b.lines?.[0] &&
      a.lines?.[1] === b.lines?.[1])
  )
}

export type EditorSelectionSource = {
  subscribe: (listener: () => void) => () => void
  getSnapshot: () => EditorSelectionSnapshot | null
  read: () => EditorSelectionSnapshot | null
}

export class EditorSelectionStore implements EditorSelectionSource {
  private snapshot: EditorSelectionSnapshot | null = null
  private readonly listeners = new Set<() => void>()

  constructor(private readonly refresh: () => void = () => {}) {}

  getSnapshot = () => this.snapshot

  read = () => {
    this.refresh()
    return this.snapshot
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  update(snapshot: EditorSelectionSnapshot | null, changedRange = false) {
    if (!changedRange && sameEditorSelection(this.snapshot, snapshot)) return
    if (this.snapshot === snapshot) return
    this.snapshot = snapshot
    for (const listener of this.listeners) listener()
  }
}

export function selectionLineRange(
  lines: EditorSelectionSnapshot['lines'],
  separator = '–',
): string {
  if (!lines) return ''
  const [first, last] = lines
  return first === last ? String(first) : `${first}${separator}${last}`
}

export function selectionPrompt(snapshot: EditorSelectionSnapshot): string {
  const lines = selectionLineRange(snapshot.lines)
  const label = snapshot.lines?.[0] === snapshot.lines?.[1] ? 'line' : 'lines'
  const location = lines ? `, ${label} ${lines}` : ''
  return `Selected text from ${JSON.stringify(snapshot.path)}${location}:\n${snapshot.text}`
}
