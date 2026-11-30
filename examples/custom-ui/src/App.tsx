import {
  MarkdownContent,
  MediaGallery,
  RunProgress,
  createEndpoints,
  uploadFile,
  useAgentRun,
} from "@seclai/react";
import { math } from "@seclai/react/math";
import "katex/dist/katex.min.css";
import { useState, type FormEvent } from "react";

const endpoints = createEndpoints();
const extensions = [math()];

export function App() {
  const run = useAgentRun();
  const [input, setInput] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [kind, setKind] = useState("document");
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const running = run.status === "running";

  async function send(event: FormEvent) {
    event.preventDefault();
    if (uploading || running) return;
    setUploadError(null);
    setUploading(true);
    let uploadIds: string[];
    try {
      // `params` reach the server's `authorizeUpload` and `onUpload`.
      const uploads = await Promise.all(files.map((file) => uploadFile(endpoints, file, { params: { kind } })));
      uploadIds = uploads.map((upload) => upload.id);
    } catch (error) {
      setUploadError(error instanceof Error ? error.message : "The upload failed.");
      return;
    } finally {
      setUploading(false);
    }
    // Resolves with the final state, and doesn't reject: failures are in `run.error`.
    await run.start({ input: input.trim() || undefined, uploadIds: uploadIds.length ? uploadIds : undefined });
  }

  return (
    <main style={{ maxWidth: 720, margin: "2rem auto", padding: "0 1rem", fontFamily: "system-ui" }}>
      <h1>Your own UI</h1>
      <form onSubmit={send} style={{ display: "grid", gap: "0.5rem" }}>
        <textarea rows={3} value={input} onChange={(e) => setInput(e.target.value)} placeholder="Ask something" />
        <input type="file" multiple onChange={(e) => setFiles(Array.from(e.target.files ?? []))} />
        <label>
          The files are{" "}
          <select value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="document">documents to read</option>
            <option value="example">examples to follow</option>
          </select>
        </label>
        <div>
          <button type="submit" disabled={uploading || running || (!input.trim() && files.length === 0)}>
            Send
          </button>{" "}
          {running && (
            <button type="button" onClick={run.cancel}>
              Stop
            </button>
          )}
        </div>
      </form>

      {uploadError && <p role="alert">{uploadError}</p>}
      {run.error && <p role="alert">{run.error}</p>}

      {/* Steps and a clock until the reply starts streaming. */}
      {!run.text && <RunProgress run={run} />}
      <MarkdownContent content={run.text} streaming={running} extensions={extensions} />
      <MediaGallery attachments={run.attachments} />
    </main>
  );
}
