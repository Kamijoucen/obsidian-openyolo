# OpenYOLO

English | [中文](./README.zh-CN.md)

Chat with AI in the Obsidian sidebar to explore, organize, and edit your notes.

OpenYOLO works on **Obsidian desktop** and requires [opencode](https://opencode.ai) to be installed and configured.

## What you can do

- **Ask about your notes**: automatically include the current note, or attach multiple notes, external text files, and images. Pasting images is supported.
- **Use an editor selection**: select Markdown text and choose “Attach selection to OpenYOLO draft” from the editor menu, or run “Attach editor selection to chat draft”. Each pinned excerpt keeps its original text, note path and line numbers, including unsaved edits.
- **Read and edit notes**: ask AI to summarize content, organize information, or update notes. See its actions and file changes, and allow or reject permission requests when they appear.
- **Follow task progress**. Read replies as they arrive, expand or collapse reasoning, and track a todo list.
- **Browse subagents**. With OpenCode 2, choose **Open subagent session** on the task’s tool card to view live output, tool calls, and history in a read-only view. The task status updates on the same card.
- **Keep chatting during background tasks**. Once the current turn in the main conversation ends, you can send another message while its subagents are still running. If the main agent sends a follow-up on its own, it appears with the **Background follow-up** label.
- **Choose your model and mode**: search your configured models, adjust supported reasoning levels, and switch between plan and build modes.
- **Pick up where you left off**: reopen your latest conversation automatically or switch to an earlier one from the history list.
- **Fork a conversation**. Use the fork button in the header to copy the entire current conversation history into a new session. This requires ACP fork support from the backend.
- **Reuse previous prompts**: press ↑ at the start of the input or ↓ at the end to recall text. The latest **32 inputs** are shared across sessions and saved locally across restarts. Editing the text resets browsing to the newest entry.
- **Save conversations as notes**: export a conversation to Markdown in a folder of your choice, without overwriting existing notes.
- **Make it your own**: type `/` to select commands or skills. Optionally enable and edit the note-assistant instructions in settings; enabling them writes a section to your vault's `AGENTS.md`.

While the chat is open, a separate **Live selection** preview follows the active editor. Click its control to exclude or include it; remove a pinned excerpt with its remove button. The current note attachment remains independently removable. Switching notes or clearing the selection clears stale live context; pinned excerpts remain in the current draft. Nothing is sent until you submit the message. Included selections are sent to your configured provider.

## How it works

OpenYOLO provides the chat interface inside Obsidian and **does not include an agent implementation**. It connects to a local [opencode](https://opencode.ai) backend through the [Agent Client Protocol (ACP)](https://agentclientprotocol.com). opencode handles model calls, tool execution, and session management.

```text
Obsidian / OpenYOLO ←→ ACP ←→ opencode ←→ AI model
```

## Get started

For manual installation, download `main.js`, `manifest.json`, and `styles.css` from the [latest release](https://github.com/Kamijoucen/obsidian-openyolo/releases/latest). Place them in `.obsidian/plugins/openyolo/` in your vault, then enable OpenYOLO under **Settings → Community plugins**.

Install [opencode](https://opencode.ai) and run `opencode auth login` to configure a model provider. You're ready to start chatting.

If OpenYOLO cannot find opencode, set its executable path in the plugin settings.

## Access and permissions

OpenYOLO starts the local opencode executable with the vault as its working directory. The process runs with your OS account permissions and applies your opencode tool and model-provider settings. It receives your prompts and attached content.

OpenYOLO uses Node.js to locate the executable and check that ACP file requests stay inside the vault, including when paths pass through symbolic links. The note picker searches Markdown paths locally and attaches the files you choose. The chat reads images when you paste them into the composer and writes Markdown to the clipboard when you click a diagram or formula copy button.

## About

Originally forked from [obsidian-yolo](https://github.com/lapis0x0/obsidian-yolo). OpenYOLO is now developed independently and does not maintain upstream compatibility.

[MIT License](./LICENSE)
