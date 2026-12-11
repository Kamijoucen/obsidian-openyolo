/** @jest-environment jsdom */
import type { App, TFile } from 'obsidian'

import { installChatDom } from '../../../__mocks__/chatDom'
import { createInitialSessionState } from '../../core/acp/mapper'

import { ChatInput } from './ChatInput'
jest.mock('../../i18n', () => ({
  t: (key: string, fallback?: string) => fallback ?? key,
}))
installChatDom()

describe('native chat input', () => {
  let host: HTMLDivElement
  let root: ChatInput
  let textarea: HTMLTextAreaElement
  let readers: FileReader[]
  const revokePreview = jest.fn()
  const files: TFile[] = []
  const app = {
    vault: {
      getMarkdownFiles: () => files,
      getFiles: () => files,
      getFileByPath: (path: string) => files.find((file) => file.path === path),
    },
  } as unknown as App
  const submit = jest.fn<
    Promise<'accepted' | 'busy' | 'failed'>,
    [string, unknown[], unknown[]]
  >(async () => 'accepted')

  beforeEach(async () => {
    files.length = 0
    Object.defineProperty(window, 'ResizeObserver', {
      configurable: true,
      value: class {
        observe = jest.fn()
        disconnect = jest.fn()
      },
    })
    Object.defineProperty(HTMLElement.prototype, 'setCssProps', {
      configurable: true,
      value: jest.fn(),
    })
    Object.defineProperties(URL, {
      createObjectURL: {
        configurable: true,
        value: jest
          .fn()
          .mockReturnValueOnce('blob:first')
          .mockReturnValueOnce('blob:second'),
      },
      revokeObjectURL: { configurable: true, value: revokePreview },
    })
    readers = []
    jest
      .spyOn(FileReader.prototype, 'readAsDataURL')
      .mockImplementation(function (this: FileReader) {
        readers.push(this)
      })
    submit.mockClear()
    revokePreview.mockClear()
    host = document.createElement('div')
    document.body.appendChild(host)
    root = new ChatInput(
      host,
      app,
      { getEntries: () => [] },
      {
        submit,
        cancel: jest.fn(),
        save: jest.fn(),
        mode: jest.fn(),
        config: jest.fn(),
      },
    )
    root.update(createInitialSessionState(''), null, false)
    textarea = host.querySelector('textarea')!
    textarea.value = 'Test image attachment'
    textarea.dispatchEvent(new Event('input', { bubbles: true }))
  })

  afterEach(() => {
    root.dispose()
    host.remove()
    jest.restoreAllMocks()
  })

  async function dispatch(action: () => void) {
    action()
    await Promise.resolve()
    await Promise.resolve()
    await Promise.resolve()
  }

  const sendButton = () =>
    host.querySelector<HTMLButtonElement>('button[aria-label="Send"]')!

  function pasteImages(...names: string[]) {
    const event = new Event('paste', { bubbles: true, cancelable: true })
    const items = names.map((name) => ({
      type: 'image/png',
      getAsFile: () => new File(['img'], name, { type: 'image/png' }),
    }))
    Object.defineProperty(event, 'clipboardData', { value: { items } })
    textarea.dispatchEvent(event)
  }

  function finishImage(reader: FileReader, data: string) {
    Object.defineProperty(reader, 'result', {
      value: `data:image/png;base64,${data}`,
    })
    reader.dispatchEvent(new Event('load'))
  }

  function pressEnter() {
    textarea.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
    )
  }

  it('attaches a text file from a caret mention without submitting', async () => {
    files.push({
      path: 'folder/note.txt',
      name: 'note.txt',
      basename: 'note',
      extension: 'txt',
    } as TFile)
    textarea.value = 'Read @note now'
    textarea.setSelectionRange(10, 10)
    textarea.dispatchEvent(new Event('input', { bubbles: true }))
    expect(host.querySelector('[role="option"]')?.textContent).toBe(
      'folder/note.txt',
    )
    pressEnter()
    expect(submit).not.toHaveBeenCalled()
    expect(textarea.value).toBe('Read  now')
    expect(document.activeElement).toBe(textarea)
    await dispatch(pressEnter)
    expect(submit).toHaveBeenCalledWith(
      'Read  now',
      [],
      [{ path: 'folder/note.txt', name: 'note' }],
    )
  })

  it('does not intercept IME confirmation or show binary files', () => {
    files.push({
      path: 'image.png',
      name: 'image.png',
      basename: 'image',
      extension: 'png',
    } as TFile)
    textarea.value = '@'
    textarea.setSelectionRange(1, 1)
    textarea.dispatchEvent(new Event('input', { bubbles: true }))
    expect(host.querySelector('[role="option"]')).toBeNull()
    const event = new KeyboardEvent('keydown', {
      key: 'Enter',
      isComposing: true,
      bubbles: true,
      cancelable: true,
    })
    textarea.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(false)
    expect(submit).not.toHaveBeenCalled()
  })

  it('supports keyboard selection and escape without changing the draft', () => {
    for (const name of ['alpha.md', 'another.md']) {
      files.push({
        path: name,
        name,
        basename: name.slice(0, -3),
        extension: 'md',
      } as TFile)
    }
    textarea.value = '@a'
    textarea.setSelectionRange(2, 2)
    textarea.dispatchEvent(new Event('input', { bubbles: true }))
    textarea.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }))
    expect(
      host.querySelectorAll('[role="option"]')[1].getAttribute('aria-selected'),
    ).toBe('true')
    textarea.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(host.querySelector('[role="option"]')).toBeNull()
    expect(textarea.value).toBe('@a')
  })

  it('does not treat email addresses or selected text as mentions', () => {
    textarea.value = 'mail@example.org'
    textarea.setSelectionRange(textarea.value.length, textarea.value.length)
    textarea.dispatchEvent(new Event('input', { bubbles: true }))
    expect(host.querySelector('[role="option"]')).toBeNull()
    textarea.value = '@note'
    textarea.setSelectionRange(0, 5)
    textarea.dispatchEvent(new Event('input', { bubbles: true }))
    expect(host.querySelector('[role="option"]')).toBeNull()
  })

  it('waits for every queued image before allowing either submission path', async () => {
    await dispatch(() => pasteImages('first.png', 'second.png'))
    expect(sendButton().disabled).toBe(true)
    expect(host.querySelector('[role="status"]')?.textContent).toBe(
      'chat.imageReading',
    )
    await dispatch(() => {
      sendButton().click()
      pressEnter()
    })
    expect(submit).not.toHaveBeenCalled()

    await dispatch(() => finishImage(readers[0], 'Zmlyc3Q='))
    expect(sendButton().disabled).toBe(true)

    await dispatch(() => finishImage(readers[1], 'c2Vjb25k'))
    expect(host.querySelector('[role="status"]')).toBeNull()
    expect(sendButton().disabled).toBe(false)
    await dispatch(() => pressEnter())
    expect(submit).toHaveBeenCalledTimes(1)
    expect(submit).toHaveBeenCalledWith(
      'Test image attachment',
      [
        expect.objectContaining({ data: 'Zmlyc3Q=' }),
        expect.objectContaining({ data: 'c2Vjb25k' }),
      ],
      [],
    )
  })

  it('releases the send button and shows the read error when the image fails', async () => {
    await dispatch(() => pasteImages('failed.png'))
    expect(sendButton().disabled).toBe(true)
    await dispatch(() => readers[0].dispatchEvent(new Event('error')))
    expect(sendButton().disabled).toBe(false)
    expect(host.querySelector('[role="status"]')).toBeNull()
    expect(host.querySelector('[role="alert"]')?.textContent).toBe(
      'Could not read the selected image.',
    )
    expect(submit).not.toHaveBeenCalled()
  })

  it.each(['failed', 'busy'] as const)(
    'keeps the draft and image on a %s submission',
    async (result) => {
      submit.mockResolvedValueOnce(result)
      await dispatch(() => pasteImages('draft.png'))
      await dispatch(() => finishImage(readers[0], 'Zmlyc3Q='))
      await dispatch(pressEnter)
      expect(textarea.value).toBe('Test image attachment')
      expect(host.querySelector('.yolo-acp-input-image')).not.toBeNull()
      expect(revokePreview).not.toHaveBeenCalled()
      await dispatch(pressEnter)
      expect(textarea.value).toBe('')
      expect(host.querySelector('.yolo-acp-input-image')).toBeNull()
      expect(revokePreview).toHaveBeenCalledTimes(1)
    },
  )

  it('keeps renamed notes selected and removes a deleted attachment before sending', async () => {
    const file = { path: 'one.md', basename: 'one', extension: 'md' } as TFile
    files.push(file)
    const attach = host.querySelector<HTMLButtonElement>(
      '.yolo-chat-user-input-upload-button',
    )!
    attach.click()
    document
      .querySelector<HTMLButtonElement>('[role=menuitemcheckbox]')!
      .click()
    Object.assign(file, { path: 'two.md', basename: 'two' })
    root.refreshNotes()
    const row = document.querySelector('[role=menuitemcheckbox]')!
    expect(row.getAttribute('aria-checked')).toBe('true')
    expect(row.textContent).toContain('two')
    expect(
      host.querySelector('.yolo-acp-note-chip')?.getAttribute('title'),
    ).toBe('two.md')
    files.length = 0
    root.refreshNotes()
    expect(host.querySelector('.yolo-acp-note-chip')).toBeNull()
    await dispatch(pressEnter)
    expect(submit).toHaveBeenCalledWith('Test image attachment', [], [])
  })

  it('retains search, focus and current choices when ACP refreshes model options', () => {
    const state = createInitialSessionState('')
    const model = {
      type: 'select' as const,
      category: 'model' as const,
      id: 'model',
      name: 'Model',
      currentValue: 'a',
      options: [
        { value: 'a', name: 'Alpha' },
        { value: 'b', name: 'Beta' },
      ],
    }
    root.update({ ...state, configOptions: [model] }, null, false)
    const trigger = host.querySelector<HTMLButtonElement>(
      'button[aria-label="Alpha"]',
    )!
    trigger.click()
    const field = document.querySelector<HTMLInputElement>(
      '.yolo-acp-select-search input',
    )!
    field.value = 'bet'
    field.dispatchEvent(new Event('input'))
    root.update(
      { ...state, configOptions: [{ ...model, currentValue: 'b' }] },
      null,
      false,
    )
    expect(document.activeElement).toBe(field)
    expect(field.value).toBe('bet')
    expect(document.querySelectorAll('[role=menuitemradio]')).toHaveLength(1)
    expect(
      document
        .querySelector('[role=menuitemradio]')
        ?.getAttribute('aria-checked'),
    ).toBe('true')
    field.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
    )
    expect(document.activeElement).toBe(trigger)
    expect(trigger.getAttribute('aria-label')).toBe('Beta')
  })
})
