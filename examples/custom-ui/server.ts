import { createSeclaiHandlers, deny } from "@seclai/handlers";

// What the page may say a file is for. Upload params come from the browser, so check them.
const kinds = new Set(["document", "example"]);

const seclai = createSeclaiHandlers({
  apiKey: process.env.SECLAI_API_KEY!,
  agentId: process.env.SECLAI_AGENT_ID!,
  logger: console,
  upload: {
    maxBytes: 4 * 1024 * 1024,
    checkContentType: true,
    // Runs after Seclai has the file. Returning nothing keeps the default JSON.
    onUpload(file, result, request, context, { kind }) {
      console.log(`stored ${file.name} as ${result.id}, kind ${kind}`);
    },
  },
  // The params from `uploadFile`'s `params` option, parsed from the query string.
  authorizeUpload(request, file, context, { kind }) {
    if (!kind || !kinds.has(kind)) return deny(400, "Say what the file is for.");
  },
});

export default {
  fetch(request: Request): Promise<Response> {
    return seclai.handle(request);
  },
};
