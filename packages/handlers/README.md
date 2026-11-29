# @seclai/handlers

Server handlers for running [Seclai](https://seclai.com) agents from a web app. They use only the Web `Request` and `Response` APIs, and hold your API key on the server so the browser never sees it.

## Install

```sh
npm install @seclai/handlers
```

### Module format

`@seclai/handlers` ships as ES modules only. Bundlers and `import` work as usual. CommonJS code can `require` it on Node 22.12 or later, which the package requires; Node 22.12 and Node 23.0 to 23.4 print an `ExperimentalWarning` the first time, and Node 22.13+ and 23.5+ don't.

In a TypeScript CommonJS project, set `module` to `nodenext` (TypeScript 5.8+) or `node20` (TypeScript 5.9+), so the compiler allows that `require`. With `node16` or `node18` it reports error TS1479 on the import. `commonjs` with `moduleResolution` `node10` and the `bundler` setting work as they are.

Jest's default CommonJS mode doesn't transform packages in `node_modules`, so tell it to transform this one, for example with `transformIgnorePatterns: ["/node_modules/(?!(\\.pnpm/)?@seclai[/+])"]` (the `.pnpm` part covers pnpm's layout), using a transform that converts ES modules to CommonJS, such as `babel-jest` with `@babel/preset-env`. Vitest needs no setup.

## Usage

Runnable example: [`basic`](https://github.com/seclai/seclai-ui/tree/main/examples/basic).

`createSeclaiHandlers` returns a function per endpoint, each taking a `Request` and returning a `Promise<Response>`, plus `handle`, which serves all of them from one catch-all route.

```ts
// Next.js: app/api/seclai/[action]/route.ts
import { createSeclaiHandlers } from "@seclai/handlers";

const seclai = createSeclaiHandlers({
  apiKey: process.env.SECLAI_API_KEY!,
  agentId: process.env.SECLAI_AGENT_ID!,
});

export const GET = seclai.handle;
export const POST = seclai.handle;
```

```ts
// Astro: src/pages/api/seclai/[action].ts
export const prerender = false;
export const ALL: APIRoute = ({ request }) => seclai.handle(request);
```

`handle` picks the handler from the last segment of the URL path and returns a 404 for anything else. To mount routes one by one instead, use `seclai.run`, `seclai.upload` and the rest directly.

`@seclai/react` expects these routes under its base path, which defaults to `/api/seclai`:

| Route | Handler | Request | Response |
|---|---|---|---|
| `GET /attachment-references` | `attachmentReferences` | | Which files the agent accepts |
| `POST /upload` | `upload` | Multipart form with a `file` field | `{ id, status, filename, content_type, file_size }` |
| `POST /run` | `run` | JSON `{ input?, uploadIds?, sessionId? }` | Server-sent event stream |
| `GET /download` | `download` | `?runId=&attachmentId=&name=` | The file's bytes |

`run` needs `input`, `uploadIds`, or both. `sessionId` reaches the agent as `metadata.session_id`, which is what chat agents key a conversation on.

The API refuses a run whose metadata carries a custom key the agent's trigger doesn't declare, so an agent that gets `sessionId` must declare `session_id` among its trigger's metadata keys (in Seclai, or with the SDK's `setMetadataKeys`). Otherwise every run with a `sessionId` gets a 400.

`download` forwards a single byte range from the browser's `Range` header, so audio and video can seek and Safari can play video: the API's `206 Partial Content`, `Content-Range` and `Accept-Ranges` come back as they are, and a range the API can't satisfy gets its 416 with the API's `Content-Range`. Several ranges, a unit other than `bytes`, a malformed range, or a `Range` sent with `If-Range` are ignored, and the whole file is served.

### Other frameworks and runtimes

`handle` is a plain `(request: Request) => Promise<Response>`, so anything that speaks the Web `Request` and `Response` APIs can mount it:

```ts
// Hono
app.all("/api/seclai/*", (c) => seclai.handle(c.req.raw));

// React Router (framework mode): app/routes/api.seclai.$action.ts
export const loader = ({ request }: Route.LoaderArgs) => seclai.handle(request);
export const action = loader;

// Cloudflare Workers: create the handlers inside `fetch`, where `env` is.
export default {
  fetch: (request: Request, env: Env) =>
    createSeclaiHandlers({ apiKey: env.SECLAI_API_KEY, agentId: env.SECLAI_AGENT_ID }).handle(request),
};

// Bun, Deno, and Node through a fetch adapter such as srvx
Bun.serve({ fetch: seclai.handle });
Deno.serve(seclai.handle);
serve({ fetch: seclai.handle }); // import { serve } from "srvx"
```

The last three serve nothing but the handlers. In an app, send `/api/seclai/*` to `seclai.handle` and everything else to the rest of your server.

### Serving several agents

Runnable example: [`multi-agent`](https://github.com/seclai/seclai-ui/tree/main/examples/multi-agent).

One `createSeclaiHandlers` serves one agent. For a page that uses several, `@seclai/react`'s `agentId` prop sends requests to `/api/seclai/<agentId>/<action>`, and your route picks the handlers for that agent:

```ts
import { createSeclaiHandlers, deny, type SeclaiHandlers } from "@seclai/handlers";

// The API key reaches every agent on the account, so serve only the ones you list.
const agentIds = new Set([process.env.SECLAI_AGENT_ID_CHAT!, process.env.SECLAI_AGENT_ID_SUMMARY!]);
const byAgent = new Map<string, SeclaiHandlers>();

export async function handleSeclai(request: Request): Promise<Response> {
  // /api/seclai/<agentId>/<action>
  const agentId = new URL(request.url).pathname.replace(/\/+$/, "").split("/").at(-2) ?? "";
  if (!agentIds.has(agentId)) return deny(404, "Not found.");

  let seclai = byAgent.get(agentId);
  if (!seclai) {
    seclai = createSeclaiHandlers({ apiKey: process.env.SECLAI_API_KEY!, agentId });
    byAgent.set(agentId, seclai);
  }
  return seclai.handle(request);
}
```

`handle` reads only the last segment, so it can't tell agents apart by itself. Keeping one instance per agent lets each reuse its [attachment references](#attachment-references-on-the-server).

### Attachment references on the server

A server-rendered page can read the agent's accepted files directly, for example to set a composer's file limit and `accept` types in a loader:

```ts
const refs = await seclai.getAttachmentReferences();
// { requires_uploads, accepted_attachments: [{ name, min, max, content_types, ... }] }
```

It returns the same value as the `attachmentReferences` handler's JSON body, and needs no request or context, so it's also on what `withContext(ctx)` returns. The result is reused for 60 seconds (`ATTACHMENT_SLOTS_TTL_MS`) and shared with [`checkContentType`](#upload-options), so a page load and the uploads after it make one lookup, and concurrent calls share one that's in flight. Each call gets its own copy. If the lookup fails, it rejects with the SDK's error, so you choose the fallback. A failure isn't reused: the next call tries again.

The `attachmentReferences` handler always looks up afresh, and a successful lookup refreshes the shared copy.

### Options

| Option | Default | |
|---|---|---|
| `apiKey` | Required | Your Seclai API key |
| `agentId` | Required | The agent to run |
| `apiVersion` | `2026-11-19` | Dated API version. Must be `2026-10-16` or later. See [API versions](#api-versions) |
| `runTimeoutMs` | 11 minutes | How long a streaming run may take |
| `onEvent` | None | `(event, ctx)`: called with each run event before it is relayed. See [Run callbacks](#run-callbacks) |
| `onRunEnd` | None | `(outcome, ctx)`: called once per run with how it ended. See [Run callbacks](#run-callbacks) |
| `keepReadingAfterDisconnect` | `false` | Keep reading a run after the browser leaves, so `onRunEnd` gets its real outcome. See [Saving replies after a disconnect](#saving-replies-after-a-disconnect) |
| `context` | None | `(req)`: your per-request context, such as the signed-in user, passed to every hook. See [Access control](#access-control) |
| `authorizeRun` | None | `(req, body, ctx)`: refuse or rewrite a run. See [Access control](#access-control) |
| `authorizeUpload` | None | `(req, file, ctx, params)`: refuse an upload before it reaches Seclai. See [Upload params](#upload-params) |
| `authorizeDownload` | None | `(req, { runId, attachmentId }, ctx)`: return `true` to serve the file |
| `upload` | None | Size limit, content-type check and hook for `upload`, below |
| `logger` | None | `{ debug, info, warn, error }`, such as `console`: gets a line for each step of a run, upload and download. See [Logging](#logging) |

### API versions

The default is a dated version, not the SDK's `Latest`, so a newer `@seclai/sdk` doesn't change the API version the handlers send. `2026-11-19` differs from the earlier default, `2026-10-28`, in two ways the handlers' users can see:

- A run cancelled on Seclai ends with status `cancelled`, not `failed`. `onRunEnd` and `@seclai/react` report it as `cancelled`.
- A run of an agent whose definition doesn't validate is refused with a 409, and no run is created. Before, the run started and failed with the validation error. `run` passes the 409 and the API's message on to the browser.

Pass `apiVersion: "2026-10-28"` to keep the old behaviour.

### Upload options

```ts
const seclai = createSeclaiHandlers({
  apiKey: process.env.SECLAI_API_KEY!,
  agentId: process.env.SECLAI_AGENT_ID!,
  upload: {
    maxBytes: 4 * 1024 * 1024,
    checkContentType: true,
    async onUpload(file, result, req) {
      await saveCopy(result.id, file);
    },
  },
});
```

| Option | Default | |
|---|---|---|
| `maxBytes` | No limit | Largest file accepted, in bytes. A bigger one gets a 413 |
| `checkContentType` | `false` | Give a 415 to a file whose type none of the agent's attachment slots accepts |
| `onUpload(file, result, req, context, params)` | None | Called after a successful upload. Return a `Response` to replace the default JSON |

The size checks and the content-type check refuse a file before it reaches the API, and `onUpload` runs only after the API has accepted one. In order, `upload` checks the size, then calls [`authorizeUpload`](#access-control), then checks the content type, so a refused caller never triggers the slot lookup.

- **`maxBytes`** is checked against `content-length` first, so a request that declares an oversized body is refused before it's read. Without `content-length`, as with a chunked body, the bytes are counted as they stream and reading stops with a 413 once they pass the limit. Both checks allow 64 KB for the multipart envelope, and the file's own size is checked once the form is read.
- **`checkContentType`** reads the slots with `getAgentAttachmentReferences` and reuses them for 60 seconds, sharing them with [`getAttachmentReferences`](#attachment-references-on-the-server), so an edit to the agent's slots takes up to a minute to apply. A slot type is exact, like `application/pdf`, or a wildcard, like `image/*`. A slot with no types accepts every file. A file of unknown type isn't checked and goes on to the API, which decides: browsers send no type for `.md`, some `.csv` files or HEIC on Windows, and such a file arrives as `application/octet-stream`. An agent with no slots takes no typed files, so they all get a 415. If the lookup fails, the upload is refused with the error from the API, usually a 502, and the next upload tries again. Slots' `name_pattern` isn't checked here: the API checks it when the run starts. The slots are kept per `createSeclaiHandlers` instance, so where the handlers are created per request, as on Cloudflare Workers, every upload makes its own lookup.
- **`onUpload`** receives the `File`, the `{ id, status, filename, content_type, file_size }` the handler would return, the `Request`, whose body has already been read, and the app's [context](#access-control), the same value the access-control hooks get, and the [upload params](#upload-params). The context is resolved before the file is uploaded, so a `context` that refuses does so before the file reaches Seclai. Returning nothing keeps the default response. If it throws, the browser gets a 500 with a generic message. The file is already on Seclai by then.

### Upload params

Runnable example: [`custom-ui`](https://github.com/seclai/seclai-ui/tree/main/examples/custom-ui).

The browser can send a little app data with an upload, such as the session the file belongs to or its role, with `uploadFile`'s `params` option in `@seclai/react`. They arrive in the upload URL's query string, and `authorizeUpload` and `onUpload` get them parsed, as their last argument:

```ts
const seclai = createSeclaiHandlers({
  apiKey: process.env.SECLAI_API_KEY!,
  agentId: process.env.SECLAI_AGENT_ID!,
  context: async (req) => ({ user: await getUser(req) }),

  async authorizeUpload(req, file, { user }, { sessionId, kind }) {
    if (!sessionId || !(await db.sessionBelongsTo(sessionId, user.id))) return false;
    if (kind !== "headshot" && kind !== "style") return deny(400, "Unknown kind of upload.");
  },

  upload: {
    // Return your own record instead of the default JSON.
    async onUpload(file, result, req, { user }, { sessionId, kind }) {
      const record = await db.saveUpload({ userId: user.id, sessionId, kind, uploadId: result.id });
      return Response.json(record);
    },
  },
});
```

- **They come from the browser.** The handler doesn't check them and doesn't use them itself: validate them, and check that the user may use them, in `authorizeUpload`. `onUpload` gets the same values.
- **Strings only.** `params` is a `Record<string, string | undefined>`: a key the browser didn't send reads as `undefined`, and TypeScript makes you check for it. When a key is repeated, the last value wins. Without a query string it's an empty object, with no prototype. `authorizeUpload` and `onUpload` get the same object.
- **Visible.** They're in the URL, so they show up in server logs. Keep secrets out of them.

### Access control

Three hooks check requests against your own data before they reach the API. They apply to the individual handlers and to `handle`, and may be sync or async.

```ts
import { createSeclaiHandlers, deny } from "@seclai/handlers";

const seclai = createSeclaiHandlers({
  apiKey: process.env.SECLAI_API_KEY!,
  agentId: process.env.SECLAI_AGENT_ID!,

  // Runs once per hooked request, only when a hook needs it.
  async context(req) {
    const user = await getUser(req);
    if (!user) throw deny(401, "Sign in first.");
    return { user };
  },

  async authorizeRun(req, body, { user }) {
    if (body.sessionId && !(await db.sessionBelongsTo(body.sessionId, user.id))) {
      return deny(403, "That isn't your conversation.");
    }
    // Returning nothing runs the body as it is.
  },

  authorizeUpload: (req, file, { user }) => user.canUpload,

  async authorizeDownload(req, { runId }, { user }) {
    return db.runBelongsTo(runId, user.id);
  },
});
```

**Allowing and refusing**

| Hook | Allow | Refuse |
|---|---|---|
| `authorizeRun` | Return nothing or `true`, or a rewritten body to run instead | `false` (403), or a `Response` |
| `authorizeUpload` | Return nothing or `true` | `false` (403), or a `Response` |
| `authorizeDownload` | Return `true` | `false` (404), or a `Response`. Returning nothing also refuses, and logs a warning |

- **Any hook can refuse by throwing a `Response`**, or by returning one, so a check deep in your data layer can `throw deny(...)`. The `context` function can too, which refuses every hooked request at once.
- **`deny(status, message)`** builds the same `{ error, status }` JSON the handlers use for their own errors. `@seclai/react` shows the `error` text to the user.
- **`authorizeDownload` fails closed** because it guards stored files: anything but `true` or a `Response` is a 404, the same as a missing file, so a refusal doesn't confirm the file exists.
- **Rewrites.** `authorizeRun` gets the body after `run` has validated it. It may return a rewritten body, for example to add context to `input` or swap in server-side `uploadIds`. The rewrite is validated again.
- **Errors.** If a hook or `context` throws anything other than a `Response`, the browser gets a 500 with a generic message, and the error is logged, with `logger.error` if you set a [`logger`](#logging) and `console.error` otherwise. A rewrite that fails validation is also a logged 500, with the reason.

**Context your framework already has**

When your framework has already resolved the user, pass it with `withContext` instead of the `context` option. It returns the same handlers with that context bound, so they keep the `(req) => Response` shape:

```ts
// React Router: app/routes/api.seclai.$action.ts
const seclai = createSeclaiHandlers<{ userId: string }>({ apiKey, agentId, authorizeRun, authorizeDownload });

export const loader = ({ request, context }: Route.LoaderArgs) =>
  seclai.withContext({ userId: context.get(userContext).id }).handle(request);
export const action = loader;
```

The context's type is inferred from the `context` option, or set as the type parameter. Without a `context` option, a typed context is only reachable through `withContext`: TypeScript doesn't offer `seclai.handle` on its own, so a route can't call the hooks without the context. A context type that includes `undefined` keeps the plain handlers.

## The run stream

`run` relays the API's events unchanged, including `init`, `step_progress`, `stream_token`, `stream_end` and `done`, and sends a `: keepalive` comment every 15 seconds.

- If the API rejects a run up front (a file the agent doesn't accept, no credits), `run` returns a real HTTP error with `{ error, status }`, not a stream.
- If the stream fails after it has started, it ends with an `error` event carrying `{ error }`.
- By default, when the browser disconnects, the upstream connection closes. **A run that was sent may keep going on Seclai** and keep using credits.

## Run callbacks

Runnable example: [`saved-chat`](https://github.com/seclai/seclai-ui/tree/main/examples/saved-chat).

`onEvent` and `onRunEnd` let the server see each run, for example to store a chat's history without trusting the browser to report it. Both get a `ctx` of `{ body, request, context }`:

- `body` is the validated `run` request body, after any `authorizeRun` rewrite.
- `request` is the `Request` itself.
- `context` is the app's [context](#access-control), the same value the access-control hooks get, so a callback can save a reply for the signed-in user without working out who they are again.

`ctx` is the same object for every call in a run. The context is resolved once per request and before the run starts, so a `context` that refuses does so before any credits are used.

```ts
const seclai = createSeclaiHandlers({
  apiKey: process.env.SECLAI_API_KEY!,
  agentId: process.env.SECLAI_AGENT_ID!,
  async onRunEnd(outcome, { body }) {
    if (!body.sessionId) return;
    await db.messages.insert({
      sessionId: body.sessionId,
      role: "assistant",
      runId: outcome.runId,
      status: outcome.status,
      content: outcome.output,
      attachments: outcome.attachments,
      error: outcome.error,
    });
  },
});
```

**`onEvent(event, ctx)`** gets each event as `{ event, data }`, with `data` parsed from JSON, in order. Each call is awaited before its event is relayed. It also sees the `error` event the handler sends when the upstream connection fails. The one event it can miss is a first event the browser never received because it disconnected straight away; that event still counts toward the outcome.

**`onRunEnd(outcome, ctx)`** is called exactly once for each run, including one the API refuses before it streams (see below). For a run that streams, it is awaited before the final `done`, `error` or `timeout` event is relayed, so **whatever it stores is in place by the time the browser sees `done`**, and the browser can reload history right away. For `done`, `onEvent` runs first, then `onRunEnd`, then the event is relayed.

| `outcome` field | |
|---|---|
| `runId` | From `init` or `done`. `null` if the stream ended before either |
| `status` | `completed`, `failed` or `cancelled` |
| `reason` | Set when `status` is `cancelled`: `not-sent` when the browser left before the run was sent, so nothing reached Seclai; `stopped` when it left once the handler had started sending the run, so the run may have reached Seclai and may still finish there and be billed; `run-cancelled` when the run was cancelled on Seclai and is over |
| `output` | The run's output when it completed. Otherwise the text streamed in `stream_token` events so far |
| `attachments` | Files from `done`, as `{ id, name, mime }`. Fetch them with `download` |
| `error` | Why the run failed, or `null` |

| The run stream... | `status` | `error` |
|---|---|---|
| Sends `done` | `completed`, `failed` if the run failed, or `cancelled` if it was cancelled on Seclai | The last attempt's error, or `null` |
| Sends `error`, or the upstream connection fails | `failed` | The event's `error` |
| Sends `timeout`: the API stopped streaming before the run ended | `failed` | `Stopped waiting for the run. It may still finish on Seclai.` |
| Ends with none of these | `failed` | `The stream ended without a result.` |
| Is cancelled by the browser | `cancelled`, unless `keepReadingAfterDisconnect` is on | `null` |
| Is refused by the API before it streams, for example for no credits or a file the agent doesn't accept, or fails before its first event because the API can't be reached or `runTimeoutMs` runs out | `failed` | The `error` the browser gets in the error response |

`cancelled` means the browser left (`reason: "not-sent"` or `"stopped"`), or that the run was cancelled on Seclai (`reason: "run-cancelled"`). If the upstream connection fails or ends after the browser has left, that is reported as `cancelled` too, but a refusal from the API (an HTTP error status), or an `error` or `timeout` event, is still `failed`. If the browser leaves while a callback is handling `done`, `error` or `timeout`, that event's outcome is reported.

When the API refuses a run up front, or the run fails before its first event, `onRunEnd` is awaited before the handler returns the error response, so what it stores is in place by the time the browser sees the error. The outcome has `runId: null`, empty `output` and no `attachments`, and `onEvent` isn't called. After a timeout, the run may still have started and may still finish on Seclai, so the error says so: `Timed out waiting for the Seclai API. The run may still finish on Seclai.` If the browser left while the stream was connecting and the API hadn't refused the run, the outcome is `cancelled` instead, with `error: null`, unless `keepReadingAfterDisconnect` is on. If `onRunEnd` throws or rejects here, the error is logged like any other callback error (see below), and the browser still gets the original error response. A refusal from `authorizeRun`, `context` or the body check is your app's own decision, before the run is sent to the API, and doesn't call `onRunEnd`.

When `runTimeoutMs` runs out, the stream gets an `error` event, `Timed out waiting for the agent run to finish.`, not `timeout`. The time spent awaiting your callbacks counts against `runTimeoutMs`.

If `onEvent` or `onRunEnd` throws or rejects, the handler logs the error, with `logger.error` if you set a [`logger`](#logging) and `console.error` otherwise, closes the upstream, and ends the stream with `event: error` carrying `{ "error": "The server could not process the run." }`, in place of the event it was handling. If `onRunEnd` hadn't been called yet, it is called once with `status: "failed"`, unless the browser had already disconnected, in which case the outcome is `cancelled` (with `keepReadingAfterDisconnect` on, it is `failed` either way). A throw during a cancel is only logged. A callback that never settles holds up the stream, and a cancel waits for a callback still running, so put a timeout on slow writes.

### Saving replies after a disconnect

By default, when the browser leaves (it closes the tab, navigates to another chat, or aborts the request), the handler stops reading the run and `onRunEnd` reports `cancelled` with the text streamed so far. A run that was already sent may still finish on Seclai and be billed, and a chat agent's memory keeps its reply, so an app that saves replies ends up with a turn the agent remembers but the app never showed.

Set `keepReadingAfterDisconnect: true` to keep reading the run in the background instead:

```ts
const seclai = createSeclaiHandlers({
  apiKey, agentId,
  keepReadingAfterDisconnect: true,
  onRunEnd: (outcome, { body }) => db.saveReply(body.sessionId, outcome),
});
```

- **Callbacks.** The browser stops getting events, but `onEvent` still gets each one, and `onRunEnd` gets the run's real outcome with its output and files.
- **Outcomes.** A lost connection or a quiet end is reported as `failed`, since the browser leaving no longer stops the upstream, and `cancelled` means only that the run was cancelled on Seclai. A callback that throws during the background reading is `failed` too.
- **Unread responses.** The handler also watches the request's signal, so it reads on even when the framework drops the response unread after the browser aborts. React Router does this when the browser leaves before the response starts.
- **Limits.** Reading the upstream stops at `runTimeoutMs` at the latest, and stops at once if a callback throws. A callback that never settles isn't bounded by it, so put a timeout on slow writes.
- **Show the reply when the user comes back.** For example, reload the conversation when it ends with a message that has no reply yet.
- **Serverless platforms** may freeze or end the function when the response closes, which cuts the background reading short. Use it on long-running servers, or check your platform's background-work support, such as `waitUntil`.

The option only takes effect with `onEvent` or `onRunEnd` set.

## Logging

Pass a `logger` to see what the handlers saw: when the stream opened, which steps ran, when the first token arrived and how the run ended. Each method is called as `(message, fields)`, with short, stable messages and the ids, timings and counts in `fields`, so `console` works, and so do winston and consola. Without a `logger`, the handlers log nothing.

pino takes its arguments the other way round, `(fields, message)`, and would drop the fields, so wrap it:

```ts
const log = pino();
const logger = {
  debug: (m, f) => log.debug(f, m),
  info: (m, f) => log.info(f, m),
  warn: (m, f) => log.warn(f, m),
  error: (m, f) => log.error(f, m),
};
```

```ts
import { consoleLogger, createSeclaiHandlers } from "@seclai/handlers";

const seclai = createSeclaiHandlers({
  apiKey: process.env.SECLAI_API_KEY!,
  agentId: process.env.SECLAI_AGENT_ID!,
  logger: console,
  // Or drop the debug lines, and prefix each message with `[seclai]`:
  // logger: consoleLogger("info"),
});
```

A run with `logger: console` logs lines like these (debug lines left out, run ids shortened):

```
run starting { session_id: 'chat-42', uploads: 1, input_chars: 38 }
stream open { session_id: 'chat-42', ms: 412 }
run started { run_id: '3f2b8c1e-7a4d-4e9b-9c11-0d5e6f7a8b9c', session_id: 'chat-42' }
step { run_id: '3f2b8c1e-…', session_id: 'chat-42', step: 'Describe photo', message: 'started' }
first token { run_id: '3f2b8c1e-…', session_id: 'chat-42', ms: 2310 }
streaming { run_id: '3f2b8c1e-…', session_id: 'chat-42', tokens: 214, chars: 905, ms: 7318 }
run done { run_id: '3f2b8c1e-…', session_id: 'chat-42', status: 'completed', attachments: 2, tokens: 388, output_chars: 1622, ms: 11904 }
```

| Level | Lines |
|---|---|
| `info` | `run starting`, `stream open` (`ms` to the first event), `run started` (the `run_id` from `init`), `step` for each `step_progress` (once while the same step and message repeat), `first token`, `streaming` (every 5 seconds while tokens arrive), `run done`, `browser disconnected; the run continues on Seclai` (or, with `keepReadingAfterDisconnect`, `browser left; reading the rest of the run in the background`, and the run's end when it comes), `browser left while the run was connecting` and `browser left before the run was sent` (before the stream opened), `upload received`, `uploaded`, `download served`, `download cancelled` (the browser left before the API answered), and `run refused`, `upload refused` or `download refused` (with the `status`) when an [access-control hook](#access-control), `maxBytes` or `checkContentType` turns a request away |
| `warn` | `run failed` (a `done` with status `failed`), `stream ended without a result`, and a warning when a completed run streamed no tokens |
| `error` | `run rejected` (the API refused the run up front, with `status`, `upstream_status` and the API's `error`), `stream error` (with the real `cause` when the connection failed), `run timed out`, `run failed: a callback threw`, `upload failed`, `download failed`, callback errors from `onEvent` and `onRunEnd`, and errors from the access-control hooks, `context` and `onUpload` |
| `debug` | Every event, each token (its length, not its text) and each keepalive |

The line for how a run ended (`run done`, `run failed`, `stream error`, `run timed out`) is logged after `onEvent` and `onRunEnd` have handled it, so it matches the outcome they reported. If one of them throws while the browser is still connected, `run failed: a callback threw` is logged in its place. After a disconnect, the line reflects the outcome `onRunEnd` received (usually `browser disconnected`).

A completed run with no tokens usually means the agent's result step is `display_result` rather than `streaming_result`: the reply then arrives all at once in `done`, which looks like broken streaming.

`run rejected` and the other error lines carry the upstream status and message, which matters when the browser only sees a 502 (for a bad API key, say).

The lines never include the API key, the input text, or file contents. A logger that throws is ignored, so it can't break a run or an upload, and logging doesn't change what the browser receives.

`consoleLogger(level?, target?)` returns a logger that writes from `level` up (`debug`, `info`, `warn`, `error` or `silent`; default `info`) to `target` (default `console`), prefixing each message with `[seclai]`. Pass your own logger as `target` to add a level threshold to it.

## Limits to know before deploying

- **The endpoints have no auth by default.** Anyone who can reach them can run your agent on your credits. Use the [access-control hooks](#access-control) to check the caller, and put rate limiting in front of a public deployment. `attachment-references` has no hook, so guard that route yourself if the agent's accepted files are sensitive.
- **The API key is account-wide.** `download` checks that ids are well formed, but the API only checks that a run belongs to the account, not to this agent. Without [`authorizeDownload`](#access-control), anyone holding a run's id and a file's id from the same account could fetch that file. Run ids are random UUIDs, so they can't be guessed, but only your app knows which runs a caller may read.
- **Uploads pass through your function**, so your platform's body limit applies, not the API's 200 MB: about 4.5 MB on Vercel and 6 MB on Netlify. The API has no CORS, so the browser can't upload to it directly. Set `upload.maxBytes` below that limit so the browser gets a clear 413 instead of the platform's error, and `upload.checkContentType` to refuse files the agent can't use before they're sent on.
- **Your platform's function duration limit** may end a long run before `runTimeoutMs` does.

## Runtimes

The handlers need only Web APIs and a global `fetch`, so they are designed for Vercel, Netlify, Cloudflare Workers, Node 22.12+, Deno and Bun.

On Cloudflare Workers, the `nodejs_compat` flag isn't needed. Create the handlers inside your `fetch` handler, since that's where `env` holds your API key.

## License

MIT
