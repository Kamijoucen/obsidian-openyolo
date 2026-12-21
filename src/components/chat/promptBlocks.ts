import { join } from 'path'
import { pathToFileURL } from 'url'

import type { ContentBlock } from '@agentclientprotocol/sdk/unstable'

import type { AttachedNote } from './composer'
import {
  type EditorSelectionSnapshot,
  selectionPrompt,
} from './editorSelection'
import type { InputImage } from './inputFiles'

export function buildPromptBlocks(
  text: string,
  images: InputImage[],
  notes: AttachedNote[],
  basePath: string,
  selections: readonly EditorSelectionSnapshot[] = [],
): ContentBlock[] {
  const blocks: ContentBlock[] = []
  if (text) {
    blocks.push({ type: 'text', text })
  }
  for (const selection of selections)
    blocks.push({ type: 'text', text: selectionPrompt(selection) })
  for (const image of images) {
    blocks.push({
      type: 'image',
      data: image.data,
      mimeType: image.mimeType,
    })
  }
  for (const note of notes) {
    const absolutePath = note.absolute ? note.path : join(basePath, note.path)
    blocks.push({
      type: 'resource_link',
      uri: pathToFileURL(absolutePath).href,
      name: note.name,
      // opencode inlines text/plain resources as readable prompt context.
      mimeType: 'text/plain',
    })
  }
  return blocks
}
