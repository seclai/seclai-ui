# Examples

Small runnable apps, one per recipe. Each is plain React on Vite, with a server that is a standard `fetch` handler (`server.ts` exports `{ fetch(request) }`), so it isn't tied to a framework.

| Example | Shows |
|---|---|
| [`basic`](basic) | `SeclaiAgent` as a form or a chat |
| [`multi-agent`](multi-agent) | Several agents on one page, through one route |
| [`saved-chat`](saved-chat) | Signed-in users, a list of chats, and replies saved on the server |
| [`chat-files`](chat-files) | `AgentChat` with tagged attach buttons, telling the agent which file is which |
| [`custom-ui`](custom-ui) | Your own form on `useAgentRun`, with upload params checked on the server, and maths in the reply |
| [`theming`](theming) | Light, dark and brand themes, with the CSS variables and public classes |

## Run one

From the repo root:

```sh
pnpm install
pnpm build            # the examples use each package's dist

cd examples/basic
cp .env.example .env  # add your API key and agent id
pnpm dev
```

Then open the URL Vite prints. Run `pnpm build` at the root again after changing a package.

## How they're put together

- **`server.ts`** creates the handlers and exports `fetch`. To deploy it, mount that on your framework or runtime: see [Other frameworks and runtimes](../packages/handlers/README.md#other-frameworks-and-runtimes).
- **`vite.config.ts`** answers `/api/*` with `server.ts` while you develop, reloading it when it changes, and reads `SECLAI_*` from `.env` for it. Those variables never reach the browser.
- **`src/App.tsx`** is the page.

`test/` runs each example's `server.ts` against a fake Seclai API, as part of the root `pnpm test`. It checks the servers, not the pages: try a page in the browser, against real agents, after changing it.

To copy an example out of this repo, replace each `workspace:*` in its `package.json` with the published version.
