// @vitest-environment node
// Runs each example's server.ts against a fake Seclai API, with Web Requests and no
// browser. Imports `@seclai/handlers`' built dist, so `pnpm build` comes first: locally
// these are skipped until it has run; in CI a missing build fails them instead.
import { existsSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { startUpstream, type UpstreamLog } from "./upstream.ts";

type App = { fetch(request: Request): Promise<Response> };

const built = existsSync(join(import.meta.dirname, "../../packages/handlers/dist/index.js"));
const AGENT = "11111111-1111-4111-8111-111111111111";
const FORM_AGENT = "22222222-2222-4222-8222-222222222222";
const CHAT_AGENT = "33333333-3333-4333-8333-333333333333";
const ORIGIN = "http://localhost";

let upstream: Awaited<ReturnType<typeof startUpstream>>;
let log: UpstreamLog;

/** Imports an example's server afresh, so it reads the environment as it is now. */
async function load(name: string): Promise<App> {
  vi.resetModules();
  return (await import(`../${name}/server.ts`)).default;
}

function get(path: string, cookie?: string): Request {
  return new Request(ORIGIN + path, { headers: cookie ? { cookie } : {} });
}

function post(path: string, body: unknown, { cookie, signal }: { cookie?: string; signal?: AbortSignal } = {}): Request {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (cookie) headers.cookie = cookie;
  return new Request(ORIGIN + path, { method: "POST", headers, body: JSON.stringify(body), signal });
}

/** The event names of a run stream, read to its end. */
async function events(response: Response): Promise<string[]> {
  return [...(await response.text()).matchAll(/^event: (.+)$/gm)].map((match) => match[1]);
}

/** Polls until `check` passes, for work that finishes after the response has. */
async function eventually(check: () => Promise<void>): Promise<void> {
  for (let i = 0; ; i++) {
    try {
      return await check();
    } catch (error) {
      if (i >= 50) throw error;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  }
}

describe.skipIf(!built && !process.env.CI)("the examples' servers", () => {
  beforeAll(async () => {
    upstream = await startUpstream();
    log = upstream.log;
    Object.assign(process.env, {
      SECLAI_API_URL: upstream.url,
      SECLAI_API_KEY: "test-key",
      SECLAI_AGENT_ID: AGENT,
      SECLAI_AGENT_ID_FORM: FORM_AGENT,
      SECLAI_AGENT_ID_CHAT: CHAT_AGENT,
    });
    // The examples log to the console; keep the test output to the results.
    for (const level of ["debug", "info", "warn", "error", "log"] as const) {
      vi.spyOn(console, level).mockImplementation(() => {});
    }
  });

  afterAll(async () => {
    vi.restoreAllMocks();
    await upstream?.close();
  });

  describe("basic", () => {
    it("streams a run from the agent", async () => {
      const app = await load("basic");
      const response = await app.fetch(post("/api/seclai/run", { input: "hi" }));
      expect(response.status).toBe(200);
      expect(await events(response)).toEqual(["init", "stream_token", "stream_token", "stream_token", "stream_token", "done"]);
      expect(log.runs.at(-1)).toMatchObject({ agentId: AGENT, body: { input: "hi" } });
    });

    it("passes the API's refusal on as an error, not a stream", async () => {
      const app = await load("basic");
      const response = await app.fetch(post("/api/seclai/run", { input: "refuse" }));
      expect(response.ok).toBe(false);
      expect(await response.json()).toHaveProperty("error");
    });

    it("answers an unknown action with 404", async () => {
      const app = await load("basic");
      expect((await app.fetch(get("/api/seclai/nope"))).status).toBe(404);
    });
  });

  describe("chat-files and theming", () => {
    it.each(["chat-files", "theming"])("%s streams a run from the agent", async (name) => {
      const app = await load(name);
      expect(await events(await app.fetch(post("/api/seclai/run", { input: "hi" })))).toContain("done");
      expect(log.runs.at(-1)).toMatchObject({ agentId: AGENT, body: { input: "hi" } });
    });
  });

  describe("multi-agent", () => {
    it("lists its agents for the page", async () => {
      const app = await load("multi-agent");
      expect(await (await app.fetch(get("/api/agents"))).json()).toEqual([
        { id: FORM_AGENT, mode: "form" },
        { id: CHAT_AGENT, mode: "chat" },
      ]);
    });

    it("runs the agent named in the path", async () => {
      const app = await load("multi-agent");
      for (const agentId of [FORM_AGENT, CHAT_AGENT]) {
        const response = await app.fetch(post(`/api/seclai/${agentId}/run`, { input: "hi" }));
        expect(await events(response)).toContain("done");
        expect(log.runs.at(-1)?.agentId).toBe(agentId);
      }
    });

    it("refuses an agent it doesn't list, and a path without an agent", async () => {
      const app = await load("multi-agent");
      const before = log.runs.length;
      expect((await app.fetch(post("/api/seclai/44444444-4444-4444-8444-444444444444/run", { input: "hi" }))).status).toBe(404);
      expect((await app.fetch(post("/api/seclai/run", { input: "hi" }))).status).toBe(404);
      expect(log.runs.length).toBe(before);
    });

    it("fails at load when an agent id is missing", async () => {
      const saved = process.env.SECLAI_AGENT_ID_CHAT;
      delete process.env.SECLAI_AGENT_ID_CHAT;
      try {
        await expect(load("multi-agent")).rejects.toThrow("SECLAI_AGENT_ID_CHAT");
      } finally {
        process.env.SECLAI_AGENT_ID_CHAT = saved;
      }
    });
  });

  describe("saved-chat", () => {
    const alice = "user=alice";
    const bob = "user=bob";
    let app: App;
    beforeAll(async () => {
      app = await load("saved-chat");
    });

    const turns = async (id: string, cookie = alice) => (await app.fetch(get(`/api/chats/${id}`, cookie))).json();

    it("refuses a request with no signed-in user", async () => {
      expect((await app.fetch(post("/api/seclai/run", { input: "hi", sessionId: "anon" }))).status).toBe(401);
      expect((await app.fetch(get("/api/chats"))).status).toBe(401);
    });

    it("refuses a run without a session id", async () => {
      expect((await app.fetch(post("/api/seclai/run", { input: "hi" }, { cookie: alice }))).status).toBe(400);
    });

    it("saves a turn for its user, and keeps it from others", async () => {
      await events(await app.fetch(post("/api/seclai/run", { input: "first", sessionId: "c1" }, { cookie: alice })));

      expect(await (await app.fetch(get("/api/chats", alice))).json()).toContainEqual({ id: "c1", title: "first" });
      expect(await turns("c1")).toMatchObject([{ input: "first", status: "completed", output: "Hello from first" }]);
      expect(log.runs.at(-1)?.body.metadata).toMatchObject({ session_id: "c1" });

      expect(await (await app.fetch(get("/api/chats", bob))).json()).toEqual([]);
      expect((await app.fetch(get("/api/chats/c1", bob))).status).toBe(404);
      expect((await app.fetch(post("/api/seclai/run", { input: "mine now", sessionId: "c1" }, { cookie: bob }))).status).toBe(403);
    });

    it("serves a run's files only to the user whose chat it is", async () => {
      await events(await app.fetch(post("/api/seclai/run", { input: "files", sessionId: "c2" }, { cookie: alice })));
      const [{ runId }] = await turns("c2");
      const path = `/api/seclai/download?runId=${runId}&attachmentId=55555555-5555-4555-8555-555555555555`;
      expect((await app.fetch(get(path, alice))).status).toBe(200);
      expect((await app.fetch(get(path, bob))).status).toBe(404);

      // Still refused once bob has runs of his own.
      await events(await app.fetch(post("/api/seclai/run", { input: "bob's", sessionId: "b1" }, { cookie: bob })));
      expect((await app.fetch(get(path, bob))).status).toBe(404);
    });

    it("saves a run the API refuses as a failed turn", async () => {
      expect((await app.fetch(post("/api/seclai/run", { input: "refuse", sessionId: "c3" }, { cookie: alice }))).ok).toBe(false);
      expect(await turns("c3")).toMatchObject([{ input: "refuse", status: "failed", runId: null }]);
    });

    it("saves a stopped run in full, in the order the runs were sent", async () => {
      // Start a slow run, read its first event, then leave, as Stop does.
      const stop = new AbortController();
      const slow = await app.fetch(post("/api/seclai/run", { input: "slow question", sessionId: "c4" }, { cookie: alice, signal: stop.signal }));
      await slow.body!.getReader().read();
      stop.abort();

      // The follow-up finishes before the stopped run does.
      await events(await app.fetch(post("/api/seclai/run", { input: "follow-up", sessionId: "c4" }, { cookie: alice })));

      await eventually(async () => {
        expect(await turns("c4")).toMatchObject([
          { input: "slow question", status: "completed", output: "Hello from slow question" },
          { input: "follow-up", status: "completed" },
        ]);
      });
    });
  });

  describe("custom-ui", () => {
    const upload = (query: string) => {
      const form = new FormData();
      form.set("file", new File(["hello"], "notes.txt", { type: "text/plain" }));
      return new Request(`${ORIGIN}/api/seclai/upload${query}`, { method: "POST", body: form });
    };

    it("uploads a file whose params say what it's for", async () => {
      const app = await load("custom-ui");
      const response = await app.fetch(upload("?kind=document"));
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({ filename: "notes.txt" });
      expect(log.uploads.at(-1)).toBe("notes.txt");
    });

    it("refuses an upload without a known kind, before it reaches Seclai", async () => {
      const app = await load("custom-ui");
      const before = log.uploads.length;
      expect((await app.fetch(upload(""))).status).toBe(400);
      expect((await app.fetch(upload("?kind=other"))).status).toBe(400);
      expect(log.uploads.length).toBe(before);
    });
  });
});
