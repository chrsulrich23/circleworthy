import { useEffect, useState, type FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../api";
import { RecommendPro } from "./club";
import { Avatar, ErrorNote, messageOf, useTitle } from "../ui";

type PostPayload = {
  club: { id: string; name: string };
  post: {
    id: string;
    body: string;
    kind: "ask" | "note";
    category: string | null;
    categoryName: string | null;
    author: { id: string | null; name: string; photoUrl: string | null };
    recommendations: { id: string; providerId: string | null; name: string; phone: string | null; by: string }[];
    comments: { id: string; body: string; author: { name: string; photoUrl: string | null } }[];
  };
  providers: { id: string; name: string; category?: string | null }[];
};

export function PostPage() {
  const { id = "", postId = "" } = useParams();
  const [data, setData] = useState<PostPayload | null>(null);
  const [reply, setReply] = useState("");
  const [error, setError] = useState<string | null>(null);
  useTitle(data?.club.name || "Post");

  function load() {
    api<PostPayload>(`/api/clubs/${id}/posts/${postId}`)
      .then(setData)
      .catch((err) => setError(messageOf(err)));
  }
  useEffect(load, [id, postId]);

  async function send(event: FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      await api(`/api/clubs/${id}/posts/${postId}/comments`, { body: { body: reply } });
      setReply("");
      load();
    } catch (err) {
      setError(messageOf(err));
    }
  }

  if (!data) {
    return (
      <div className="stack" style={{ padding: 16 }}>
        {error ? <ErrorNote error={error} /> : <p className="muted">Loading the post…</p>}
        <Link to="/home">Home</Link>
      </div>
    );
  }

  return (
    <div className="stack-lg" data-testid="post-detail">
      <header className="page-head">
        <Link className="back" to={`/clubs/${id}`}>Circle</Link>
        <p className="kicker">{data.club.name}</p>
        <h1>{data.post.kind === "ask" ? "Ask from the circle" : "Circle post"}</h1>
      </header>
      <article className="card stack" style={{ padding: 16 }}>
        <div className="row">
          <Avatar name={data.post.author.name} src={data.post.author.photoUrl} size={40} />
          <strong>{data.post.author.name}</strong>
        </div>
        {data.post.categoryName && <span className="pill pill-neutral">{data.post.categoryName}</span>}
        <p>{data.post.body}</p>
        {data.post.recommendations.map((rec) => (
          <p key={rec.id} className="notice">
            {rec.by} recommends {rec.providerId ? <Link to={`/sitters/${rec.providerId}`}>{rec.name}</Link> : rec.name}
            {rec.phone ? ` · ${rec.phone}` : ""}
          </p>
        ))}
        {data.post.kind === "ask" && (
          <RecommendPro
            clubId={id}
            postId={postId}
            pros={data.providers.filter((pro) => !data.post.categoryName || data.post.categoryName === "Other" || !pro.category || pro.category === data.post.category)}
            onDone={load}
          />
        )}
      </article>
      <section className="stack">
        <h2>Replies</h2>
        {data.post.comments.map((comment) => (
          <article key={comment.id} className="card stack" style={{ padding: 12 }} data-testid="post-comment">
            <strong>{comment.author.name}</strong>
            <p>{comment.body}</p>
          </article>
        ))}
        {data.post.comments.length === 0 && <p className="muted">No replies yet.</p>}
        <form className="stack" onSubmit={send}>
          <label className="field">
            <span>Reply or respond</span>
            <textarea value={reply} onChange={(event) => setReply(event.target.value)} required placeholder="Share a name, a question, or a note." />
          </label>
          <button className="btn btn-primary">Send reply</button>
        </form>
      </section>
      <ErrorNote error={error} />
    </div>
  );
}
