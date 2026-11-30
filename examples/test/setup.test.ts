// @vitest-environment node
// examples/setup/setup.mjs, with a stub client in place of the Seclai API.
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseEnv } from "node:util";
import { describe, expect, it } from "vitest";
// @ts-expect-error: a plain .mjs script, without type declarations.
import { EXAMPLES, readEnv, setEnv, setup } from "../setup/setup.mjs";

/** A copy of the examples folder's .env.example files, in a temp folder. */
function examplesDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "seclai-examples-"));
  const root = join(import.meta.dirname, "..");
  writeFileSync(join(dir, ".env.example"), readFileSync(join(root, ".env.example")));
  for (const name of Object.keys(EXAMPLES)) {
    mkdirSync(join(dir, name));
    writeFileSync(join(dir, name, ".env.example"), readFileSync(join(root, name, ".env.example")));
  }
  return dir;
}

/** An error shaped like the SDK's SeclaiAPIStatusError. */
const apiError = (statusCode: number) => Object.assign(new Error(`Request failed with status ${statusCode}`), { statusCode });

/** A stub of the SDK methods setup uses. Agents it creates are healthy unless told otherwise. */
function stubClient({ streams = true, sessionId = false, images = true } = {}) {
  const agents = new Map<string, { id: string; name: string; trigger_id: string; keys: { key: string }[]; body: any }>();
  const calls: string[] = [];
  let n = 0;
  return {
    calls,
    agents,
    async createMemoryBank(body: any) {
      calls.push(`createMemoryBank ${body.name}`);
      return { id: "bank-1" };
    },
    async deleteMemoryBank(id: string) {
      calls.push(`deleteMemoryBank ${id}`);
    },
    async createAgent(body: any) {
      const id = `agent-${++n}`;
      calls.push(`createAgent ${body.name}`);
      agents.set(id, { id, name: body.name, trigger_id: `trigger-${n}`, keys: sessionId ? [{ key: "session_id" }] : [], body });
      return { id };
    },
    async getAgent(id: string) {
      const agent = agents.get(id);
      if (!agent) throw apiError(404);
      return agent;
    },
    async getAgentAttachmentReferences() {
      return { accepted_attachments: images ? [{ name: "images", content_types: ["image/png"] }] : [] };
    },
    async getMetadataKeys(id: string) {
      return { metadata_keys: agents.get(id)!.keys };
    },
    async setMetadataKeys(id: string, _trigger: string, body: any) {
      calls.push(`setMetadataKeys ${id}`);
      agents.get(id)!.keys = body.metadata_keys;
      return body;
    },
    async getAgentDefinition() {
      return { definition: { child_steps: [{ step_type: "prompt_call", run_result: streams ? { stream: true } : {} }] } };
    },
  };
}

const quiet = () => {};

describe("setEnv and readEnv", () => {
  it("fills an empty line without touching the next one", () => {
    const dir = mkdtempSync(join(tmpdir(), "seclai-env-"));
    const file = join(dir, ".env");
    writeFileSync(file, "SECLAI_AGENT_ID_FORM=\nSECLAI_AGENT_ID_CHAT=\n");
    expect(setEnv(file, "SECLAI_AGENT_ID_FORM", "a")).toBe(true);
    expect(setEnv(file, "SECLAI_AGENT_ID_CHAT", "b")).toBe(true);
    expect(readFileSync(file, "utf8")).toBe("SECLAI_AGENT_ID_FORM=a\nSECLAI_AGENT_ID_CHAT=b\n");
  });

  it("reads `export` lines, quotes and inline comments as Node's parseEnv does", () => {
    const dir = mkdtempSync(join(tmpdir(), "seclai-env-"));
    const file = join(dir, ".env");
    writeFileSync(file, 'export A=one\nB="two # kept"\nC=three # dropped\nD= # paste here\nE=""\nF="six" # note\nG="" # paste\r\n');
    expect(readEnv(file)).toEqual(parseEnv(readFileSync(file, "utf8")));
    expect(readEnv(file)).toMatchObject({ A: "one", B: "two # kept", C: "three", D: "", E: "", F: "six", G: "" });
  });

  it("fills a key whose value is only a comment or empty quotes, and keeps CRLF", () => {
    const dir = mkdtempSync(join(tmpdir(), "seclai-env-"));
    const file = join(dir, ".env");
    writeFileSync(file, 'D= # paste here\r\nE=""\r\nexport F=set\r\n');
    expect(setEnv(file, "D", "d")).toBe(true);
    expect(setEnv(file, "E", "e")).toBe(true);
    expect(setEnv(file, "F", "f")).toBe(false);
    expect(readFileSync(file, "utf8")).toBe("D=d\r\nE=e\r\nexport F=set\r\n");
  });

  it("fills the last line of a key that appears twice, which is the one parseEnv reads", () => {
    const dir = mkdtempSync(join(tmpdir(), "seclai-env-"));
    const file = join(dir, ".env");
    writeFileSync(file, "K=old\nK=\n");
    expect(setEnv(file, "K", "new")).toBe(true);
    expect(readFileSync(file, "utf8")).toBe("K=old\nK=new\n");
    expect(readEnv(file)).toEqual({ K: "new" });
  });

  it("leaves a value that's already set", () => {
    const dir = mkdtempSync(join(tmpdir(), "seclai-env-"));
    const file = join(dir, ".env");
    writeFileSync(file, "SECLAI_AGENT_ID=mine\n");
    expect(setEnv(file, "SECLAI_AGENT_ID", "theirs")).toBe(false);
    expect(readEnv(file)).toEqual({ SECLAI_AGENT_ID: "mine" });
  });

  it("creates a missing file with only the key, leaving out the .env.example beside it", () => {
    const dir = mkdtempSync(join(tmpdir(), "seclai-env-"));
    writeFileSync(join(dir, ".env.example"), "# comment\nSECLAI_AGENT_ID=");
    expect(setEnv(join(dir, ".env"), "OTHER", "x")).toBe(true);
    expect(readFileSync(join(dir, ".env"), "utf8")).toBe("OTHER=x\n");
  });
});

describe("setup", () => {
  it("--create makes each agent once, declares session_id, and fills every example's .env", async () => {
    const dir = examplesDir();
    const client = stubClient();
    expect(await setup({ dir, create: true, client, log: quiet })).toBe(0);

    expect(client.calls.filter((c) => c.startsWith("createAgent"))).toEqual([
      "createAgent Seclai examples: text",
      "createAgent Seclai examples: chat",
      "createAgent Seclai examples: thumbnails",
    ]);
    expect(client.calls).toContain("createMemoryBank Seclai examples: chat memory");
    expect([...client.agents.values()].every((a) => a.keys.some((k) => k.key === "session_id"))).toBe(true);

    // The chat agent's memory steps use the bank it made, not the placeholder.
    const chat = [...client.agents.values()].find((a) => a.name === "Seclai examples: chat")!;
    expect(JSON.stringify(chat.body.agent_definition)).toContain("bank-1");
    expect(JSON.stringify(chat.body.agent_definition)).not.toContain("00000000-0000-4000-8000-00000000000b");

    const ids = Object.fromEntries([...client.agents.values()].map((a) => [a.name.split(": ")[1], a.id]));
    expect(readEnv(join(dir, "multi-agent", ".env"))).toEqual({ SECLAI_AGENT_ID_FORM: ids.text, SECLAI_AGENT_ID_CHAT: ids.chat });
    expect(readEnv(join(dir, "chat-files", ".env"))).toEqual({ SECLAI_AGENT_ID: ids.thumbnails });
    expect(readEnv(join(dir, "theming", ".env"))).toEqual({ SECLAI_AGENT_ID: ids.chat });
    expect(readEnv(join(dir, "basic", ".env"))).toEqual({ SECLAI_AGENT_ID: ids.text });
    expect(readEnv(join(dir, "saved-chat", ".env"))).toEqual({ SECLAI_AGENT_ID: ids.chat });
    expect(readEnv(join(dir, "custom-ui", ".env"))).toEqual({ SECLAI_AGENT_ID: ids.text });
  });

  it("run again, reuses the agents and creates none", async () => {
    const dir = examplesDir();
    const client = stubClient();
    await setup({ dir, create: true, client, log: quiet });
    const created = client.calls.length;
    expect(await setup({ dir, create: true, client, log: quiet })).toBe(0);
    expect(client.calls.slice(created).filter((c) => c.startsWith("create"))).toEqual([]);
  });

  it("without --create, creates no agent and writes no example's .env", async () => {
    const dir = examplesDir();
    const client = stubClient();
    const lines: string[] = [];
    expect(await setup({ dir, client, log: (m: string) => lines.push(m) })).toBeGreaterThan(0);
    expect(client.calls).toEqual([]);
    expect(Object.keys(EXAMPLES).some((name) => existsSync(join(dir, name, ".env")))).toBe(false);
    expect(lines.join("\n")).toContain("Run with --create");
  });

  it("reports a missing session_id without --create, and declares it with --create", async () => {
    const dir = examplesDir();
    const client = stubClient();
    await setup({ dir, create: true, client, log: quiet });
    for (const agent of client.agents.values()) agent.keys = [];
    expect(await setup({ dir, client, log: quiet })).toBeGreaterThan(0);
    expect(await setup({ dir, create: true, client, log: quiet })).toBe(0);
  });

  it("notes an agent that doesn't stream, without counting it as a problem", async () => {
    const dir = examplesDir();
    const lines: string[] = [];
    expect(await setup({ dir, create: true, client: stubClient({ streams: false }), log: (m: string) => lines.push(m) })).toBe(0);
    expect(lines.join("\n")).toContain("Doesn't stream");
  });

  it("checks each example's own agent, even when two examples of a kind name different ones", async () => {
    const dir = examplesDir();
    const client = stubClient();
    await setup({ dir, create: true, client, log: quiet });
    writeFileSync(join(dir, "custom-ui", ".env"), "SECLAI_AGENT_ID=deleted-agent\n");
    const lines: string[] = [];
    expect(await setup({ dir, client, log: (m: string) => lines.push(m) })).toBeGreaterThan(0);
    expect(lines.join("\n")).toContain("No agent with this id. Fix SECLAI_AGENT_ID in examples/custom-ui/.env");
  });

  it("--create doesn't copy an id of an agent that no longer exists into other examples", async () => {
    const dir = examplesDir();
    writeFileSync(join(dir, "basic", ".env"), "SECLAI_AGENT_ID=deleted-agent\n");
    const client = stubClient();
    await setup({ dir, create: true, client, log: quiet });
    expect(readEnv(join(dir, "custom-ui", ".env")).SECLAI_AGENT_ID).not.toBe("deleted-agent");
    expect(readEnv(join(dir, "multi-agent", ".env")).SECLAI_AGENT_ID_FORM).not.toBe("deleted-agent");
  });

  it("deletes the memory bank it made when creating the chat agent fails", async () => {
    const dir = examplesDir();
    const client = stubClient();
    const create = client.createAgent;
    client.createAgent = async (body: any) => {
      if (body.name === "Seclai examples: chat") throw apiError(422);
      return create(body);
    };
    expect(await setup({ dir, create: true, client, log: quiet })).toBeGreaterThan(0);
    expect(client.calls).toContain("deleteMemoryBank bank-1");
  });

  it("asks of an agent only what the examples using it need", async () => {
    const dir = examplesDir();
    // An agent of your own for custom-ui: takes images, has no chat, so no session_id.
    const client = stubClient({ sessionId: false });
    await setup({ dir, create: true, client, log: quiet });
    const custom = await client.createAgent({ name: "my form agent" });
    client.agents.get(custom.id)!.keys = [];
    writeFileSync(join(dir, "custom-ui", ".env"), `SECLAI_AGENT_ID=${custom.id}\n`);
    const lines: string[] = [];
    await setup({ dir, client, log: (m: string) => lines.push(m) });
    expect(lines.join("\n")).toContain("custom-ui: ready");
  });

  it("counts a slot with no content types as accepting images", async () => {
    const dir = examplesDir();
    const client = { ...stubClient(), getAgentAttachmentReferences: async () => ({ accepted_attachments: [{ name: "files", content_types: [] }] }) };
    expect(await setup({ dir, create: true, client, log: quiet })).toBe(0);
  });

  it("reports an agent without images for an example that uploads them", async () => {
    const dir = examplesDir();
    const lines: string[] = [];
    expect(await setup({ dir, create: true, client: stubClient({ images: false }), log: (m: string) => lines.push(m) })).toBeGreaterThan(0);
    expect(lines.join("\n")).toMatch(/doesn't accept images, which (custom-ui|chat-files)/);
    expect(lines.join("\n")).toContain("saved-chat: ready");
    // basic shares the text agent with custom-ui, but uploads nothing.
    expect(lines.join("\n")).toContain("basic: ready");
  });

  it("reads agent ids from examples/.env too, as Vite does", async () => {
    const dir = examplesDir();
    const client = stubClient();
    const text = await client.createAgent({ name: "shared text" });
    writeFileSync(join(dir, ".env"), `SECLAI_AGENT_ID_FORM=${text.id}\n`);
    expect(await setup({ dir, create: true, client, log: quiet })).toBe(0);
    // An empty line in multi-agent/.env would override the shared id for Vite.
    expect("SECLAI_AGENT_ID_FORM" in readEnv(join(dir, "multi-agent", ".env"))).toBe(false);
  });

  it("--create doesn't reuse an id for its kind when its agent has another name", async () => {
    const dir = examplesDir();
    const client = stubClient();
    // basic pointed at a chat agent, as its README suggests for chat with memory.
    const chat = await client.createAgent({ name: "Seclai examples: chat" });
    writeFileSync(join(dir, "basic", ".env"), `SECLAI_AGENT_ID=${chat.id}\n`);
    await setup({ dir, create: true, client, log: quiet });
    expect(readEnv(join(dir, "custom-ui", ".env")).SECLAI_AGENT_ID).not.toBe(chat.id);
  });

  it("finds streaming on a run_result that holds an object before stream", async () => {
    const dir = examplesDir();
    const client = {
      ...stubClient(),
      getAgentDefinition: async () => ({ definition: { child_steps: [{ run_result: { attachments: [{ from: "x" }], stream: true } }] } }),
    };
    const lines: string[] = [];
    await setup({ dir, create: true, client, log: (m: string) => lines.push(m) });
    expect(lines.join("\n")).not.toContain("Doesn't stream");
  });

  it("reports an empty SECLAI_API_KEY line in an example's .env, which hides the shared key", async () => {
    const dir = examplesDir();
    const client = stubClient();
    await setup({ dir, create: true, client, log: quiet });
    writeFileSync(join(dir, "theming", ".env"), readFileSync(join(dir, "theming", ".env"), "utf8") + "SECLAI_API_KEY=\n");
    const lines: string[] = [];
    expect(await setup({ dir, client, log: (m: string) => lines.push(m) })).toBeGreaterThan(0);
    expect(lines.join("\n")).toContain("empty SECLAI_API_KEY= line");
  });

  it("without a key, writes nothing and says how to add one", async () => {
    const dir = examplesDir();
    const saved = process.env.SECLAI_API_KEY;
    delete process.env.SECLAI_API_KEY;
    try {
      const lines: string[] = [];
      expect(await setup({ dir, log: (m: string) => lines.push(m) })).toBe(1);
      expect(existsSync(join(dir, ".env"))).toBe(false);
      expect(lines.join("\n")).toContain("cp examples/.env.example examples/.env");
    } finally {
      if (saved !== undefined) process.env.SECLAI_API_KEY = saved;
    }
  });

  it("explains a refused API key", async () => {
    const dir = examplesDir();
    writeFileSync(join(dir, "basic", ".env"), "SECLAI_AGENT_ID=agent-x\n");
    const client = { ...stubClient(), getAgent: async () => { throw apiError(401); } };
    const lines: string[] = [];
    expect(await setup({ dir, client, log: (m: string) => lines.push(m) })).toBeGreaterThan(0);
    expect(lines.join("\n")).toContain("refused the API key");
  });
});
