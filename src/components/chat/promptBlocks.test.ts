import { buildPromptBlocks } from './promptBlocks'

it('includes exact selected editor text with source and lines only when supplied', () => {
  expect(
    buildPromptBlocks('Explain', [], [], '', [
      { path: 'Notes/Example.md', text: 'unsaved\ntext', lines: [3, 4] },
    ]),
  ).toEqual([
    { type: 'text', text: 'Explain' },
    {
      type: 'text',
      text: 'Selected text from "Notes/Example.md", lines 3–4:\nunsaved\ntext',
    },
  ])
  expect(buildPromptBlocks('Explain', [], [], '')).toEqual([
    { type: 'text', text: 'Explain' },
  ])
})
