import { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../api";
import { BrandLockup, PrivacyPromise } from "../ui";
import { useAuth } from "../auth";
import type { ClubSummary } from "../types";

const cards = [
  {
    kicker: "Circles",
    title: "A circle is people you already know",
    body: "Neighbors, school or sports parents, a church group, friends, or family. Everyone in your circle shares the lawn crews, pool techs, and other pros they trust, plus sitters. It stays private to the people you invite.",
  },
  {
    kicker: "Shout-outs",
    title: "Pass along someone you love",
    body: "A short note is enough: Maya watched the kids Saturday and was amazing. When someone in your circle has paid a pro, you can see that, and you can vouch in your own words.",
  },
  {
    kicker: "Overlap",
    title: "Be in every circle you have in real life",
    body: "Share a pro from one circle into another. Those circles overlap into a bigger trusted network, and great pros get referred again and again.",
  },
  {
    kicker: "Booking",
    title: "Pick a time that works for both of you",
    body: "Pick a service, pick a pro, and request a time. You and your pro agree on when to meet or start the work, and message each other in the app if anything changes.",
  },
];

export function Walkthrough({ onClose }: { onClose?: () => void }) {
  const track = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const { refresh, user } = useAuth();
  const provider = user?.role === "sitter";
  const [index, setIndex] = useState(0);
  const [busy, setBusy] = useState(false);

  function scrollTo(next: number) {
    const clamped = Math.max(0, Math.min(cards.length - 1, next));
    setIndex(clamped);
    track.current?.children[clamped]?.scrollIntoView({ behavior: "smooth", inline: "start", block: "nearest" });
  }

  async function finish(invite: boolean) {
    setBusy(true);
    try {
      await api("/api/me/onboarding", { body: { seen: true } });
      await refresh();
    } catch {
      /* the tour can still close */
    }
    if (provider && !onClose) {
      navigate("/service-area");
      return;
    }
    if (invite) {
      if (provider) {
        if (onClose) onClose();
        else navigate("/home");
        return;
      }
      const data = await api<{ clubs: ClubSummary[] }>("/api/clubs").catch(() => ({ clubs: [] as ClubSummary[] }));
      const club = data.clubs[0];
      navigate(club ? `/clubs/${club.id}/invite` : "/clubs/new");
    } else if (onClose) onClose();
    else navigate("/home");
  }

  return (
    <div className="tour" data-testid="walkthrough">
      <div className="spread">
        <BrandLockup size={28} />
        <button className="btn btn-ghost" type="button" disabled={busy} onClick={() => finish(false)}>Skip</button>
      </div>
      <p className="kicker">How it works</p>
      <PrivacyPromise variant="compact" />
      <div
        className="tour-track"
        ref={track}
        onScroll={(event) => {
          const width = event.currentTarget.clientWidth || 1;
          setIndex(Math.round(event.currentTarget.scrollLeft / width));
        }}
      >
        {cards.map((card) => (
          <article key={card.title} className="tour-card card">
            <p className="kicker">{card.kicker}</p>
            <h2>{card.title}</h2>
            <p>{card.body}</p>
          </article>
        ))}
      </div>
      <div className="tour-dots" aria-hidden="true">
        {cards.map((card, dot) => (
          <button key={card.title} type="button" className={dot === index ? "on" : ""} onClick={() => scrollTo(dot)} />
        ))}
      </div>
      {index < cards.length - 1 ? (
        <button className="btn btn-primary btn-block" type="button" onClick={() => scrollTo(index + 1)}>Next</button>
      ) : (
        <button className="btn btn-clay btn-block" type="button" disabled={busy} onClick={() => finish(!provider)}>
          {provider ? "See your jobs" : "Invite a friend"}
        </button>
      )}
    </div>
  );
}

export function HelpPage() {
  const navigate = useNavigate();
  return <Walkthrough onClose={() => navigate("/home")} />;
}
