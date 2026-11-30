// A stand-in for the Seclai API: enough of it for the examples' servers to run.
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

/** The runs and uploads the fake received. */
export interface UpstreamLog {
  runs: { agentId: string; body: { input?: string; metadata?: Record<string, unknown> } }[];
  uploads: string[];
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Starts the fake on a free port. A run whose input contains "refuse" gets a 402;
 * one containing "slow" streams a token every 100 ms; any other streams at once.
 */
export async function startUpstream(): Promise<{ url: string; log: UpstreamLog; close(): Promise<void> }> {
  const log: UpstreamLog = { runs: [], uploads: [] };
  let runs = 0;

  const server: Server = createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    const raw = Buffer.concat(chunks).toString("utf8");
    const path = new URL(req.url ?? "/", "http://upstream").pathname;
    const agentId = path.split("/")[2] ?? "";

    if (/^\/v2\/agent-runs\/[^/]+\/attachments\/[^/]+$/.test(path)) {
      res.writeHead(200, { "content-type": "text/plain" });
      res.end("bytes");
      return;
    }

    if (path.endsWith("/attachment-references")) {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ requires_uploads: true, accepted_attachments: [{ name: "files", min: 0, content_types: ["text/plain"] }] }));
      return;
    }

    if (path.endsWith("/upload-input")) {
      const name = raw.match(/filename="([^"]+)"/)?.[1] ?? "file";
      log.uploads.push(name);
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ id: `upload-${log.uploads.length}`, status: "ready", filename: name, content_type: "text/plain", file_size: 5 }));
      return;
    }

    if (path.endsWith("/runs/stream")) {
      const body = JSON.parse(raw || "{}");
      log.runs.push({ agentId, body });
      const input: string = body.input ?? "";
      if (input.includes("refuse")) {
        res.writeHead(402, { "content-type": "application/json" });
        res.end(JSON.stringify({ detail: "Not enough credits." }));
        return;
      }
      const runId = `00000000-0000-4000-8000-${String(++runs).padStart(12, "0")}`;
      const delay = input.includes("slow") ? 100 : 0;
      let closed = false;
      res.on("close", () => (closed = true));
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.write(`event: init\ndata: ${JSON.stringify({ run_id: runId })}\n\n`);
      const tokens = ["Hello", " from", " ", input];
      for (const token of tokens) {
        if (delay) await pause(delay);
        if (closed) return;
        res.write(`event: stream_token\ndata: ${JSON.stringify({ token })}\n\n`);
      }
      const done = { run_id: runId, status: "completed", output: tokens.join(""), attachments: [] };
      res.end(`event: done\ndata: ${JSON.stringify(done)}\n\n`);
      return;
    }

    res.writeHead(404, { "content-type": "application/json" });
    res.end(JSON.stringify({ detail: "Not found" }));
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}`,
    log,
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };
}
