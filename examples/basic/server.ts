import { createSeclaiHandlers } from "@seclai/handlers";

const seclai = createSeclaiHandlers({
  apiKey: process.env.SECLAI_API_KEY!,
  agentId: process.env.SECLAI_AGENT_ID!,
  upload: { maxBytes: 4 * 1024 * 1024, checkContentType: true },
  logger: console,
});

// A standard `fetch` handler. `@seclai/react` calls /api/seclai/<action> by default.
export default {
  fetch(request: Request): Promise<Response> {
    return seclai.handle(request);
  },
};
