import { createSeclaiHandlers, deny } from "@seclai/handlers";
import type { AgentChatTurn } from "@seclai/react";

// Your database. Here, memory: restarting the server, or editing this file, clears it.
interface Chat {
  id: string;
  userId: string;
  title: string;
  /** In the order they were sent. `seq` keeps that order when runs finish out of order. */
  turns: { seq: number; turn: AgentChatTurn }[];
}
const chats = new Map<string, Chat>();

// Each run's place in its chat, taken when it's sent. A run the user stopped can
// finish after the next one, since the server keeps reading it.
let nextSeq = 0;
const seqOf = new WeakMap<Request, number>();

// A stand-in for your sign-in: the page sets a `user` cookie.
function userOf(request: Request): string | null {
  const match = request.headers.get("cookie")?.match(/(?:^|;\s*)user=([^;]+)/);
  return match ? decodeURIComponent(match[1]) : null;
}

const seclai = createSeclaiHandlers({
  apiKey: process.env.SECLAI_API_KEY!,
  agentId: process.env.SECLAI_AGENT_ID!,
  logger: console,

  // Resolved at most once per request, and passed to each hook below.
  context(request) {
    const userId = userOf(request);
    if (!userId) throw deny(401, "Sign in first.");
    return { userId };
  },

  // A new session id starts a chat for this user. Someone else's is refused.
  authorizeRun(request, body, { userId }) {
    if (!body.sessionId) return deny(400, "Send a session id.");
    seqOf.set(request, nextSeq++);
    const chat = chats.get(body.sessionId);
    if (chat && chat.userId !== userId) return deny(403, "That isn't your chat.");
    if (!chat) {
      const title = body.input?.slice(0, 40) || "New chat";
      chats.set(body.sessionId, { id: body.sessionId, userId, title, turns: [] });
    }
  },

  // Only files from this user's own runs.
  authorizeDownload(request, { runId }, { userId }) {
    return [...chats.values()].some(
      (chat) => chat.userId === userId && chat.turns.some(({ turn }) => turn.runId === runId),
    );
  },

  // Saves each reply on the server, so a closed tab doesn't lose it. It's awaited
  // before the browser sees the end of the run, so a reload right after finds it.
  onRunEnd(outcome, { body, request }) {
    const chat = body.sessionId ? chats.get(body.sessionId) : undefined;
    if (!chat) return;
    const turn: AgentChatTurn = {
      input: body.input ?? "",
      output: outcome.output,
      attachments: outcome.attachments.map((attachment) => ({ ...attachment, bytes: null })),
      runId: outcome.runId,
      status: outcome.status,
      reason: outcome.reason,
      error: outcome.error,
    };
    const seq = seqOf.get(request) ?? nextSeq++;
    const after = chat.turns.findIndex((saved) => saved.seq > seq);
    chat.turns.splice(after < 0 ? chat.turns.length : after, 0, { seq, turn });
  },
  // Keep reading a run after the browser leaves, so `onRunEnd` saves the whole reply.
  keepReadingAfterDisconnect: true,
});

export default {
  async fetch(request: Request): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (pathname.startsWith("/api/seclai/")) return seclai.handle(request);

    // The app's own routes: the user's chats, and one chat's turns.
    const userId = userOf(request);
    if (!userId) return deny(401, "Sign in first.");
    if (pathname === "/api/chats") {
      const mine = [...chats.values()].filter((chat) => chat.userId === userId);
      return Response.json(mine.map(({ id, title }) => ({ id, title })));
    }
    const chat = chats.get(pathname.match(/^\/api\/chats\/([^/]+)$/)?.[1] ?? "");
    if (chat?.userId === userId) return Response.json(chat.turns.map(({ turn }) => turn));
    return deny(404, "Not found.");
  },
};
