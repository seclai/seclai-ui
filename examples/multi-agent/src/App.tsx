import { SeclaiAgent, type AgentUiMode } from "@seclai/react";
import { useEffect, useState } from "react";

interface Agent {
  id: string;
  mode: AgentUiMode;
}

export function App() {
  const [agents, setAgents] = useState<Agent[] | null>(null);

  useEffect(() => {
    fetch("/api/agents")
      .then((response) => response.json())
      .then(setAgents);
  }, []);

  return (
    <main style={{ maxWidth: 720, margin: "2rem auto", padding: "0 1rem", fontFamily: "system-ui" }}>
      <h1>Two agents on one page</h1>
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
