import { createSeclaiHandlers, deny, type SeclaiHandlers } from "@seclai/handlers";

// The agents this app serves, and how the page shows each. The API key reaches
// every agent on the account, so the browser only gets to pick from this list.
const agents = [
  { id: process.env.SECLAI_AGENT_ID_FORM!, mode: "form" },
  { id: process.env.SECLAI_AGENT_ID_CHAT!, mode: "chat" },
] as const;
if (agents.some((agent) => !agent.id)) throw new Error("Set SECLAI_AGENT_ID_FORM and SECLAI_AGENT_ID_CHAT.");

// One instance per agent, so each keeps its own attachment-references cache.
const byAgent = new Map<string, SeclaiHandlers>();

function handlersFor(agentId: string): SeclaiHandlers {
  let seclai = byAgent.get(agentId);
  if (!seclai) {
    seclai = createSeclaiHandlers({ apiKey: process.env.SECLAI_API_KEY!, agentId, logger: console });
    byAgent.set(agentId, seclai);
  }
  return seclai;
}

export default {
  async fetch(request: Request): Promise<Response> {
    const path = new URL(request.url).pathname.replace(/\/+$/, "");
    if (path === "/api/agents") return Response.json(agents);

    // With an `agentId` prop, `@seclai/react` calls /api/seclai/<agentId>/<action>.
    // `handle` reads only <action>, so pick the agent's handlers here.
    const agentId = path.match(/^\/api\/seclai\/([^/]+)\/[^/]+$/)?.[1];
    if (!agentId || !agents.some((agent) => agent.id === agentId)) return deny(404, "Not found.");
    return handlersFor(agentId).handle(request);
  },
};
