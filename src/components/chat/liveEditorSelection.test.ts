/** @jest-environment jsdom */
import { EditorSelection, EditorState } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import {
  type Editor,
  ItemView,
  MarkdownView,
  type TFile,
  type Workspace,
  WorkspaceParent,
  editorInfoField,
} from 'obsidian'

import {
  EditorSelectionEvents,
  LiveEditorSelection,
  selectionOrigin,
} from './liveEditorSelection'

jest.mock('obsidian', () => {
  const cm =
    jest.requireActual<typeof import('@codemirror/state')>('@codemirror/state')
  class ItemView {}
  return {
    ItemView,
    MarkdownView: class extends ItemView {},
    WorkspaceParent: class {},
    editorInfoField: cm.StateField.define({
      create: () => ({}),
      update: (value) => value,
    }),
  }
})

describe('live editor selection', () => {
  let active: ItemView | null
  let chat: ItemView
  let events: EditorSelectionEvents
  let selection: LiveEditorSelection
  let root: WorkspaceParent
  let lastLeaf: MarkdownView['leaf'] | null
  let frames: FrameRequestCallback[]
  let editors: EditorView[]
  const frame = () => frames.splice(0).forEach((callback) => callback(0))

  function markdown(path: string, doc = document) {
    const view = Object.create(MarkdownView.prototype) as MarkdownView
    const containerEl = doc.createElement('div')
    doc.body.appendChild(containerEl)
    Object.assign(view, {
      containerEl,
      leaf: { view, getRoot: () => root },
      file: { path, extension: 'md' } as TFile,
      getMode: jest.fn(() => 'source'),
    })
    const cm = new EditorView({
      parent: containerEl,
      state: EditorState.create({
        doc: 'saved text\nother text',
        extensions: [editorInfoField.init(() => view), events.extension()],
      }),
    })
    editors.push(cm)
    const getSelection = jest.fn(() => {
      const { from, to } = cm.state.selection.main
      return cm.state.sliceDoc(from, to)
    })
    view.editor = {
      getSelection,
      listSelections: () => cm.state.selection.ranges,
      getCursor: (side: 'from' | 'to') => {
        const position = cm.state.selection.main[side]
        const line = cm.state.doc.lineAt(position)
        return { line: line.number - 1, ch: position - line.from }
      },
    } as unknown as Editor
    const select = (anchor: number, head = anchor) =>
      cm.dispatch({ selection: EditorSelection.single(anchor, head) })
    return { view, cm, select, getSelection }
  }

  function activate(view: ItemView) {
    active = view
    if (view instanceof MarkdownView) lastLeaf = view.leaf
    selection.workspaceChanged(view)
  }

  beforeEach(() => {
    frames = []
    editors = []
    root = Object.create(WorkspaceParent.prototype) as WorkspaceParent
    lastLeaf = null
    jest
      .spyOn(window, 'requestAnimationFrame')
      .mockImplementation((callback) => {
        frames.push(callback)
        return 42
      })
    jest
      .spyOn(window, 'cancelAnimationFrame')
      .mockImplementation(() => undefined)
    chat = Object.assign(Object.create(ItemView.prototype) as ItemView, {
      containerEl: document.createElement('div'),
    })
    active = null
    selection = new LiveEditorSelection(
      {
        getActiveViewOfType: () => active,
        getMostRecentLeaf: () => lastLeaf,
      } as unknown as Workspace,
      chat,
    )
    events = new EditorSelectionEvents()
    events.add(selection, () => selection.dispose())
  })

  afterEach(() => {
    events.dispose()
    for (const cm of editors) cm.destroy()
    document.body.replaceChildren()
    jest.restoreAllMocks()
  })

  it('coalesces ranges, keeps focus transfer, and observes clear', () => {
    const { view, select, getSelection } = markdown('First.md')
    activate(view)
    select(0, 5)
    select(6, 10)
    expect(getSelection).not.toHaveBeenCalled()
    frame()
    expect(getSelection).toHaveBeenCalledTimes(1)
    expect(selection.store.getSnapshot()?.text).toBe('text')
    activate(chat)
    frame()
    expect(selection.store.getSnapshot()?.text).toBe('text')
    activate(view)
    select(6)
    frame()
    expect(selection.store.getSnapshot()).toBeNull()
  })

  it('reads unsaved edits and rejects editors from another window', () => {
    const first = markdown('First.md')
    const other = markdown(
      'Other.md',
      document.implementation.createHTMLDocument('Popout'),
    )
    activate(first.view)
    first.select(0, 5)
    frame()
    first.cm.dispatch({
      changes: { from: 0, to: 5, insert: '  未保存\t ' },
      selection: { anchor: 0, head: 8 },
    })
    expect(selection.store.read()).toEqual({
      path: 'First.md',
      text: '  未保存\t  ',
      lines: [1, 1],
    })
    other.select(0, 5)
    activate(other.view)
    expect(selection.store.read()).toBeNull()
  })

  it('invalidates stale selections when a leaf or file changes', () => {
    const first = markdown('First.md')
    const second = markdown('Second.md')
    activate(first.view)
    first.select(0, 5)
    frame()
    activate(second.view)
    activate(chat)
    expect(selection.store.read()).toBeNull()
    selection.route(selectionOrigin(first.view)!, true)
    expect(selection.store.read()).toBeNull()
    activate(first.view)
    activate(chat)
    expect(selection.store.read()?.path).toBe('First.md')
    first.view.file = { path: 'Reused.md', extension: 'md' } as TFile
    expect(selection.store.read()).toBeNull()
    activate(first.view)
    expect(selection.store.read()).toBeNull()
    first.select(6, 10)
    expect(selection.store.read()?.path).toBe('Reused.md')
  })
})
