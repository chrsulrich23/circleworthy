import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "./api";

export function NotificationBell() {
  const [unread, setUnread] = useState(0);
  useEffect(() => {
    let cancel = false;
    const load = () => {
      api<{ unread: number }>("/api/notifications")
        .then((data) => {
          if (!cancel) setUnread(data.unread);
        })
        .catch(() => undefined);
    };
    load();
    const timer = window.setInterval(load, 20000);
    return () => {
      cancel = true;
      window.clearInterval(timer);
    };
  }, []);
  return (
    <Link className="notify-bell" to="/notifications" data-testid="notification-bell" aria-label={unread ? `${unread} unread notifications` : "Notifications"}>
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M6 8a6 6 0 1 1 12 0c0 7 3 7 3 9H3c0-2 3-2 3-9" />
        <path d="M10 20a2 2 0 0 0 4 0" />
      </svg>
      {unread > 0 && (
        <span className="notify-badge" data-testid="notification-badge">
          {unread > 9 ? "9+" : unread}
        </span>
      )}
    </Link>
  );
}

export function noticeTone(message: string) {
  if (/vouch|recommend|shared/i.test(message)) return "trust";
  if (/request|asked|posted|replied/i.test(message)) return "ask";
  if (/confirm|finished|paid|review/i.test(message)) return "job";
  return "info";
}
