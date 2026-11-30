#!/usr/bin/env node
// Checks, and with --create sets up, the Seclai agents the examples run against.
//
//   node examples/setup/setup.mjs            # check every example, change nothing
//   node examples/setup/setup.mjs --create   # create the missing agents, declare session_id,
//                                            # and write their ids to each example's .env
//
// It reads the API key from your shell, or else examples/.env. It never overwrites a value an
// example's .env already has, so running it again reuses the agents it made.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseEnv } from "node:util";
import { Seclai } from "@seclai/sdk";

const here = dirname(fileURLToPath(import.meta.url));

/** The agents setup creates. `definition` agents are made from the files in agents/. */
export const AGENTS = {
  text: { name: "Seclai examples: text", definition: "text.json" },
  chat: { name: "Seclai examples: chat", definition: "chat.json", memoryBank: "Seclai examples: chat memory" },
  thumbnails: { name: "Seclai examples: thumbnails", template: "youtube_thumbnail_chat" },
};

/**
 * Each example's variables: the agent setup creates for it, and what the page needs of
 * whichever agent it points at. `chat` is a page that sends a session id, `images` one that
 * uploads images.
 *
 * @type {Record<string, Record<string, { agent: keyof typeof AGENTS, chat?: boolean, images?: boolean }>>}
 */
export const EXAMPLES = {
  basic: { SECLAI_AGENT_ID: { agent: "text", chat: true } },
  "multi-agent": { SECLAI_AGENT_ID_FORM: { agent: "text" }, SECLAI_AGENT_ID_CHAT: { agent: "chat", chat: true } },
  "saved-chat": { SECLAI_AGENT_ID: { agent: "chat", chat: true } },
  "chat-files": { SECLAI_AGENT_ID: { agent: "thumbnails", chat: true, images: true } },
  "custom-ui": { SECLAI_AGENT_ID: { agent: "text", images: true } },
  theming: { SECLAI_AGENT_ID: { agent: "chat", chat: true } },
};

// The placeholder memory bank id in agents/chat.json, replaced by the real one on create.
const BANK_PLACEHOLDER = "00000000-0000-4000-8000-00000000000b";

/** A key's lines in a .env file. */
const LINE = /^[ \t]*(?:export[ \t]+)?([A-Za-z_][A-Za-z0-9_]*)[ \t]*=/;

/** Reads a .env file with Node's parseEnv, which Vite uses too. A missing file reads as empty. */
export function readEnv(file) {
  return existsSync(file) ? { ...parseEnv(readFileSync(file, "utf8")) } : {};
}

/**
 * Sets `key` in a .env file, creating the file if it's missing. If the key's last line has no
 * value, it's filled in; otherwise nothing is written. A key with no line is appended. Returns
 * whether it wrote.
 */
export function setEnv(file, key, value) {
  const text = existsSync(file) ? readFileSync(file, "utf8") : "";
  const lines = text.split("\n");
  // The last line for the key: where a key repeats, the last value wins.
  const at = lines.findLastIndex((line) => line.replace(/\r$/, "").match(LINE)?.[1] === key);
  if (at >= 0) {
    if (Object.values(parseEnv(lines[at].replace(/\r$/, ""))).some((v) => v !== "")) return false;
    lines[at] = `${key}=${value}${lines[at].endsWith("\r") ? "\r" : ""}`;
    writeFileSync(file, lines.join("\n"));
    return true;
  }
  writeFileSync(file, `${text}${text && !text.endsWith("\n") ? "\n" : ""}${key}=${value}\n`);
  return true;
}

/** The HTTP status of an error from the SDK, which calls it `statusCode`. */
const statusOf = (error) => error?.statusCode ?? error?.status;

function errorText(error) {
  if (statusOf(error) === 401 || statusOf(error) === 403) {
    return "The Seclai API refused the API key. Check SECLAI_API_KEY in examples/.env, or in your shell, where it takes precedence.";
  }
  return error instanceof Error ? error.message : String(error);
}

/**
 * Runs the check, and with `create`, the setup. `dir` is the examples folder. Returns the
 * number of problems left, so 0 means every example is ready. Without `create` it writes
 * nothing and creates nothing.
 *
 * @param {{ dir?: string, create?: boolean, log?: (message: string) => void, client?: Seclai }} [options]
 */
export async function setup({ dir = join(here, ".."), create = false, log = console.log, client } = {}) {
  const ok = (msg) => log(`  ✓ ${msg}`);
  const bad = (msg) => log(`  ✗ ${msg}`);
  const note = (msg) => log(`  · ${msg}`);
  let problems = 0;

  if (!client) {
    const apiKey = process.env.SECLAI_API_KEY || readEnv(join(dir, ".env")).SECLAI_API_KEY;
    if (!apiKey) {
      log(
        "SECLAI_API_KEY isn't set.\n\n" +
          "  1. Sign in at https://seclai.com and open API Keys in the sidebar.\n" +
          "  2. Click Create API key. It's shown once.\n" +
          "  3. Run: cp examples/.env.example examples/.env\n" +
          "  4. Paste the key into examples/.env after SECLAI_API_KEY=, then run this again.\n",
      );
      return 1;
    }
    client = new Seclai({ apiKey });
  }

  // Every variable of every example, with the id its .env holds, if any.
  const shared = readEnv(join(dir, ".env"));
  const entries = Object.entries(EXAMPLES).flatMap(([example, vars]) => {
    const file = join(dir, example, ".env");
    const env = { ...shared, ...readEnv(file) };
    return Object.entries(vars).map(([key, need]) => ({ example, key, file, ...need, id: env[key] || "" }));
  });

  async function createAgent(kind) {
    const spec = AGENTS[kind];
    if (spec.template) {
      const agent = await client.createAgent({ name: spec.name, agent_template: spec.template, create_missing_resources: true });
      ok(`Created "${spec.name}" (${agent.id}) from the gallery`);
      for (const [kind, id] of Object.entries(agent.created_resources ?? {})) note(`Created with it: ${kind} ${id}`);
      return agent.id;
    }
    let raw = readFileSync(join(here, "agents", spec.definition), "utf8");
    if (spec.memoryBank) {
      const bank = await client.createMemoryBank({ name: spec.memoryBank, type: "conversation" });
      ok(`Created the memory bank "${spec.memoryBank}" (${bank.id})`);
      raw = raw.replaceAll(BANK_PLACEHOLDER, bank.id);
      try {
        const agent = await client.createAgent({ name: spec.name, trigger_type: "dynamic_input", agent_definition: JSON.parse(raw) });
        ok(`Created "${spec.name}" (${agent.id})`);
        return agent.id;
      } catch (error) {
        await client.deleteMemoryBank(bank.id).catch(() => {});
        throw error;
      }
    }
    const agent = await client.createAgent({ name: spec.name, trigger_type: "dynamic_input", agent_definition: JSON.parse(raw) });
    ok(`Created "${spec.name}" (${agent.id})`);
    return agent.id;
  }

  // ── Create, and fill in the examples' .env files ─────────────────────────
  if (create && entries.some((e) => !e.id)) {
    log("\nCreating");
    // An id an example already has fills the unset ids of its kind when its agent has the name
    // setup gives that kind.
    const byKind = {};
    try {
      for (const e of entries) {
        if (!e.id || byKind[e.agent]) continue;
        const agent = await client.getAgent(e.id).catch((error) => {
          if (statusOf(error) === 404) return null;
          throw error;
        });
        if (agent?.name === AGENTS[e.agent].name) byKind[e.agent] = e.id;
      }
      for (const e of entries) {
        if (e.id) continue;
        byKind[e.agent] ??= await createAgent(e.agent);
        if (setEnv(e.file, e.key, byKind[e.agent])) {
          e.id = byKind[e.agent];
          ok(`Wrote ${e.key} to examples/${e.example}/.env`);
        } else bad(`Couldn't write ${e.key} to examples/${e.example}/.env. Set it to ${byKind[e.agent]} yourself.`);
      }
    } catch (error) {
      bad(errorText(error));
      return problems + 1;
    }
  }

  // ── Check each agent the examples point at, for what those examples need ─
  // Per agent: whether its checks ran without an error, and whether it passed the image and chat checks.
  const health = {};
  for (const id of new Set(entries.map((e) => e.id).filter(Boolean))) {
    const users = entries.filter((e) => e.id === id);
    const h = (health[id] = { ran: true, images: true, chat: true });
    try {
      const agent = await client.getAgent(id);
      log(`\n"${agent.name}" (${id}), for ${[...new Set(users.map((e) => e.example))].join(", ")}`);

      const imagesFor = users.filter((e) => e.images).map((e) => e.example);
      if (imagesFor.length) {
        const refs = await client.getAgentAttachmentReferences(id);
        // A slot with no content types accepts any file.
        const accepts = (refs.accepted_attachments ?? []).some((slot) => !slot.content_types?.length || slot.content_types.some((t) => t.startsWith("image/")));
        if (accepts) ok("Accepts images");
        else {
          bad(`Its trigger doesn't accept images, which ${imagesFor.join(" and ")} ${imagesFor.length > 1 ? "upload" : "uploads"}.`);
          h.images = false;
          problems++;
        }
      }

      const chatFor = users.filter((e) => e.chat).map((e) => e.example);
      if (chatFor.length) {
        const keys = (await client.getMetadataKeys(id, agent.trigger_id)).metadata_keys ?? [];
        if (keys.some((k) => k.key === "session_id")) ok("Declares the session_id metadata key");
        else if (create) {
          await client.setMetadataKeys(id, agent.trigger_id, {
            metadata_keys: [...keys, { key: "session_id", origin: "custom", required: false }],
          });
          ok("Declared the session_id metadata key");
        } else {
          bad(`Doesn't declare the session_id metadata key, which the chat in ${chatFor.join(" and ")} sends. Run with --create to declare it.`);
          h.chat = false;
          problems++;
        }
      }

      let streams = false;
      JSON.stringify((await client.getAgentDefinition(id)).definition ?? {}, (key, value) => {
        if (key === "run_result" && value?.stream === true) streams = true;
        return value;
      });
      if (streams) ok("Streams its reply");
      else note("Doesn't stream: its reply arrives all at once, when the run ends.");
    } catch (error) {
      log(`\nAgent ${id}, for ${[...new Set(users.map((e) => e.example))].join(", ")}`);
      bad(statusOf(error) === 404 ? `No agent with this id. Fix ${users.map((e) => `${e.key} in examples/${e.example}/.env`).join(" and ")}.` : errorText(error));
      h.ran = false;
      problems++;
      if (statusOf(error) === 401 || statusOf(error) === 403) return problems;
    }
  }

  // ── Examples ─────────────────────────────────────────────────────────────
  log("\nExamples");
  for (const example of Object.keys(EXAMPLES)) {
    const mine = entries.filter((e) => e.example === example);
    const unset = mine.filter((e) => !e.id).map((e) => e.key);
    const own = readEnv(join(dir, example, ".env"));
    if ("SECLAI_API_KEY" in own && !own.SECLAI_API_KEY) {
      bad(`${example}: examples/${example}/.env has an empty SECLAI_API_KEY= line, which hides the key in examples/.env. Delete that line.`);
      problems++;
    } else if (unset.length) {
      bad(`${example}: ${unset.join(" and ")} not set in examples/${example}/.env. Run with --create to set it up.`);
      problems++;
    } else if (mine.every((e) => health[e.id].ran && (!e.images || health[e.id].images) && (!e.chat || health[e.id].chat))) ok(`${example}: ready. Run it with: cd examples/${example} && pnpm dev`);
    else bad(`${example}: an agent it uses has a problem, above`);
  }

  log(problems ? `\n${problems} problem${problems === 1 ? "" : "s"} found. Each ✗ line says what to fix.` : "\nEvery example is ready.");
  return problems;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const create = process.argv.includes("--create");
  process.exitCode = (await setup({ create })) ? 1 : 0;
}
