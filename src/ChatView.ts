import { ItemView, Notice, type WorkspaceLeaf } from 'obsidian'

import { button, icon } from './components/chat/controls'
import type { EditorSelectionSnapshot } from './components/chat/editorSelection'
import {
  LiveEditorSelection,
  type SelectionOrigin,
} from './components/chat/liveEditorSelection'
import { Picker } from './components/chat/selects'
import { SessionPanel } from './components/chat/SessionPanel'
import type { AvailabilityState } from './core/acp/service'
import { t } from './i18n'
import YoloPlugin, { CHAT_VIEW_TYPE } from './main'
import { YOLO_ICON_ID } from './yoloIcon'

export class ChatView extends ItemView {
  private selection?: LiveEditorSelection
  private stopSelection?: () => void
  private readonly pendingSelections: EditorSelectionSnapshot[] = []
  private root!: HTMLElement
  private title!: HTMLElement
  private fork!: HTMLButtonElement
  private banner!: HTMLElement
  private panel?: SessionPanel
  private picker = new Picker()
  private sequence = 0
  private target: string | null = null
  private forking = false
  private closed = true
  private unsubscribe?: () => void
  private timer?: number
  constructor(
    leaf: WorkspaceLeaf,
    private plugin: YoloPlugin,
  ) {
    super(leaf)
  }
  getViewType() {
    return CHAT_VIEW_TYPE
  }
  getDisplayText() {
    return 'OpenYOLO'
  }
  getIcon() {
    return YOLO_ICON_ID
  }
  routeSelection(origin: SelectionOrigin) {
    this.selection?.route(origin, false)
  }
  attachSelection(snapshot: EditorSelectionSnapshot) {
    if (this.panel) this.panel.attachSelection(snapshot)
    else this.pendingSelections.push(snapshot)
  }
  async onOpen() {
    if (!this.closed) await this.onClose()
    const { workspace } = this.app
    const selection = new LiveEditorSelection(workspace, this)
    this.selection = selection
    const refs = [
      workspace.on('active-leaf-change', (leaf) =>
        selection.workspaceChanged(
          leaf?.view instanceof ItemView ? leaf.view : null,
        ),
      ),
      workspace.on('file-open', () => selection.workspaceChanged()),
      workspace.on('layout-change', () => selection.workspaceChanged()),
    ]
    const stopMigration = this.containerEl.onWindowMigrated(() =>
      selection.workspaceChanged(),
    )
    const stopEditor = this.plugin.selectionEvents.add(
      selection,
      () => void this.onClose(),
    )
    this.stopSelection = () => {
      stopEditor()
      for (const ref of refs) workspace.offref(ref)
      stopMigration()
      selection.dispose()
    }
    selection.workspaceChanged()
    this.closed = false
    this.contentEl.replaceChildren()
    this.contentEl.classList.add('yolo-chat-view')
    this.root = this.contentEl.createDiv(
      'yolo-chat-container yolo-chat-container--sidebar',
    )
    const header = this.root.createDiv('yolo-acp-header')
    this.title = header.createSpan('yolo-acp-header-title')
    const actions = header.createDiv('yolo-acp-header-actions')
    const service = this.plugin.getSessionService()
    this.fork = button(
      actions,
      'clickable-icon',
      t('chat.forkConversation'),
      () => {
        if (!this.panel || this.forking) return
        const id = this.panel.tabId
        this.forking = true
        this.refreshHeader()
        void this.switchTo(
          () => service.forkTab(id),
          null,
          'chat.forkFailed',
        ).finally(() => {
          this.forking = false
          if (!this.closed) this.refreshHeader()
        })
      },
      'git-fork',
      16,
    )
    const history = button(
      actions,
      'clickable-icon',
      t('chat.history'),
      () => {
        this.picker.open(history, 'below', (surface, close) => {
          const hint = surface.createDiv({
            cls: 'yolo-acp-history-empty',
            text: t('common.loading'),
          })
          void service
            .listHistory()
            .then((sessions) => {
              if (!surface.isConnected) return
              if (!sessions.length) {
                hint.textContent = t('chat.historyEmpty')
                return
              }
              hint.remove()
              const list = surface.createDiv('yolo-model-select-list')
              for (const s of sessions) {
                const item = button(
                  list,
                  'yolo-popover-item',
                  s.title || t('chat.untitled'),
                  () => {
                    close()
                    void this.switchTo(
                      () => service.openHistoryTab(s.sessionId, s.title),
                      s.sessionId,
                      'chat.historyLoadFailed',
                    )
                  },
                )
                if (s.updatedAt)
                  item.createSpan({
                    cls: 'yolo-acp-history-date',
                    text: new Date(s.updatedAt).toLocaleDateString(),
                  })
              }
              if (surface.ownerDocument.activeElement === surface)
                list.querySelector('button')?.focus()
            })
            .catch(() => {
              hint.textContent = t('chat.historyLoadFailed')
            })
          return undefined
        })
      },
      'history',
      16,
    )
    history.setAttribute('aria-haspopup', 'dialog')
    history.setAttribute('aria-expanded', 'false')
    button(
      actions,
      'clickable-icon',
      t('chat.newChat'),
      () => {
        this.sequence++
        this.activate(service.createTab(), null)
      },
      'plus',
      16,
    )
    this.banner = this.root.createDiv()
    this.unsubscribe = service.onAvailabilityChange((state) => {
      this.setup(state)
      this.refreshHeader()
    })
    this.setup(service.getAvailability())
    this.refreshHeader()
    const existing = service.listTabs()[0]
    if (existing) this.activate(existing.tabId, null)
    else {
      const sequence = this.sequence
      this.timer = this.contentEl.ownerDocument.defaultView!.setTimeout(() => {
        if (this.closed || sequence !== this.sequence) return
        void this.switchTo(() => service.openMostRecentTab(), null, null)
      }, 0)
    }
  }
  private refreshHeader() {
    const service = this.plugin.getSessionService()
    this.title.textContent =
      (this.panel && service.getTitle(this.panel.tabId)) || t('chat.untitled')
    this.fork.disabled =
      this.forking || !this.panel || !service.canFork(this.panel.tabId)
    this.fork.title = t(this.forking ? 'chat.forking' : 'chat.forkConversation')
    this.fork.setAttribute('aria-busy', String(this.forking))
  }
  private setup(state: AvailabilityState) {
    const service = this.plugin.getSessionService()
    const el = this.banner
    el.replaceChildren()
    el.hidden = state === 'ready' || state === 'unknown'
    if (el.hidden) return
    if (state === 'starting') {
      el.className = 'yolo-setup-banner is-starting'
      icon(el, 'loader-circle', 18, 'yolo-setup-spinner')
      const text = el.createDiv()
      text.createDiv({ cls: 'yolo-setup-title', text: t('setup.starting') })
      text.createDiv({ cls: 'yolo-setup-hint', text: t('setup.startingHint') })
    } else {
      el.className = 'yolo-setup-banner is-error'
      const error = service.getStartError()
      el.createDiv({
        cls: 'yolo-setup-title',
        text:
          error === 'opencode-not-found'
            ? t('setup.notFound')
            : error || t('setup.exited'),
      })
      if (error === 'opencode-not-found')
        el.createDiv({ cls: 'yolo-setup-hint', text: t('setup.notFoundHint') })
      const actions = el.createDiv('yolo-setup-actions')
      button(
        actions,
        'yolo-button',
        t('common.retry'),
        () => void service.ensureStarted().catch(() => undefined),
      )
      button(actions, 'yolo-button', t('setup.openSettings'), () =>
        this.plugin.openSettings(),
      )
    }
  }
  private async switchTo(
    request: () => Promise<string>,
    session: string | null,
    failure: string | null,
  ) {
    const service = this.plugin.getSessionService()
    const sequence = ++this.sequence
    this.target = session
    const existing = new Set(service.listTabs().map((tab) => tab.tabId))
    try {
      const id = await request()
      const child =
        session && service.getSubagentState(id, session) ? session : null
      if (sequence !== this.sequence || this.closed) {
        const loadedSession = service.getState(id)?.sessionId
        if (
          !child &&
          !existing.has(id) &&
          id !== this.panel?.tabId &&
          (this.closed || !loadedSession || loadedSession !== this.target)
        )
          void service.closeInactiveTab(id)
        return
      }
      this.activate(id, child)
    } catch {
      if (sequence !== this.sequence || this.closed) return
      this.target = this.panel
        ? (service.getState(this.panel.tabId)?.sessionId ?? null)
        : null
      if (failure) new Notice(t(failure))
      else if (!this.panel) this.activate(service.createTab(), null)
    }
  }
  private activate(id: string, child: string | null) {
    this.picker.close(false)
    const service = this.plugin.getSessionService()
    this.target = child ?? service.getState(id)?.sessionId ?? null
    if (this.panel?.tabId !== id) {
      this.panel?.dispose()
      this.panel = new SessionPanel(
        this.root,
        this.plugin,
        id,
        () => this.refreshHeader(),
        this.selection?.store,
      )
      for (const snapshot of this.pendingSelections.splice(0))
        this.panel.attachSelection(snapshot)
    }
    this.panel.viewChild(child)
    this.refreshHeader()
    for (const tab of service.listTabs())
      if (tab.tabId !== id) void service.closeInactiveTab(tab.tabId)
  }
  async onClose() {
    this.stopSelection?.()
    this.stopSelection = undefined
    this.selection = undefined
    this.closed = true
    this.sequence++
    this.contentEl.ownerDocument.defaultView?.clearTimeout(this.timer)
    this.unsubscribe?.()
    this.picker.close(false)
    this.panel?.dispose()
    this.panel = undefined
    this.contentEl.replaceChildren()
  }
}
