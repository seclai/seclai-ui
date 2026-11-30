# Saved chats

Each user has a list of chats, and can go back to one after a reload.

- **Server:** `context` reads the signed-in user (here, from a `user` cookie the page sets). `authorizeRun` starts a chat for a new session id and refuses someone else's. `onRunEnd` saves each turn, and `keepReadingAfterDisconnect` lets it save the whole reply after the tab closes. `authorizeDownload` serves only files from the user's own runs. The chats are kept in memory, so restarting the server clears them.
- **Page:** makes each chat's session id up front with `crypto.randomUUID()`, and opens a saved chat by passing its id and turns as `sessionId` and `initialTurns`.

After the user presses Stop, the chat shows the reply cut short, but the server keeps reading the run, and `onRunEnd` saves the whole reply when it ends.

The saved turns don't include the files a user sent: `onRunEnd` gets their upload ids, not their names.

**Agent:** the chat agent from [Set up](../README.md#set-up), as `SECLAI_AGENT_ID` in its `.env`. Your own agent needs `session_id` among its trigger's metadata keys, and remembers the chat only if its memory is keyed on `{{metadata.session_id}}`.
