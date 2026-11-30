import { SeclaiAgent } from "@seclai/react";
import { useState } from "react";

export function App() {
  const [mode, setMode] = useState<"form" | "chat">("form");

  return (
    <main style={{ maxWidth: 720, margin: "2rem auto", padding: "0 1rem", fontFamily: "system-ui" }}>
      <h1>Seclai agent</h1>
      <p>
        <label>
          <input type="radio" checked={mode === "form"} onChange={() => setMode("form")} /> Form
        </label>{" "}
        <label>
          <input type="radio" checked={mode === "chat"} onChange={() => setMode("chat")} /> Chat
        </label>
      </p>
      {/* `key` gives each mode its own state. */}
      <SeclaiAgent key={mode} mode={mode} />
    </main>
  );
}
