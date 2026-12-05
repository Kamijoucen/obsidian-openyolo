/** @jest-environment jsdom */
import { installChatDom } from '../../../__mocks__/chatDom'
import { createInitialSessionState } from '../../core/acp/mapper'
import type YoloPlugin from '../../main'
import type { ChatSessionState, SubagentInfo } from '../../types/chat'

import { SessionPanel } from './SessionPanel'

jest.mock('../../i18n', () => ({ t: (key: string) => key }))
installChatDom()

it('releases child subscriptions, refreshes failure actions and preserves the parent draft through nested navigation', () => {
  jest.useFakeTimers()
  Object.defineProperty(window, 'ResizeObserver', {
    configurable: true,
    value: class {
      observe = jest.fn()
      disconnect = jest.fn()
    },
  })
  const host = document.body.createDiv()
  const child: SubagentInfo = {
    sessionId: 'child',
    parentSessionId: 'root',
    title: 'Child',
    status: 'running',
    depth: 1,
    error: null,
  }
  const nested: SubagentInfo = {
    ...child,
    sessionId: 'nested',
    parentSessionId: 'child',
    title: 'Nested',
    depth: 2,
  }
  const root: ChatSessionState = {
    ...createInitialSessionState('Root'),
    sessionId: 'root',
    subagents: [child, nested],
  }
  const subscribers = new Set<(state: ChatSessionState) => void>()
  const childViews = new Set<string>()
  const service = {
    getState: () => root,
    getSubagentState: () => ({
      ...createInitialSessionState('Child'),
      error: 'Connection interrupted',
    }),
    subscribe: (_tab: string, fn: (state: ChatSessionState) => void) => {
      subscribers.add(fn)
      return () => subscribers.delete(fn)
    },
    subscribeSubagent: (_tab: string, id: string) => {
      childViews.add(id)
      return () => childViews.delete(id)
    },
    loadSubagent: jest.fn(async () => undefined),
  }
  const plugin = {
    app: {
      workspace: {
        getActiveFile: () => null,
        on: jest.fn(),
        offref: jest.fn(),
      },
      vault: { on: jest.fn(), offref: jest.fn(), getMarkdownFiles: () => [] },
    },
    settings: { attachCurrentNote: false, showReasoning: true },
    getSessionService: () => service,
    inputHistory: { getEntries: () => [] },
    addSettingsChangeListener: () => () => undefined,
  } as unknown as YoloPlugin
  const panel = new SessionPanel(host, plugin, 'tab', jest.fn())
  try {
    const draft = host.querySelector('textarea')!
    draft.value = 'Keep this draft'
    panel.viewChild('child')
    expect(host.querySelector('.yolo-subagent-browser textarea')).toBeNull()
    expect(
      host.querySelector('.yolo-subagent-browser [role=alert] button'),
    ).not.toBeNull()
    for (const publish of subscribers)
      publish({ ...root, subagents: [{ ...child, status: 'failed' }, nested] })
    jest.advanceTimersByTime(32)
    expect(
      host.querySelector('.yolo-subagent-browser [role=alert] button'),
    ).toBeNull()
    panel.viewChild('nested')
    expect([...childViews]).toEqual(['nested'])
    const back = () =>
      host
        .querySelector<HTMLButtonElement>(
          '.yolo-subagent-browser-header button',
        )!
        .click()
    back()
    expect([...childViews]).toEqual(['child'])
    back()
    expect(childViews.size).toBe(0)
    expect(host.querySelector('.yolo-subagent-browser')).toBeNull()
    expect(host.querySelector('textarea')).toBe(draft)
    expect(draft.value).toBe('Keep this draft')
  } finally {
    panel.dispose()
    host.remove()
    jest.useRealTimers()
  }
  expect(subscribers.size).toBe(0)
})
