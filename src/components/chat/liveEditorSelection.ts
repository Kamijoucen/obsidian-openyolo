import { type EditorView, ViewPlugin } from '@codemirror/view'
import {
  type Editor,
  ItemView,
  type MarkdownFileInfo,
  MarkdownView,
  type TFile,
  type Workspace,
  WorkspaceParent,
  editorInfoField,
} from 'obsidian'

import { EditorSelectionStore, captureEditorSelection } from './editorSelection'

export type SelectionOrigin = Readonly<{
  view: MarkdownView
  editor: Editor
  file: TFile
  path: string
}>

export function selectionOrigin(view: ItemView | null): SelectionOrigin | null {
  if (!(view instanceof MarkdownView) || view.getMode() !== 'source')
    return null
  const { editor, file } = view
  return file?.extension === 'md' && editor
    ? { view, editor, file, path: file.path }
    : null
}

function sameOrigin(a: SelectionOrigin | null, b: SelectionOrigin | null) {
  return (
    a === b ||
    (a?.view === b?.view &&
      a?.editor === b?.editor &&
      a?.file === b?.file &&
      a?.path === b?.path)
  )
}

function recentLeaf(workspace: Workspace, origin: SelectionOrigin) {
  const root = origin.view.leaf.getRoot()
  return root instanceof WorkspaceParent
    ? workspace.getMostRecentLeaf(root)
    : null
}

/** Only open chat views subscribe, and CM changes never cross window documents. */
export class EditorSelectionEvents {
  private readonly listeners = new Map<LiveEditorSelection, () => void>()

  add(listener: LiveEditorSelection, onStop: () => void) {
    this.listeners.set(listener, onStop)
    return () => this.listeners.delete(listener)
  }

  dispose() {
    for (const stop of this.listeners.values()) stop()
    this.listeners.clear()
  }

  private notify(cm: EditorView, changedRange = false) {
    if (!this.listeners.size) return
    const info = cm.state.field(editorInfoField, false)
    if (!info) return
    for (const listener of this.listeners.keys())
      listener.editorChanged(cm.dom.ownerDocument, info, changedRange)
  }

  extension() {
    return ViewPlugin.define((view) => {
      this.notify(view)
      return {
        update: (update) => {
          if (update.docChanged || update.selectionSet || update.focusChanged) {
            this.notify(
              update.view,
              !update.startState.selection.eq(update.state.selection),
            )
          }
        },
        destroy: () => this.notify(view),
      }
    })
  }
}

export class LiveEditorSelection {
  readonly store = new EditorSelectionStore(() => this.refresh())
  private readonly editorFiles = new WeakMap<
    Editor,
    { file: TFile; ready: boolean }
  >()
  private origin: SelectionOrigin | null = null
  private frame: (() => void) | null = null
  private changed = false
  private disposed = false

  constructor(
    private readonly workspace: Workspace,
    private readonly chat: ItemView,
  ) {}

  private setOrigin(next: SelectionOrigin | null) {
    if (sameOrigin(this.origin, next)) return
    if (next) {
      const previous = this.editorFiles.get(next.editor)
      if (previous?.file !== next.file)
        this.editorFiles.set(next.editor, { file: next.file, ready: !previous })
    }
    this.origin = next
    this.changed = true
  }

  private syncOrigin(active: ItemView | null) {
    if (active === this.chat) {
      const origin = this.origin
      const recent = origin && recentLeaf(this.workspace, origin)
      if (
        origin &&
        (!origin.view.containerEl.isConnected ||
          origin.view.leaf.view !== origin.view ||
          origin.view.containerEl.ownerDocument !==
            this.chat.containerEl.ownerDocument ||
          !sameOrigin(origin, selectionOrigin(origin.view)) ||
          (recent !== origin.view.leaf && recent !== this.chat.leaf))
      ) {
        this.setOrigin(null)
      }
      return
    }
    const next = selectionOrigin(active)
    this.setOrigin(
      next?.view.containerEl.ownerDocument ===
        this.chat.containerEl.ownerDocument
        ? next
        : null,
    )
  }

  workspaceChanged(active = this.workspace.getActiveViewOfType(ItemView)) {
    if (this.disposed) return
    this.syncOrigin(active)
    this.schedule()
  }

  editorChanged(doc: Document, info: MarkdownFileInfo, changedRange: boolean) {
    if (this.disposed || doc !== this.chat.containerEl.ownerDocument) return
    const previous = this.origin
    this.syncOrigin(this.workspace.getActiveViewOfType(ItemView))
    const { origin } = this
    const fromSource = origin && info.editor === origin.editor
    if (fromSource && changedRange) {
      this.changed = true
      this.editorFiles.set(origin.editor, { file: origin.file, ready: true })
    }
    if (fromSource || this.origin !== previous) this.schedule()
  }

  route(origin: SelectionOrigin, explicit: boolean) {
    if (
      this.disposed ||
      !sameOrigin(origin, selectionOrigin(origin.view)) ||
      origin.view.containerEl.ownerDocument !==
        this.chat.containerEl.ownerDocument
    )
      return
    const active = this.workspace.getActiveViewOfType(ItemView)
    if (
      active !== origin.view &&
      !(
        active === this.chat &&
        (sameOrigin(this.origin, origin) ||
          recentLeaf(this.workspace, origin) === origin.view.leaf)
      )
    )
      return
    this.setOrigin(origin)
    this.changed ||= explicit
    this.refresh()
  }

  private schedule() {
    if (this.frame) return
    const win = this.chat.containerEl.ownerDocument.defaultView
    if (!win) return
    const id = win.requestAnimationFrame(() => {
      this.frame = null
      this.refresh()
    })
    this.frame = () => win.cancelAnimationFrame(id)
  }

  private refresh() {
    if (this.disposed) return
    this.syncOrigin(this.workspace.getActiveViewOfType(ItemView))
    const { origin, changed } = this
    this.changed = false
    this.store.update(
      origin && this.editorFiles.get(origin.editor)?.ready
        ? captureEditorSelection(origin.editor, origin.file)
        : null,
      changed,
    )
  }

  dispose() {
    this.disposed = true
    this.frame?.()
    this.frame = null
    this.origin = null
    this.store.update(null)
  }
}
