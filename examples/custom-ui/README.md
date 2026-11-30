# Your own UI

A form of your own on the hook and helpers the built-in components use:

- `uploadFile` uploads each file with `params: { kind }`, which the server's `authorizeUpload` checks and `onUpload` logs.
- `useAgentRun` starts the run with the upload ids, and `cancel` stops reading it.
- `RunProgress` shows the steps until the reply streams, `MarkdownContent` renders it with the `math()` extension, and `MediaGallery` shows the files the run made.

**Agent:** the text agent from [Set up](../README.md#set-up), as `SECLAI_AGENT_ID` in its `.env`, or your own agent that accepts images.
