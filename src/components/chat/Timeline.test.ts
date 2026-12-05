/** @jest-environment jsdom */
import type { App } from 'obsidian'

import { installChatDom } from '../../../__mocks__/chatDom'
import { createInitialSessionState } from '../../core/acp/mapper'
import type { ChatAssistantEntry } from '../../types/chat'

import { Timeline } from './Timeline'

jest.mock('../../i18n', () => ({ t: (key: string) => key }))
installChatDom()

it('keeps a streaming message and its collapsed reasoning in place, then releases native renderers on replay', async () => {
  const disconnect = jest.fn()
  Object.defineProperty(window, 'ResizeObserver', {
    configurable: true,
    value: class {
      observe = jest.fn()
      disconnect = disconnect
    },
  })
  const workspace = {
    on: jest.fn(() => ({})),
    offref: jest.fn(),
    getActiveFile: () => null,
  }
  const host = document.createElement('div')
  const timeline = new Timeline(
    host,
    { workspace } as unknown as App,
    jest.fn(),
    jest.fn(),
  )
  const initial = createInitialSessionState('')
  const entry: ChatAssistantEntry = {
    kind: 'assistant',
    id: 'entry',
    messageId: 'reply',
    timestamp: 1,
    text: 'part',
    reasoning: 'reason',
    blocks: [],
    streaming: true,
  }
  timeline.update({ ...initial, entries: [entry] }, true)
  await Promise.resolve()
  const answer = host.querySelector('.yolo-scale-base')
  const toggle = host.querySelector<HTMLButtonElement>(
    '.yolo-assistant-message-metadata-toggle',
  )!
  toggle.click()
  timeline.update(
    { ...initial, entries: [{ ...entry, text: 'part two', streaming: false }] },
    true,
  )
  await Promise.resolve()
  expect(host.querySelector('.yolo-scale-base')).toBe(answer)
  expect(host.querySelector('.yolo-assistant-message-metadata-toggle')).toBe(
    toggle,
  )
  expect(toggle.getAttribute('aria-expanded')).toBe('false')
  timeline.update(initial, true)
  expect(host.querySelector('.yolo-scale-base')).toBeNull()
  expect(workspace.offref).toHaveBeenCalledTimes(workspace.on.mock.calls.length)
  timeline.dispose()
  expect(disconnect).toHaveBeenCalledTimes(1)
  expect(host.childElementCount).toBe(0)
})

it('preserves open resources and audio elements as further ACP content arrives', () => {
  Object.defineProperty(window, 'ResizeObserver', {
    configurable: true,
    value: class {
      observe = jest.fn()
      disconnect = jest.fn()
    },
  })
  const host = document.createElement('div')
  const timeline = new Timeline(host, {} as App, jest.fn(), jest.fn())
  const initial = createInitialSessionState('')
  const entry: ChatAssistantEntry = {
    kind: 'assistant',
    id: 'blocks',
    messageId: 'reply',
    timestamp: 0,
    text: '',
    reasoning: '',
    streaming: true,
    blocks: [
      { type: 'resource', resource: { uri: 'file:///one.md', text: 'one' } },
      { type: 'audio', data: 'YQ==', mimeType: 'audio/wav' },
    ],
  }
  timeline.update({ ...initial, entries: [entry] }, true)
  const details = host.querySelector('details')!
  const audio = host.querySelector('audio')
  details.open = true
  timeline.update(
    {
      ...initial,
      entries: [
        {
          ...entry,
          blocks: [
            ...entry.blocks,
            { type: 'resource_link', uri: 'file:///two.md', name: 'two' },
          ],
        },
      ],
    },
    true,
  )
  expect(host.querySelector('details')).toBe(details)
  expect(details.open).toBe(true)
  expect(host.querySelector('audio')).toBe(audio)
  expect(host.textContent).toContain('two')
  timeline.dispose()
})
