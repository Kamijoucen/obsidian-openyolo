import { t } from '../../i18n'
import type { TodoEntry } from '../../types/chat'

import { icon } from './controls'

export function renderPlan(root: HTMLElement, entries: TodoEntry[]) {
  const collapsed = root.classList.contains('yolo-todo-panel--collapsed')
  const focusedToggle =
    root.contains(root.ownerDocument.activeElement) &&
    root.ownerDocument.activeElement?.classList.contains(
      'yolo-todo-panel__toggle',
    )
  root.replaceChildren()
  root.hidden = !entries.length
  if (!entries.length) {
    root.className = ''
    return
  }
  root.className = 'yolo-todo-panel'
  const toggle = root.createDiv('yolo-todo-panel__header').createEl('button', {
    cls: 'yolo-todo-panel__toggle',
    attr: { type: 'button' },
  })
  icon(toggle, 'list-todo', 14, 'yolo-todo-panel__header-icon')
  const done = entries.filter((x) => x.status === 'completed').length
  toggle.createSpan({
    cls: 'yolo-todo-panel__summary',
    text: t('chat.todoTitle') + ' · ' + done + '/' + entries.length,
  })
  icon(toggle, 'chevron-down', 12, 'yolo-todo-panel__caret')
  const body = root.createDiv('yolo-todo-panel__body')
  const setCollapsed = (value: boolean) => {
    root.classList.toggle('yolo-todo-panel--collapsed', value)
    root.classList.toggle('yolo-todo-panel--expanded', !value)
    toggle.setAttribute(
      'aria-label',
      t(value ? 'chat.todoExpand' : 'chat.todoCollapse'),
    )
    toggle.setAttribute('aria-expanded', String(!value))
    body.setAttribute('aria-hidden', String(value))
  }
  setCollapsed(collapsed)
  if (focusedToggle) toggle.focus({ preventScroll: true })
  toggle.onclick = () =>
    setCollapsed(!root.classList.contains('yolo-todo-panel--collapsed'))
  const list = body
    .createDiv('yolo-todo-panel__body-inner')
    .createEl('ul', { cls: 'yolo-todo-panel__list' })
  const statuses = {
    pending: ['circle-dashed', 'chat.todoPending'],
    in_progress: ['loader-circle', 'chat.todoInProgress'],
    completed: ['circle-check', 'chat.todoCompleted'],
    cancelled: ['circle-off', 'chat.todoCancelled'],
  }
  const priorities = {
    low: 'chat.todoPriorityLow',
    medium: 'chat.todoPriorityMedium',
    high: 'chat.todoPriorityHigh',
  }
  for (const entry of entries) {
    const row = list.createEl('li', {
      cls: 'yolo-todo-panel__item yolo-todo-panel__item--' + entry.status,
    })
    const [glyph, label] = statuses[entry.status]
    const status = row.createSpan({ attr: { 'aria-label': t(label) } })
    icon(
      status,
      glyph,
      14,
      'yolo-todo-panel__icon' +
        (entry.status === 'in_progress' ? ' yolo-todo-panel__icon-spin' : ''),
    )
    row.createSpan({ cls: 'yolo-todo-panel__text', text: entry.content })
    const priority = t(priorities[entry.priority])
    row
      .createSpan({
        cls:
          'yolo-todo-panel__priority yolo-todo-panel__priority--' +
          entry.priority,
        attr: { 'aria-label': priority, title: priority },
      })
      .createSpan()
  }
}
