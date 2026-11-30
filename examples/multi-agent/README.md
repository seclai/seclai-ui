# Several agents

A form and a chat on one page, each with its own agent. With an `agentId` prop, `@seclai/react` calls `/api/seclai/<agentId>/<action>`. `server.ts` serves only the agents it lists, and keeps one handlers instance per agent. The page gets the list from `/api/agents`, a route of the app's own.

**Agents:** the text and chat agents from [Set up](../README.md#set-up), as `SECLAI_AGENT_ID_FORM` and `SECLAI_AGENT_ID_CHAT` in its `.env`.
