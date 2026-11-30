import { SeclaiAgent, type AgentUiMode } from "@seclai/react";
import { useEffect, useState } from "react";

interface Agent {
  id: string;
  mode: AgentUiMode;
}

export function App() {
  const [agents, setAgents] = useState<Agent[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/agents")
      .then((response) => {
        if (!response.ok) throw new Error(`/api/agents failed with status ${response.status}. See the pnpm dev terminal.`);
        return response.json();
      })
      .then(setAgents, (e: Error) => setError(e.message));
  }, []);

  return (
    <main style={{ maxWidth: 720, margin: "2rem auto", padding: "0 1rem", fontFamily: "system-ui" }}>
      <h1>Two agents on one page</h1>
      {error && <p role="alert">{error}</p>}
      {agents?.map((agent) => (
        <section key={agent.id}>
          <h2>{agent.mode === "chat" ? "Chat" : "Form"}</h2>
          {/* Requests go to /api/seclai/<agentId>/<action>. */}
          <SeclaiAgent mode={agent.mode} agentId={agent.id} />
        </section>
      ))}
    </main>
  );
}
