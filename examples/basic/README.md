# Basic

`SeclaiAgent` as a form or as a chat, against one agent, with the optional stylesheet. The server sets an upload size limit and checks each file's type against what the agent accepts.

Needs `SECLAI_API_KEY` and `SECLAI_AGENT_ID` in `.env`. For chat, the agent keys its conversation on `{{metadata.session_id}}`, and its trigger declares `session_id` among its metadata keys. See [Run one](../README.md#run-one).
