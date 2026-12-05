import type {
  PermissionOption,
  ToolCallContent,
} from '@agentclientprotocol/sdk/unstable'

import {
  getSubagentToolDetails,
  isSubagentRawOutputContent,
} from '../../core/toolCallDetails'
import { t } from '../../i18n'
import type { SubagentInfo, ToolCallState } from '../../types/chat'
import { createBoundedInlineDiff } from '../../utils/diff'

import { button, icon } from './controls'

export const subagentLabels = {
  created: 'chat.subagentCreated',
  running: 'chat.subagentRunning',
  completed: 'chat.subagentCompleted',
  failed: 'chat.subagentFailed',
  interrupted: 'chat.subagentInterrupted',
  unknown: 'chat.subagentUnknown',
}

function toolContent(parent: HTMLElement, item: ToolCallContent) {
  if (item.type === 'diff') {
    const root = parent.createDiv('yolo-diff')
    if (item.path) root.createDiv({ cls: 'yolo-diff-path', text: item.path })
    const body = root.createEl('pre', { cls: 'yolo-diff-body' })
    const { lines, inputTruncated } = createBoundedInlineDiff(
      item.oldText ?? '',
      item.newText,
    )
    const line = (type: string, sign: string, text: string) => {
      const row = body.createDiv('yolo-diff-line yolo-diff-line--' + type)
      row.createSpan({ cls: 'yolo-diff-sign', text: sign })
      row.createSpan({ cls: 'yolo-diff-text', text })
    }
    for (const entry of lines.slice(0, 200))
      line(
        entry.type,
        entry.type === 'added' ? '+' : entry.type === 'removed' ? '-' : ' ',
        entry.tokens.map((token) => token.text).join('') || ' ',
      )
    if (lines.length > 200)
      line('unchanged', '…', lines.length - 200 + ' more lines')
    if (inputTruncated) line('unchanged', '…', t('chat.diffPreviewTruncated'))
    return
  }
  if (item.type === 'terminal') {
    parent
      .createEl('pre', { cls: 'yolo-acp-tool-text' })
      .createEl('code', { text: item.terminalId })
    return
  }
  if (item.type !== 'content') return
  const block = item.content
  if (block.type === 'text')
    parent.createEl('pre', { cls: 'yolo-acp-tool-text' }).createEl('code', {
      text:
        block.text.length > 4000
          ? block.text.slice(0, 4000) + '\n…'
          : block.text,
    })
  if (block.type === 'image')
    parent.createEl('img', {
      cls: 'yolo-acp-tool-image',
      attr: {
        src: 'data:' + block.mimeType + ';base64,' + block.data,
        alt: '',
      },
    })
  if (block.type === 'resource_link')
    parent.createDiv({ cls: 'yolo-acp-tool-text', text: block.uri })
}

type ToolCardOptions = {
  toolCall: ToolCallState
  onPermissionRespond: (tool: string, option: string) => void
  onOpenSubagent?: (id: string) => void
  subagents?: SubagentInfo[]
}

export function renderToolCard(
  parent: HTMLElement,
  options: ToolCardOptions,
  expanded = false,
) {
  const { toolCall, subagents, onOpenSubagent, onPermissionRespond } = options
  const task = getSubagentToolDetails(toolCall)
  const child = subagents?.find((x) => x.sessionId === task?.sessionId)
  const state = child?.status ?? task?.state
  const running = state === 'running' || state === 'created'
  const status =
    state === 'running'
      ? 'in_progress'
      : state === 'unknown' || state === 'created'
        ? 'pending'
        : state === 'completed'
          ? 'completed'
          : state === 'interrupted' || state === 'failed'
            ? 'failed'
            : toolCall.status
  const visible = task
    ? toolCall.content.filter((x) => !isSubagentRawOutputContent(x, task))
    : toolCall.content
  const hasBody =
    visible.length > 0 ||
    toolCall.locations.length > 0 ||
    running ||
    Boolean(task?.output)
  const focused = parent.ownerDocument.activeElement
  const hadFocus = focused !== null && parent.contains(focused)
  parent.replaceChildren()
  const card = parent
    .createDiv('yolo-toolcall-container')
    .createDiv('yolo-toolcall')
  const row = card.createDiv('yolo-toolcall-header-row')
  const title = child?.title || toolCall.title || toolCall.kind
  const header = row.createEl('button', {
    cls: 'yolo-toolcall-header',
    attr: { type: 'button' },
  })
  let restoreFocus = header
  const badge = header.createSpan(
    'yolo-toolcall-header-icon yolo-toolcall-header-icon--status-inline',
  )
  if (status === 'in_progress') icon(badge, 'loader-circle', 13, 'yolo-spinner')
  else if (status === 'completed')
    icon(
      badge.createSpan('yolo-toolcall-status-success-ring'),
      'check',
      9,
      'yolo-toolcall-status-success-check',
    )
  else if (status === 'failed')
    icon(badge.createSpan('yolo-acp-status-failed'), 'x', 11)
  else badge.createSpan('yolo-toolcall-status-dot')
  header
    .createSpan('yolo-toolcall-header-content')
    .createSpan('yolo-toolcall-header-tool-name')
    .createSpan({
      cls: 'yolo-toolcall-header-title',
      text: title,
      attr: { title },
    })
  if (child && child.status !== 'unknown')
    row.createSpan({
      cls: 'yolo-subagent-status',
      text: t(subagentLabels[child.status]),
      attr: { role: 'status' },
    })
  if (task && onOpenSubagent && (!subagents || child)) {
    const open = button(
      row,
      'clickable-icon yolo-acp-open-subagent',
      t('chat.openSubagent', 'Open subagent session'),
      () => onOpenSubagent(task.sessionId),
    )
    if (focused?.classList.contains('yolo-acp-open-subagent'))
      restoreFocus = open
  }
  if (toolCall.permission) {
    const panel = card.createDiv('yolo-acp-permission')
    const label = panel.createDiv('yolo-acp-permission-title')
    icon(label, 'circle-alert', 12)
    label.append(t('chat.permissionTitle'))
    const actions = panel.createDiv('yolo-acp-permission-actions')
    for (const option of toolCall.permission.options) {
      const kind: PermissionOption['kind'] = option.kind
      const allow = kind === 'allow_once' || kind === 'allow_always'
      const action = button(
        actions,
        'yolo-acp-permission-button ' + (allow ? 'is-allow' : 'is-reject'),
        option.name ||
          t(
            kind === 'allow_once'
              ? 'chat.allowOnce'
              : kind === 'allow_always'
                ? 'chat.allowAlways'
                : 'chat.reject',
          ),
        () => onPermissionRespond(toolCall.toolCallId, option.optionId),
      )
      action.dataset.optionId = option.optionId
      if (focused?.getAttribute('data-option-id') === option.optionId)
        restoreFocus = action
    }
  }
  if (hadFocus) restoreFocus.focus({ preventScroll: true })
  if (!hasBody) return task?.sessionId
  const caret = header.createSpan(
    'yolo-toolcall-header-icon yolo-toolcall-header-icon--expand',
  )
  let body: HTMLElement | undefined
  const toggle = () => {
    header.setAttribute('aria-expanded', String(expanded))
    caret.replaceChildren()
    icon(caret, expanded ? 'chevron-down' : 'chevron-right', 13)
    body?.remove()
    if (!expanded) return
    body = card.createDiv('yolo-toolcall-content')
    if (toolCall.locations.length) {
      const locations = body.createDiv('yolo-acp-tool-locations')
      for (const l of toolCall.locations)
        locations.createSpan({
          cls: 'yolo-acp-tool-location',
          text: l.path + (l.line != null ? ':' + l.line : ''),
        })
    }
    if (running) {
      const progress = body.createDiv({
        cls: 'yolo-acp-subagent-running',
        attr: { role: 'status' },
      })
      icon(progress, 'loader-circle', 13, 'yolo-spinner')
      progress.append(t('chat.subagentRunning'))
    } else if (task?.output) {
      const result = body.createEl('section', {
        cls: 'yolo-acp-subagent-result',
      })
      result.createDiv({
        cls: 'yolo-acp-subagent-result-title',
        text: t('chat.subagentOutput'),
      })
      result
        .createEl('pre', { cls: 'yolo-acp-tool-text' })
        .createEl('code', { text: task.output })
    }
    for (const item of visible) toolContent(body, item)
  }
  header.onclick = () => {
    expanded = !expanded
    toggle()
  }
  toggle()
  return task?.sessionId
}
