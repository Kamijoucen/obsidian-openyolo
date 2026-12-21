import type { Editor, TFile } from 'obsidian'

import {
  EditorSelectionStore,
  captureEditorSelection,
  selectionLineRange,
  selectionPreview,
  selectionPrompt,
} from './editorSelection'

describe('editor selection capture', () => {
  it('previews a grapheme-safe prefix without changing the source text', () => {
    const prefix = `${'x'.repeat(31)}👩🏽‍💻`
    expect(selectionPreview(`${prefix}e\u0301 after`)).toBe(`${prefix}…`)
    expect(selectionPreview('  abc\n  简体  ')).toBe('abc 简体')
    expect(selectionPreview(`e${'\u0301'.repeat(300)} after`)).toBe('…')
    expect(selectionPreview('  \t\n  ')).toBe('…')
  })

  it('reads unsaved editor text and an inclusive 1-based line range', () => {
    const file = { extension: 'md', path: 'Drafts/Test.md' } as TFile
    const getSelection = jest.fn(() => '  unsaved context\n')
    const listSelections = jest.fn(() => [{}])
    const editor = {
      getSelection,
      listSelections,
      getCursor: (side: string) =>
        side === 'from' ? { line: 2, ch: 1 } : { line: 3, ch: 0 },
    } as unknown as Editor
    const snapshot = captureEditorSelection(editor, file)!
    expect(snapshot).toEqual({
      path: file.path,
      text: '  unsaved context\n',
      lines: [3, 3],
    })
    file.path = 'Renamed.md'
    getSelection.mockReturnValue('edited')
    expect(selectionPrompt(snapshot)).toBe(
      'Selected text from "Drafts/Test.md", line 3:\n  unsaved context\n',
    )
    listSelections.mockReturnValue([{}, {}])
    expect(captureEditorSelection(editor, file)?.lines).toBeUndefined()
    getSelection.mockReturnValue('')
    expect(captureEditorSelection(editor, file)).toBeNull()
  })

  it('preserves full text without a reliable line range', () => {
    const text = ` ${'partial line '.repeat(10000)}  \n`
    expect(selectionLineRange(undefined)).toBe('')
    expect(selectionPrompt({ path: 'Drafts/Large.md', text })).toBe(
      `Selected text from "Drafts/Large.md":\n${text}`,
    )
  })

  it('publishes changes, including clearing a stale selection', () => {
    const store = new EditorSelectionStore()
    const receiver = jest.fn()
    const source = { path: 'One.md', text: 'one' }
    store.update(source)
    const stop = store.subscribe(receiver)
    store.update({ ...source })
    expect(receiver).not.toHaveBeenCalled()
    store.update({ ...source }, true)
    expect(receiver).toHaveBeenCalledTimes(1)
    store.update(null)
    expect(receiver).toHaveBeenCalledTimes(2)
    stop()
    store.update(source)
    expect(receiver).toHaveBeenCalledTimes(2)
  })
})
