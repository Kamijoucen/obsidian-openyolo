import { Notice } from 'obsidian'

import { saveConversationLog } from '../../core/chatLog'
import { t } from '../../i18n'
import type YoloPlugin from '../../main'
import type { ChatSessionState } from '../../types/chat'

import { ChatInput } from './ChatInput'
import { button } from './controls'
import type {
  EditorSelectionSnapshot,
  EditorSelectionSource,
} from './editorSelection'
import { FrameBatcher } from './frameBatcher'
import { renderPlan } from './PlanView'
import { buildPromptBlocks } from './promptBlocks'
import { Timeline } from './Timeline'
import { subagentLabels } from './ToolCallCard'

export class SessionPanel {
  readonly el: HTMLElement
  private readonly content: HTMLElement
  private readonly input: ChatInput
  private readonly timeline: Timeline
  private readonly plan: HTMLElement
  private readonly error: HTMLElement
  private readonly cleanup: (() => void)[] = []
  private current?: ChatSessionState
  private child?: {
    id: string
    title: HTMLElement
    status: HTMLElement
    refresh: () => void
    dispose: () => void
  }
  constructor(
    parent: HTMLElement,
    private plugin: YoloPlugin,
    readonly tabId: string,
    private header: () => void,
    selection?: EditorSelectionSource,
  ) {
    const app = plugin.app
    const service = plugin.getSessionService()
    this.el = parent.createDiv('yolo-acp-session is-active')
    this.content = this.el.createDiv('yolo-acp-session-content')
    this.timeline = new Timeline(
      this.content,
      app,
      (tool, option) => service.respondPermission(tabId, tool, option),
      (id) => this.viewChild(id),
    )
    const footer = this.content.createDiv('yolo-chat-footer')
    this.plan = footer.createDiv()
    this.error = footer.createDiv('yolo-acp-error-banner')
    this.input = new ChatInput(
      footer,
      app,
      plugin.inputHistory,
      {
        submit: async (text, images, notes, selections) => {
          const result = await service.submit(
            tabId,
            text,
            buildPromptBlocks(
              text,
              images,
              notes,
              service.getVaultBasePath(),
              selections,
            ),
          )
          if (result === 'accepted')
            void plugin.inputHistory
              .append(text)
              .catch(() => new Notice(t('chat.inputHistorySaveFailed')))
          return result
        },
        save: async () => {
          const state = service.getState(tabId)
          try {
            const path =
              state &&
              (await saveConversationLog(
                app,
                plugin.settings.conversationLogFolder,
                state,
              ))
            new Notice(
              t(path ? 'chat.saveToNoteSuccess' : 'chat.saveToNoteEmpty'),
            )
          } catch {
            new Notice(t('chat.saveToNoteFailed'))
          }
        },
        cancel: () => void service.cancel(tabId),
        mode: (id) => void service.setMode(tabId, id),
        config: (id, value) => void service.setConfigOption(tabId, id, value),
      },
      selection,
    )
    const refresh = () => {
      const state = service.getState(tabId)
      if (state) this.update(state)
    }
    const win = this.el.ownerDocument.defaultView!
    const batch = new FrameBatcher<ChatSessionState>(
      win.requestAnimationFrame.bind(win),
      win.cancelAnimationFrame.bind(win),
      (state) => this.update(state),
    )
    this.cleanup.push(
      service.subscribe(tabId, (state) => batch.push(state)),
      () => batch.dispose(),
      plugin.addSettingsChangeListener(() => {
        refresh()
        this.child?.refresh()
      }),
    )
    const refreshNotes = () => this.input.refreshNotes()
    const renamed = app.vault.on('rename', refreshNotes)
    const deleted = app.vault.on('delete', refreshNotes)
    const fileOpened = app.workspace.on('file-open', refresh)
    const leafChanged = app.workspace.on('active-leaf-change', refresh)
    this.cleanup.push(
      () => app.vault.offref(renamed),
      () => app.vault.offref(deleted),
      () => app.workspace.offref(fileOpened),
      () => app.workspace.offref(leafChanged),
    )
    refresh()
  }
  attachSelection(snapshot: EditorSelectionSnapshot) {
    this.input.attachSelection(snapshot)
  }
  private update(state: ChatSessionState) {
    const prev = this.current
    this.current = state
    const { app, settings } = this.plugin
    this.timeline.update(state, settings.showReasoning)
    this.input.update(
      state,
      app.workspace.getActiveFile(),
      settings.attachCurrentNote,
    )
    if (state.plan !== prev?.plan) renderPlan(this.plan, state.plan)
    if (prev?.error !== state.error) {
      this.error.replaceChildren()
      this.error.hidden = !state.error
      if (state.error === 'opencode-auth-required') {
        this.error.createDiv({
          cls: 'yolo-acp-error-title',
          text: t('chat.authRequired'),
        })
        this.error.createDiv({
          cls: 'yolo-acp-error-hint',
          text: t('chat.authRequiredHint'),
        })
      } else if (state.error)
        this.error.createDiv({ cls: 'yolo-acp-error-title', text: state.error })
    }
    if (this.child) {
      const info = state.subagents.find((x) => x.sessionId === this.child?.id)
      if (info) {
        this.child.title.textContent = info.title || t('chat.subagentUntitled')
        if (this.child.status.textContent !== t(subagentLabels[info.status])) {
          this.child.status.textContent = t(subagentLabels[info.status])
          this.child.refresh()
        }
      } else this.viewChild(null)
    }
    this.header()
  }
  viewChild(id: string | null) {
    if (id && this.child?.id === id) return
    this.child?.dispose()
    this.child = undefined
    this.content.hidden = false
    const info = this.current?.subagents.find((x) => x.sessionId === id)
    if (!info || !id) return
    const { app } = this.plugin
    const service = this.plugin.getSessionService()
    const root = this.el.createDiv('yolo-subagent-browser')
    this.input.closePickers()
    this.content.hidden = true
    const header = root.createDiv('yolo-subagent-browser-header')
    button(
      header,
      'clickable-icon',
      t('chat.backToConversation'),
      () =>
        this.viewChild(
          info.parentSessionId === this.current?.sessionId
            ? null
            : info.parentSessionId,
        ),
      'arrow-left',
    )
    const title = header.createSpan({
      cls: 'yolo-subagent-title',
      text: info.title || t('chat.subagentUntitled'),
    })
    const status = header.createSpan({
      cls: 'yolo-subagent-status',
      text: t(subagentLabels[info.status]),
    })
    const timeline = new Timeline(
      root,
      app,
      (tool, option) =>
        service.respondSubagentPermission(this.tabId, id, tool, option),
      (child) => this.viewChild(child),
    )
    const error = root.createDiv({
      cls: 'yolo-acp-error-banner',
      attr: { role: 'alert' },
    })
    error.hidden = true
    root.createDiv({
      cls: 'yolo-subagent-browser-footer',
      text: t('chat.subagentReadOnly'),
    })
    const load = () =>
      void service.loadSubagent(this.tabId, id).catch(() => undefined)
    const update = (state: ChatSessionState) => {
      timeline.update(state, this.plugin.settings.showReasoning)
      error.hidden = !state.error
      error.replaceChildren()
      if (state.error) {
        error.createDiv({ text: state.error })
        if (
          this.current?.subagents.find((x) => x.sessionId === id)?.status !==
          'failed'
        )
          button(error, 'yolo-button', t('common.retry'), load)
      }
    }
    const win = root.ownerDocument.defaultView!
    const batch = new FrameBatcher<ChatSessionState>(
      win.requestAnimationFrame.bind(win),
      win.cancelAnimationFrame.bind(win),
      update,
    )
    const unsubscribe = service.subscribeSubagent(this.tabId, id, (state) =>
      batch.push(state),
    )
    const refresh = () => {
      const state = service.getSubagentState(this.tabId, id)
      if (state) update(state)
    }
    this.child = {
      id,
      title,
      status,
      refresh,
      dispose: () => {
        unsubscribe()
        batch.dispose()
        timeline.dispose()
        root.remove()
      },
    }
    refresh()
    load()
  }
  dispose() {
    this.child?.dispose()
    this.cleanup.forEach((fn) => fn())
    this.timeline.dispose()
    this.input.dispose()
    this.el.remove()
  }
}
