# Examples

Small runnable apps, one per recipe. Each is plain React on Vite, with a server that is a standard `fetch` handler (`server.ts` exports `{ fetch(request) }`), so it isn't tied to a framework.

| Example | Shows | Agent |
|---|---|---|
| [`basic`](basic) | `SeclaiAgent` as a form or a chat | text |
| [`multi-agent`](multi-agent) | Several agents on one page, through one route | text and chat |
| [`saved-chat`](saved-chat) | Signed-in users, a list of chats, and replies saved on the server | chat |
| [`chat-files`](chat-files) | `AgentChat` with tagged attach buttons, telling the agent which file is which | thumbnails |
| [`custom-ui`](custom-ui) | Your own form on `useAgentRun`, with upload params checked on the server, and maths in the reply | text |
| [`theming`](theming) | Light, dark and brand themes, with the CSS variables and public classes | chat |

## Set up

You need Node 22.12 or later, [pnpm](https://pnpm.io) (`corepack enable` gives you the version this repo pins), and a [Seclai](https://seclai.com) account with credits. Run these from the repo root:

1. **Install and build.** The examples use each package's `dist`:

   ```sh
   pnpm install
   pnpm build
   ```

2. **Add your API key.** In Seclai, open **API Keys** in the sidebar and click **Create API key** (it's shown once). Then:

   ```sh
   cp examples/.env.example examples/.env
   ```

   and paste the key after `SECLAI_API_KEY=`. Every example reads it from there. A `SECLAI_API_KEY` set in your shell takes precedence.

3. **Create the agents:**

   ```sh
   node examples/setup/setup.mjs --create
   ```

   This creates the agents below in your account and writes their ids to each example's `.env`. It also declares the `session_id` metadata key on any agent a chat example points at that lacks it, your own included. When every example is ready, it says so. Otherwise each ✗ line says what to fix.

Then run an example:

```sh
cd examples/basic
pnpm dev
```

and open the URL Vite prints.

Run `node examples/setup/setup.mjs` without `--create` at any time to check the setup. It creates no agent and writes no file.

### What setup creates

| Agent | What it is | Used by |
|---|---|---|
| Seclai examples: text | Streams a short Markdown answer, with LaTeX for formulas. Accepts images | `basic`, `multi-agent`, `custom-ui` |
| Seclai examples: chat | Remembers the conversation by `session_id`, in a memory bank of its own, and streams its replies. Accepts images | `multi-agent`, `saved-chat`, `theming` |
| Seclai examples: thumbnails | The gallery's YouTube thumbnail designer, which makes images from a photo and a style reference | `chat-files` |

The text and chat agents are defined in [`setup/agents/`](setup/agents). Setup never overwrites an id already in an example's `.env`, so running it again reuses them.

**Cost.** Each run is billed in credits, and its cost is in the Seclai dashboard. A thumbnails reply generates several images, so it costs far more than a text or chat reply. Its limits are in the agent's settings in Seclai.

**Your own agents.** Put their ids in the examples' `.env` files instead, and run setup without `--create` to check them. It checks each agent for what the examples using it need: `session_id` among its trigger's metadata keys for a page with a chat, and image uploads for `chat-files` and `custom-ui`. It also notes an agent whose replies don't stream. To stream, an agent's result step must have streaming on.

**Cleaning up.** Delete the three agents, the "Seclai examples: chat memory" memory bank, and the resources setup lists as created with the thumbnails agent, in Seclai or with the [CLI](https://github.com/seclai/seclai-cli): `seclai agents delete <id>` and `seclai memory delete <id>`.

## Troubleshooting

| What you see | What to do |
|---|---|
| In the `pnpm dev` terminal, ``createSeclaiHandlers: `apiKey` is required.``, and in the page, a request that failed with status 500 | No key reaches the server: `examples/.env` has none, or the example's `.env` has an empty `SECLAI_API_KEY=` line. Run setup, which reports both, then restart `pnpm dev` |
| In the `pnpm dev` terminal, ``createSeclaiHandlers: `agentId` is required.``, or for `multi-agent`, "Set SECLAI_AGENT_ID_FORM and SECLAI_AGENT_ID_CHAT." | The example's agent ids aren't set. Run setup with `--create`, then restart `pnpm dev` |
| "The Seclai API rejected the server's credentials. Check SECLAI_API_KEY." | The key is wrong or revoked, or another `SECLAI_API_KEY` overrides `examples/.env`: one in your shell, or one in the example's own `.env`. Setup checks the key in your shell, or else in `examples/.env` |
| A chat message is refused with a 400 about metadata | The agent doesn't declare `session_id`. Run setup with `--create` |
| The reply appears all at once, at the end | The agent doesn't stream. Setup notes which agents don't |
| A run with an uploaded image fails with `Step "…" failed` | The run's details in the Seclai dashboard say why. If they say the file failed prompt-injection screening and the image is mostly text, such as a screenshot, try a photo |
| A change to a `.env` has no effect | Stop `pnpm dev` and start it again. The server keeps the values it read when `pnpm dev` started, even when Vite restarts itself |

## How they're put together

- **`server.ts`** creates the handlers and exports `fetch`. To deploy it, mount that on your framework or runtime: see [Other frameworks and runtimes](../packages/handlers/README.md#other-frameworks-and-runtimes).
- **`vite.config.ts`** answers `/api/*` with `server.ts` while you develop, reloading it when it changes, and reads `SECLAI_*` for it from `examples/.env`, then from the example's own `.env`, which wins where both set a variable. Those variables never reach the browser.
- **`src/App.tsx`** is the page.

Run `pnpm build` at the root again after changing a package.

`test/` runs each example's `server.ts` against a fake Seclai API, and the setup script against a stub, as part of the root `pnpm test`. It checks the servers, not the pages: try a page in the browser, against real agents, after changing it.

To copy an example out of this repo, replace each `workspace:*` in its `package.json` with the published version, drop the `loadEnv(mode, "..", …)` call in its `vite.config.ts`, and put `SECLAI_API_KEY` in its own `.env`.
