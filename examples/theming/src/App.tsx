import { AgentChat, MarkdownContent, RunProgress } from "@seclai/react";
import { useState } from "react";
import "./themes.css";

const themes = ["light", "dark", "brand"] as const;
type Theme = (typeof themes)[number];

const sample = `## A sample reply

Some **bold** text, a [link](https://seclai.com) and \`inline code\`.

1. A numbered item
2. Another one

| Plan | Runs |
|---|---|
| Free | 100 |
`;

// RunProgress needs only these fields, so a plain object shows it without a run.
const progress = {
  status: "running" as const,
  steps: [
    { id: "1", name: "Read the input", message: "done" },
    { id: "2", name: "Write the reply", message: "started" },
  ],
  startedAt: Date.now(),
};

/** The theme from `?theme=`, so a link can open the page in it. */
function initialTheme(): Theme {
  const param = new URLSearchParams(location.search).get("theme");
  const theme = themes.find((name) => name === param) ?? "light";
  document.documentElement.dataset.theme = theme;
  return theme;
}

export function App() {
  const [theme, setTheme] = useState(initialTheme);

  function choose(next: Theme) {
    document.documentElement.dataset.theme = next;
    setTheme(next);
  }

  return (
    <main style={{ maxWidth: 720, margin: "0 auto", padding: "2rem 1rem" }}>
      <h1>Theming</h1>
      <p>
        {themes.map((name) => (
          <label key={name} style={{ marginInlineEnd: "1rem" }}>
            <input type="radio" checked={theme === name} onChange={() => choose(name)} /> {name}
          </label>
        ))}
      </p>

      <h2>Markdown</h2>
      <MarkdownContent content={sample} />

      <h2>Progress</h2>
      <RunProgress run={progress} message="A message next to the clock." />

      <h2>Chat</h2>
      <AgentChat />
    </main>
  );
}
