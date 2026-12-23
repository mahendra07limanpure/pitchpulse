"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import type { Update, ChatMessage } from "@pitchpulse/shared";

function merge(previous: ChatMessage[], incoming: ChatMessage[]) {
  const byId = new Map([...previous, ...incoming].map((m) => [m.id, m]));
  return [...byId.values()]
    .sort(
      (a, b) =>
        b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id),
    )
    .slice(0, 50);
}
export function Chat({ status }: { status: string }) {
  const [messages, set] = useState<ChatMessage[]>([]),
    [history, note] = useState("Loading chat…"),
    [signed, login] = useState(false),
    [text, edit] = useState(""),
    [feedback, tell] = useState(""),
    [busy, wait] = useState(false);
  useEffect(() => {
    let current = true;
    function receive(e: Event) {
      const u = (e as CustomEvent<Update>).detail;
      if (u.type === "chat") set((old) => merge(old, [u.message]));
    }
    window.addEventListener("pitch-update", receive);
    fetch("/session/me")
      .then((r) => {
        if (current) login(r.ok);
      })
      .catch(() => {});
    fetch("/session/chat")
      .then(async (r) => {
        if (!r.ok) throw Error();
        const data = await r.json();
        if (current) {
          set((old) => merge(old, data.messages));
          note("");
        }
      })
      .catch(() => {
        if (current) note("Chat history unavailable.");
      });
    return () => {
      current = false;
      window.removeEventListener("pitch-update", receive);
    };
  }, [status]);
  async function send() {
    if (busy || !text.trim()) return;
    wait(true);
    tell("");
    try {
      const r = await fetch("/session/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      });
      const d = await r.json();
      if (r.status === 401) login(false);
      if (!r.ok) return tell(d.error?.message ?? "Unable to send.");
      set((old) => merge(old, [d.message]));
      edit("");
      tell("Sent");
    } catch {
      tell("Connection lost. Check chat before resending.");
    } finally {
      wait(false);
    }
  }
  return (
    <details className="feed panels">
      <summary>Fan chat · {status}</summary>
      <div>
        {signed ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void send();
            }}
          >
            <label htmlFor="chat">Your message</label>
            <input
              id="chat"
              required
              maxLength={300}
              value={text}
              disabled={busy}
              onChange={(e) => edit(e.target.value)}
            />
            <button disabled={busy || !text.trim()}>
              {busy ? "Checking…" : "Send"}
            </button>
          </form>
        ) : (
          <p>
            <Link href="/login">Log in</Link> to join the conversation.
          </p>
        )}
        <p role="status">{feedback}</p>
        <p>{history || (!messages.length ? "No messages yet." : "")}</p>
        <div
          className="conversation max-h-72 overflow-y-auto"
          tabIndex={0}
          role="region"
          aria-label="Newest messages first"
          aria-live="polite"
        >
          {messages.map((m) => (
            <p key={m.id}>
              <strong className="text-[#bafb56]">{m.name}</strong>{" "}
              <time className="text-xs text-slate-300" dateTime={m.createdAt}>
                {new Date(m.createdAt).toLocaleTimeString()}
              </time>
              <br />
              {m.text}
            </p>
          ))}
        </div>
      </div>
    </details>
  );
}
