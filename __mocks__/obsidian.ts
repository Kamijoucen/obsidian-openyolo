export const App = jest.fn()
export const getLanguage = jest.fn(() => 'en')
export const apiVersion = '1.8.0'
export const Editor = jest.fn()
export const MarkdownView = jest.fn()
export class PluginSettingTab {
  update = jest.fn(() => undefined)
}
export const TFile = jest.fn()
export const TFolder = jest.fn()
export const Vault = jest.fn()
export class FileSystemAdapter {
  getBasePath(): string {
    return ''
  }
}
export const normalizePath = jest.fn((path: string) => path)
export const requestUrl = jest.fn()
export const htmlToMarkdown = jest.fn((html: string) => html)
export class Component {
  load = jest.fn()
  unload = jest.fn()
}
export const MarkdownRenderer = { render: jest.fn(async () => undefined) }
// eslint-disable-next-line @typescript-eslint/no-require-imports -- Jest mock: 复用 yaml 与生产环境(Obsidian 内嵌)行为一致
const yaml = require('yaml') as { parse: (input: string) => unknown }
export const parseYaml = jest.fn((input: string) => yaml.parse(input))
export const getIcon = jest.fn((name: string) => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('class', 'svg-icon lucide-' + name)
  svg.setCssProps = jest.fn()
  return svg
})
