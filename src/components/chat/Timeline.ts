import type { ContentBlock } from '@agentclientprotocol/sdk/unstable'
import { type App, Keymap } from 'obsidian'

import { shouldHideTodoToolCall } from '../../core/acp/todos'
import { t } from '../../i18n'
import type {
  ChatAssistantEntry,
  ChatSessionState,
  ChatUserEntry,
  TimelineEntry,
} from '../../types/chat'

import { icon } from './controls'
import { ChatMarkdownRenderer } from './markdownRenderer'
import { renderToolCard } from './ToolCallCard'

function renderBlock(root: HTMLElement, block: ContentBlock) {
  switch (block.type) {
    case 'image':
      root.createEl('img', {
        cls: 'yolo-acp-assistant-image',
        attr: {
          src: 'data:' + block.mimeType + ';base64,' + block.data,
          alt: t('chat.attachedImage'),
          loading: 'lazy',
        },
      })
      break
    case 'audio':
      root.createEl('audio', {
        cls: 'yolo-acp-assistant-audio',
        attr: {
          controls: '',
          src: 'data:' + block.mimeType + ';base64,' + block.data,
          'aria-label': t('chat.attachedAudio'),
        },
      })
      break
    case 'resource_link':
      root.createSpan({
        cls: 'yolo-acp-user-link-chip',
        text: block.title || block.name || block.uri,
        attr: { title: block.uri },
      })
      break
    case 'resource': {
      const r = block.resource
      if ('text' in r) {
        const details = root.createEl('details', {
          cls: 'yolo-acp-assistant-resource',
        })
        details.createEl('summary', { text: r.uri })
        details.createEl('pre', { text: r.text.slice(0, 20000) })
        if (r.text.length > 20000)
          details.createDiv({
            cls: 'yolo-acp-history-empty',
            text: t('chat.contentTruncated'),
          })
      } else
        root.createSpan({
          cls: 'yolo-acp-user-link-chip',
          text: r.uri,
          attr: { title: r.uri },
        })
    }
  }
}

function renderUser(root: HTMLElement, entry: ChatUserEntry) {
  root.replaceChildren()
  root.classList.add('yolo-chat-timeline-row--user')
  const box = root
    .createDiv('yolo-chat-messages-user')
    .createDiv('yolo-chat-user-input-wrapper--compact')
    .createDiv('yolo-chat-user-input-container')
  if (entry.text)
    box.createDiv({ cls: 'yolo-chat-user-input-editor', text: entry.text })
  const links = entry.blocks.filter(
    (b) => b.type === 'resource_link' || b.type === 'resource',
  )
  if (links.length) {
    const chips = box.createDiv('yolo-acp-user-links')
    for (const link of links) {
      let name: string
      if (link.type === 'resource_link') name = link.name || link.uri
      else {
        name = link.resource.uri.split('/').pop() || link.resource.uri
        try {
          name = decodeURIComponent(name)
        } catch {
          /* Preserve malformed URIs. */
        }
      }
      chips.createSpan({ cls: 'yolo-acp-user-link-chip', text: name })
    }
  }
  const images = entry.blocks.filter((b) => b.type === 'image')
  if (images.length) {
    const group = box.createDiv('yolo-acp-user-images')
    for (const image of images)
      group.createEl('img', {
        attr: {
          src: 'data:' + image.mimeType + ';base64,' + image.data,
          alt: '',
        },
      })
  }
}

class AssistantRow {
  private readonly metadata: HTMLElement
  private readonly reasoningButton: HTMLButtonElement
  private readonly reasoningContent: HTMLElement
  private readonly reasoningEl: HTMLElement
  private readonly answerEl: HTMLElement
  private readonly background: HTMLElement
  private readonly blocks: HTMLElement
  private readonly caret: HTMLElement
  private answer?: ChatMarkdownRenderer
  private reasoning?: ChatMarkdownRenderer
  private entry?: ChatAssistantEntry
  private open = true
  private showReasoning = true
  constructor(
    private app: App,
    private root: HTMLElement,
  ) {
    const box = root.createDiv('yolo-chat-messages-assistant')
    this.metadata = box.createDiv('yolo-assistant-message-metadata')
    this.reasoningButton = this.metadata.createEl('button', {
      cls: 'yolo-assistant-message-metadata-toggle',
      attr: { type: 'button' },
    })
    const label = this.reasoningButton.createSpan(
      'yolo-assistant-message-metadata-label',
    )
    icon(label, 'brain', 12)
    label.createSpan({
      cls: 'yolo-assistant-message-metadata-label-text',
      text: t('chat.reasoning'),
    })
    this.caret = label.createSpan('yolo-assistant-message-metadata-toggle-icon')
    icon(this.caret, 'chevron-down', 12)
    this.reasoningContent = this.metadata.createDiv(
      'yolo-assistant-message-metadata-content',
    )
    this.reasoningEl = this.reasoningContent
      .createDiv('yolo-assistant-message-metadata-body')
      .createDiv(
        'markdown-rendered yolo-markdown-rendered yolo-streaming-markdown yolo-scale-xs',
      )
    this.background = box.createSpan({
      cls: 'yolo-assistant-background-label',
      text: t('chat.backgroundSupplement'),
    })
    this.answerEl = box.createDiv(
      'markdown-rendered yolo-markdown-rendered yolo-streaming-markdown yolo-scale-base',
    )
    this.blocks = box.createDiv('yolo-acp-assistant-content-blocks')
    this.reasoningButton.onclick = () => {
      this.open = !this.open
      this.caret.replaceChildren()
      icon(this.caret, this.open ? 'chevron-down' : 'chevron-right', 12)
      if (this.entry) this.update(this.entry, this.showReasoning)
    }
    box.onclick = (event) => {
      if (event.defaultPrevented || event.button !== 0) return
      const link = (event.target as Element).closest?.('a.internal-link')
      const href = link?.getAttribute('data-href') ?? link?.getAttribute('href')
      if (!href) return
      event.preventDefault()
      void app.workspace.openLinkText(
        href,
        (this.reasoningEl.contains(link) ? this.reasoning : this.answer)
          ?.sourcePath ?? '',
        Keymap.isModEvent(event),
      )
    }
  }
  update(entry: ChatAssistantEntry, showReasoning: boolean) {
    const previous = this.entry
    this.entry = entry
    this.showReasoning = showReasoning
    const show = showReasoning && Boolean(entry.reasoning)
    this.metadata.hidden = !show
    this.reasoningButton.setAttribute('aria-expanded', String(this.open))
    this.reasoningContent.hidden = !this.open
    if (show && this.open) {
      this.reasoning ??= new ChatMarkdownRenderer(
        this.app,
        this.reasoningEl,
        this.app.workspace.getActiveFile()?.path ?? '',
      )
      this.reasoning.update(entry.reasoning, entry.streaming)
    } else {
      this.reasoning?.dispose()
      this.reasoning = undefined
    }
    this.answerEl.hidden = !entry.text
    if (entry.text) {
      this.answer ??= new ChatMarkdownRenderer(
        this.app,
        this.answerEl,
        this.app.workspace.getActiveFile()?.path ?? '',
      )
      this.answer.update(entry.text, entry.streaming)
    }
    if (previous?.blocks !== entry.blocks) {
      // ACP streams append blocks. Preserve playing audio and expanded resources.
      const appended =
        previous &&
        previous.blocks.length <= entry.blocks.length &&
        previous.blocks.every((block, index) => block === entry.blocks[index])
      if (!appended) this.blocks.replaceChildren()
      for (const block of entry.blocks.slice(
        appended ? previous.blocks.length : 0,
      ))
        renderBlock(this.blocks, block)
      this.blocks.hidden = !this.blocks.childElementCount
    }
    this.background.hidden =
      !entry.backgroundSupplement || (!entry.text && this.blocks.hidden)
    this.root.hidden = !show && !entry.text && this.blocks.hidden
  }
  dispose() {
    this.answer?.dispose()
    this.reasoning?.dispose()
  }
}

type Row = {
  el: HTMLElement
  entry?: TimelineEntry
  assistant?: AssistantRow
  childId?: string
}
export class Timeline {
  readonly el: HTMLElement
  private readonly content: HTMLElement
  private readonly hint: HTMLElement
  private readonly generating: HTMLElement
  private readonly observer: ResizeObserver
  private rows = new Map<string, Row>()
  private previous?: ChatSessionState
  private showReasoning?: boolean
  private following = true
  constructor(
    parent: HTMLElement,
    private app: App,
    private permission: (tool: string, option: string) => void,
    private openChild: (id: string) => void,
  ) {
    this.el = parent.createDiv(
      'yolo-chat-messages yolo-chat-messages--following',
    )
    this.content = this.el.createDiv('yolo-chat-timeline-content')
    this.hint = this.content.createDiv('yolo-acp-empty-hint')
    this.generating = this.content.createDiv({
      cls: 'yolo-chat-timeline-row yolo-acp-generating',
      attr: { role: 'status', 'aria-live': 'polite' },
    })
    icon(this.generating, 'loader-circle', 14, 'yolo-acp-generating-spinner')
    this.generating.createSpan({ text: t('chat.generating') })
    this.el.onscroll = () => {
      this.following =
        this.el.scrollHeight - this.el.scrollTop - this.el.clientHeight < 80
    }
    const win = this.el.ownerDocument.defaultView!
    this.observer = new win.ResizeObserver(() => this.follow())
    this.observer.observe(this.content)
  }
  private follow() {
    if (this.following && this.el.clientHeight)
      this.el.scrollTop = this.el.scrollHeight
  }
  update(state: ChatSessionState, showReasoning: boolean) {
    this.hint.hidden = state.status !== 'loading' && state.entries.length > 0
    if (this.previous?.status !== state.status)
      this.hint.textContent = t(
        state.status === 'loading'
          ? 'chat.sessionLoading'
          : 'chat.emptyConversation',
      )
    this.generating.hidden = !state.awaitingResponse
    const prev = this.previous
    this.previous = state
    const preferenceChanged = this.showReasoning !== showReasoning
    this.showReasoning = showReasoning
    if (
      state.entries === prev?.entries &&
      state.subagents === prev.subagents &&
      !preferenceChanged
    )
      return
    let after: Element = this.hint
    const ids = new Set<string>()
    for (const entry of state.entries) {
      if (entry.kind === 'tool' && shouldHideTodoToolCall(entry.toolCall))
        continue
      ids.add(entry.id)
      let row = this.rows.get(entry.id)
      if (!row) {
        row = { el: this.content.createDiv('yolo-chat-timeline-row') }
        this.rows.set(entry.id, row)
      }
      if (after.nextElementSibling !== row.el) after.after(row.el)
      after = row.el
      if (
        row.entry !== entry ||
        (entry.kind === 'assistant' && preferenceChanged) ||
        (row.childId &&
          state.subagents !== prev?.subagents &&
          state.subagents.find((child) => child.sessionId === row.childId) !==
            prev?.subagents.find((child) => child.sessionId === row.childId))
      ) {
        if (entry.kind === 'user') renderUser(row.el, entry)
        else if (entry.kind === 'assistant') {
          row.assistant ??= new AssistantRow(this.app, row.el)
          row.assistant.update(entry, showReasoning)
        } else {
          const expanded =
            row.el
              .querySelector('.yolo-toolcall-header')
              ?.getAttribute('aria-expanded') === 'true'
          row.childId = renderToolCard(
            row.el,
            {
              toolCall: entry.toolCall,
              onPermissionRespond: this.permission,
              onOpenSubagent: this.openChild,
              subagents: state.subagents,
            },
            expanded,
          )
        }
        row.entry = entry
      }
    }
    for (const [id, row] of this.rows)
      if (!ids.has(id)) {
        row.assistant?.dispose()
        row.el.remove()
        this.rows.delete(id)
      }
    this.follow()
  }
  dispose() {
    this.observer.disconnect()
    for (const row of this.rows.values()) row.assistant?.dispose()
    this.rows.clear()
    this.el.remove()
  }
}
