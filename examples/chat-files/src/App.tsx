import { AgentChat, type AgentChatMessage } from "@seclai/react";

// Each button tags the files it adds. Dropped and pasted files have no tag.
const attachButtons = [
  { label: "+ Headshot", tag: "headshot" },
  { label: "+ Style reference", tag: "style" },
];

// Tells the agent which file is which. The transcript keeps what the user typed.
function describeFiles({ input, files }: AgentChatMessage): string {
  const lines = files.map((file, i) => `Image ${i + 1} (${file.name}) is the ${file.tag ?? "image"}.`);
  return [...lines, input].join("\n");
}

export function App() {
  return (
    <main style={{ maxWidth: 720, margin: "2rem auto", padding: "0 1rem", fontFamily: "system-ui" }}>
      <h1>Chat with files</h1>
      <p>Attach a headshot and a style reference, or drop or paste images on the message box.</p>
      <AgentChat attachButtons={attachButtons} onBeforeSend={describeFiles} />
    </main>
  );
}
