// Obsidian extends HTMLElement in the desktop renderer. Supply the subset used by chat in jsdom.
type MockElementOptions =
  string | { cls?: string; text?: string; attr?: Record<string, string> }

export function installChatDom() {
  function create<K extends keyof HTMLElementTagNameMap>(
    this: HTMLElement,
    tag: K,
    opts?: MockElementOptions,
  ) {
    const el = this.ownerDocument.createElement(tag)
    if (typeof opts === 'string') el.className = opts
    else if (opts) {
      if (opts.cls) el.className = opts.cls
      if (opts.text) el.textContent = opts.text
      for (const [name, value] of Object.entries(opts.attr ?? {}))
        el.setAttribute(name, value)
    }
    this.appendChild(el)
    return el
  }
  Object.assign(HTMLElement.prototype, {
    createEl: create,
    createDiv(this: HTMLElement, opts?: MockElementOptions) {
      return create.call(this, 'div', opts)
    },
    createSpan(this: HTMLElement, opts?: MockElementOptions) {
      return create.call(this, 'span', opts)
    },
  })
}
