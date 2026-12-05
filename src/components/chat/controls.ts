import { getIcon } from 'obsidian'

export function icon(
  parent: HTMLElement,
  name: string,
  size: number,
  cls?: string,
) {
  const svg = getIcon(name)
  if (!svg) return
  svg.setAttribute('width', String(size))
  svg.setAttribute('height', String(size))
  svg.setAttribute('aria-hidden', 'true')
  svg.setCssProps({ '--icon-size': size + 'px' })
  if (cls) svg.classList.add(...cls.split(' '))
  parent.appendChild(svg)
}

export function button(
  parent: HTMLElement,
  cls: string,
  label: string,
  action: () => void,
  glyph?: string,
  size = 14,
) {
  const el = parent.createEl('button', {
    cls,
    attr: { type: 'button', 'aria-label': label, title: label },
  })
  if (glyph) icon(el, glyph, size)
  else el.textContent = label
  el.onclick = action
  return el
}
