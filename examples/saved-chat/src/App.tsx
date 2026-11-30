import { AgentChat, type AgentChatTurn } from "@seclai/react";
import { useCallback, useEffect, useState } from "react";

const users = ["alice", "bob"];

interface ChatSummary {
  id: string;
  title: string;
}

/** The open chat: its id, and the turns to show when it opens. */
interface OpenChat {
  id: string;
  turns: AgentChatTurn[];
}

function signIn(user: string) {
  document.cookie = `user=${encodeURIComponent(user)}; path=/; SameSite=Lax`;
}

// The id is made up front, so the one the server saves under is the one the page passes.
const newChat = (): OpenChat => ({ id: crypto.randomUUID(), turns: [] });

export function App() {
  const [user, setUser] = useState(() => {
    signIn(users[0]);
    return users[0];
  });
  const [chats, setChats] = useState<ChatSummary[]>([]);
  const [open, setOpen] = useState(newChat);

  const refresh = useCallback(async () => {
    setChats(await (await fetch("/api/chats")).json());
  }, []);

  useEffect(() => {
    void refresh();
  }, [user, refresh]);

  async function openChat(id: string) {
    const response = await fetch(`/api/chats/${id}`);
    // On an error, such as a chat lost when server.ts reloads and empties its store, refresh the list.
    if (!response.ok) return refresh();
    const turns: AgentChatTurn[] = await response.json();
    setOpen({ id, turns });
  }

  function switchUser(next: string) {
    signIn(next);
    setUser(next);
    setOpen(newChat());
  }

  return (
    <main style={{ display: "flex", gap: "2rem", padding: "2rem 1rem", fontFamily: "system-ui" }}>
      <nav style={{ width: 200 }}>
        <label>
          Signed in as{" "}
          <select value={user} onChange={(e) => switchUser(e.target.value)}>
            {users.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </label>
        <p>
          <button onClick={() => setOpen(newChat())}>New chat</button>
        </p>
        <ul>
          {chats.map((chat) => (
            <li key={chat.id}>
              <button onClick={() => openChat(chat.id)} aria-current={chat.id === open.id}>
                {chat.title}
              </button>
            </li>
          ))}
        </ul>
      </nav>
      <section style={{ flex: 1, maxWidth: 720 }}>
        {/* A new `sessionId` switches the chat to `initialTurns`. The server saves each
            turn in `onRunEnd`, so here a finished turn only refreshes the list. */}
        <AgentChat sessionId={open.id} initialTurns={open.turns} onTurnComplete={refresh} />
      </section>
    </main>
  );
}
