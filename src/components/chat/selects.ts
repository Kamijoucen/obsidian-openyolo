import { button, icon } from './controls'
import {
  type PopoverAlign,
  calculatePopoverPosition,
  getMenuNavigationIndex,
  isMenuNavigationKey,
} from './popoverNavigation'

// One floating picker per window. Its owner closes it when switching sessions.
let pickerSequence = 0
const opened = new WeakMap<Document, Picker>()
export class Picker {
  private anchor?: HTMLButtonElement
  private redraw?: () => void
  private dismiss?: (focus: boolean) => void

  open(
    anchor: HTMLButtonElement,
    align: PopoverAlign | 'below',
    render: (
      surface: HTMLElement,
      close: () => void,
    ) => undefined | (() => void),
  ) {
    const doc = anchor.ownerDocument
    const win = doc.defaultView
    if (!win) return
    if (this.anchor === anchor) {
      this.close()
      return
    }
    this.close(false)
    opened.get(doc)?.close(false)
    this.anchor = anchor
    opened.set(doc, this)
    const history = align === 'below'
    const surface = doc.body.createDiv({
      cls:
        'yolo-popover-surface yolo-popover-surface--default ' +
        (history
          ? 'yolo-acp-history-popup'
          : 'yolo-model-select-popover yolo-acp-select-popover'),
    })
    surface.id = 'openyolo-picker-' + ++pickerSequence
    anchor.setAttribute('aria-controls', surface.id)
    surface.tabIndex = -1
    surface.setAttribute('role', history ? 'dialog' : 'region')
    surface.setAttribute(
      'aria-label',
      anchor.getAttribute('aria-label') ?? anchor.textContent ?? '',
    )
    anchor.setAttribute('aria-expanded', 'true')
    anchor.dataset.state = 'open'
    const position = () => {
      const rect = anchor.getBoundingClientRect()
      if (align === 'below') {
        surface.setCssProps({
          '--yolo-popup-top': rect.bottom + 4 + 'px',
          '--yolo-popup-right': win.innerWidth - rect.right + 'px',
        })
      } else {
        const pos = calculatePopoverPosition(
          rect,
          { width: win.innerWidth, height: win.innerHeight },
          align,
        )
        surface.setCssProps({
          '--yolo-popup-bottom': pos.bottom,
          '--yolo-popup-height': pos.maxHeight + 'px',
          '--yolo-popup-left': pos.left ?? 'auto',
          '--yolo-popup-right': pos.right ?? 'auto',
        })
      }
    }
    const outside = (event: MouseEvent) => {
      if (
        !surface.contains(event.target as Node) &&
        !anchor.contains(event.target as Node)
      )
        this.close(false)
    }
    const keydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        this.close()
        return
      }
      if (
        !isMenuNavigationKey(event.key) ||
        !surface.contains(event.target as Node)
      )
        return
      if (
        ['Home', 'End'].includes(event.key) &&
        (event.target as HTMLElement).tagName === 'INPUT'
      )
        return
      const items = Array.from(
        surface.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'),
      )
      const next = getMenuNavigationIndex(
        event.key,
        items.indexOf(doc.activeElement as HTMLButtonElement),
        items.length,
      )
      if (next >= 0) {
        event.preventDefault()
        items[next].focus()
      }
    }
    const observer = new win.ResizeObserver(position)
    observer.observe(anchor)
    doc.addEventListener('mousedown', outside)
    doc.addEventListener('keydown', keydown)
    doc.addEventListener('scroll', position, true)
    win.addEventListener('resize', position)
    this.dismiss = (focus) => {
      this.dismiss = undefined
      this.redraw = undefined
      this.anchor = undefined
      opened.delete(doc)
      observer.disconnect()
      doc.removeEventListener('mousedown', outside)
      doc.removeEventListener('keydown', keydown)
      doc.removeEventListener('scroll', position, true)
      win.removeEventListener('resize', position)
      surface.remove()
      anchor.removeAttribute('aria-controls')
      anchor.setAttribute('aria-expanded', 'false')
      anchor.dataset.state = 'closed'
      if (focus && anchor.isConnected) anchor.focus()
    }
    this.redraw = render(surface, () => this.close()) || undefined
    position()
    const target =
      surface.querySelector<HTMLElement>('input') ??
      surface.querySelector<HTMLElement>('[aria-checked="true"]') ??
      surface.querySelector('button')
    ;(target ?? surface).focus()
  }

  refresh() {
    this.redraw?.()
  }

  close(focus = true) {
    this.dismiss?.(focus)
  }
}

export function menuTrigger(button: HTMLButtonElement) {
  button.setAttribute('aria-haspopup', 'menu')
  button.setAttribute('aria-expanded', 'false')
  button.onkeydown = (event) => {
    if (
      ['ArrowDown', 'ArrowUp'].includes(event.key) &&
      button.getAttribute('aria-expanded') !== 'true'
    ) {
      event.preventDefault()
      button.click()
    }
  }
}

export function searchField(
  parent: HTMLElement,
  label: string,
  change: (query: string) => void,
) {
  const field = parent.createDiv('yolo-acp-select-search').createEl('input', {
    attr: { type: 'text', placeholder: label, 'aria-label': label },
  })
  field.oninput = () => change(field.value)
  return field
}

export function menuItem(
  list: HTMLElement,
  label: string,
  checked: boolean,
  action: () => void,
  multiple = false,
  description?: string,
) {
  const item = list.createEl('button', {
    cls:
      multiple || description
        ? 'yolo-popover-item yolo-acp-command-item'
        : 'yolo-popover-item',
    attr: {
      type: 'button',
      role: multiple ? 'menuitemcheckbox' : 'menuitemradio',
      'aria-checked': String(checked),
      'data-state': checked ? 'checked' : 'unchecked',
    },
  })
  const content = item.createSpan('yolo-acp-command-item__content')
  content.createSpan({ cls: 'yolo-popover-item__label', text: label })
  if (description)
    content.createSpan({ cls: 'yolo-acp-command-desc', text: description })
  item.createSpan({
    cls: 'yolo-popover-item__indicator',
    text: checked ? '✓' : '',
  })
  item.onclick = action
  return item
}

type Choice = {
  value: string
  name: string
  description?: string | null
  icon?: string
}
type SelectOptions = {
  label: string
  value: string
  choices: Choice[]
  icon?: string
  select: (value: string) => void
}

// Keep the trigger and search field mounted while opencode publishes new options.
export class ChatSelect {
  private readonly picker = new Picker()
  private readonly container: HTMLElement
  private readonly trigger: HTMLButtonElement
  private options?: SelectOptions
  constructor(
    parent: HTMLElement,
    private kind: 'mode' | 'effort' | 'model',
    private searchLabel?: string,
  ) {
    this.container = parent.createDiv('yolo-acp-select')
    this.container.hidden = true
    this.trigger = button(
      this.container,
      'yolo-chat-input-model-select' +
        (kind === 'mode' ? ' yolo-chat-mode-select' : ''),
      '',
      () => this.open(),
    )
    menuTrigger(this.trigger)
  }

  update(options?: SelectOptions) {
    this.options = options
    this.container.hidden = !options
    if (!options) {
      this.picker.close(false)
      return
    }
    const current = options.choices.find(
      (choice) => choice.value === options.value,
    )
    const label = current?.name ?? options.label
    this.trigger.title = label
    this.trigger.setAttribute('aria-label', label)
    this.trigger.replaceChildren()
    const glyph = current?.icon ?? options.icon
    if (glyph) icon(this.trigger, glyph, 12)
    this.trigger.createSpan({
      cls:
        'yolo-chat-input-model-select__label' +
        (this.kind === 'model'
          ? ' yolo-chat-input-model-select__model-name'
          : ''),
      text: label,
    })
    icon(
      this.trigger.createSpan('yolo-chat-input-model-select__icon'),
      'chevron-down',
      10,
    )
    this.picker.refresh()
  }

  private open() {
    this.picker.open(
      this.trigger,
      this.kind === 'mode' ? 'left' : 'right',
      (surface, close) => {
        const field = this.searchLabel
          ? searchField(surface, this.searchLabel, () => render())
          : undefined
        const list = surface.createDiv({
          cls: 'yolo-model-select-list',
          attr: { role: 'menu' },
        })
        const render = () => {
          const options = this.options
          if (!options) return
          const focused = surface.ownerDocument.activeElement
          const focusedValue = list.contains(focused)
            ? (focused as HTMLElement).dataset.value
            : undefined
          list.replaceChildren()
          const query = field?.value.trim().toLowerCase() ?? ''
          for (const choice of options.choices) {
            if (!choice.name.toLowerCase().includes(query)) continue
            const item = menuItem(
              list,
              choice.name,
              choice.value === options.value,
              () => {
                close()
                if (choice.value !== options.value) options.select(choice.value)
              },
              false,
              choice.description ?? undefined,
            )
            item.dataset.value = choice.value
            if (choice.icon) {
              const glyph = item.createSpan('yolo-chat-mode-select-item__icon')
              icon(glyph, choice.icon, 16)
              item.prepend(glyph)
            }
          }
          if (focusedValue !== undefined) {
            const items = Array.from(list.querySelectorAll('button'))
            const target =
              items.find((item) => item.dataset.value === focusedValue) ??
              field ??
              items[0] ??
              surface
            target.focus()
          }
        }
        render()
        return render
      },
    )
  }

  close() {
    this.picker.close(false)
  }
}
