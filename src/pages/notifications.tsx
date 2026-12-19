import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { noticeTone } from "../notify";
import { ErrorNote, messageOf, useTitle } from "../ui";

type Notice = { id: string; message: string; href: string | null; createdAt: string; readAt: string | null };

export function NotificationsPage() {
  useTitle("Notifications");
  const [items, setItems] = useState<Notice[]>([]);
  const [error, setError] = useState<string | null>(null);

  function load() {
    api<{ items: Notice[] }>("/api/notifications")
      .then((data) => setItems(data.items))
      .catch((err) => setError(messageOf(err)));
  }

  useEffect(load, []);

  return (
    <div className="stack-lg" data-testid="notification-center">
      <header className="page-head">
        <h1>Notifications</h1>
        <p className="muted">Asks, vouches, and job updates from your circles.</p>
      </header>
      <button
        className="btn btn-ghost"
        type="button"
        onClick={async () => {
          await api("/api/notifications/read", { method: "POST", body: {} });
          load();
        }}
      >
        Mark all read
      </button>
      <ErrorNote error={error} />
      {items.length === 0 && <p className="muted">Nothing new yet.</p>}
      <div className="stack">
        {items.map((item) => {
          const tone = noticeTone(item.message);
          const className = `notice-alert notice-${tone}${item.readAt ? "" : " unread"}`;
          const body = (
            <>
              <strong>{item.message}</strong>
              <span className="muted small">{item.readAt ? "Read" : "New"}</span>
            </>
          );
          return item.href ? (
            <Link
              key={item.id}
              className={className}
              to={item.href}
              data-testid="notification-item"
              onClick={() => {
                void api("/api/notifications/read", { method: "POST", body: { id: item.id } });
              }}
            >
              {body}
            </Link>
          ) : (
            <article key={item.id} className={className} data-testid="notification-item">
              {body}
            </article>
          );
        })}
      </div>
    </div>
  );
}
