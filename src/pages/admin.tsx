import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { byName } from "../../shared/catalog";
import { api } from "../api";
import { useAuth } from "../auth";
import { formatDate, money, statusLabel } from "../format";
import { chargeLabel } from "../../shared/price";
import { ErrorNote, messageOf, useTitle } from "../ui";

type Summary = {
  counts: { users: number; parents: number; sitters: number; clubs: number; bookings: number };
  users: { id: string; name: string; email: string; role: string; city: string | null; verificationStatus: string }[];
  clubs: { id: string; name: string; category: string; city: string | null; area?: string | null; members: number; sitters: number }[];
  bookings: { id: string; status: string; date: string; totalCents: number; feeCents: number | null; parentName: string; providerName: string | null; clubName: string | null; paymentProvider: string | null }[];
  categories: { slug: string; name: string; active: boolean; feePercent?: number }[];
};

export function AdminPage() {
  useTitle("Admin");
  const { user } = useAuth();
  const [data, setData] = useState<Summary | null>(null);
  const [error, setError] = useState<string | null>(null);
  function load() {
    api<Summary>("/api/admin/summary").then(setData).catch((err) => setError(messageOf(err)));
  }
  useEffect(() => {
    if (user?.role === "admin") load();
  }, [user?.role]);
  if (user && user.role !== "admin") return <p>Admin only. <Link to="/home">Home</Link></p>;
  if (!data) return <ErrorNote error={error} />;
  return (
    <div className="stack-lg">
      <header className="page-head">
        <h1>Admin</h1>
        <p className="muted">{data.counts.users} people · {data.counts.clubs} circles · {data.counts.bookings} bookings</p>
      </header>
      <div className="action-grid">
        <div className="card" style={{ padding: 12 }}><strong>{data.counts.parents}</strong><div className="muted">Parents</div></div>
        <div className="card" style={{ padding: 12 }}><strong>{data.counts.sitters}</strong><div className="muted">Providers</div></div>
      </div>
      <section className="stack">
        <h2>Categories and fees</h2>
        <p className="small muted">Every category is live. A custom fee stays put when the server restarts.</p>
        <div className="fee-list">
          {byName(data.categories).map((category) => (
            <label key={category.slug} className="fee-row">
              <span>{category.name}</span>
              <input
                aria-label={`${category.name} fee percent`}
                defaultValue={category.feePercent ?? 10}
                inputMode="numeric"
                onBlur={async (event) => {
                  await api(`/api/admin/categories/${category.slug}`, { method: "PATCH", body: { feePercent: Number(event.target.value) } });
                  load();
                }}
              />
            </label>
          ))}
        </div>
      </section>
      <AdminQueues />
      <AdminCoiQueue />
      <section className="table-wrap">
        <h2>People</h2>
        <table>
          <thead><tr><th>Name</th><th>Role</th><th>Email</th><th>Check</th></tr></thead>
          <tbody>
            {data.users.map((person) => (
              <tr key={person.id}>
                <td>{person.name}</td>
                <td>{person.role}</td>
                <td>{person.email}</td>
                <td>
                  {person.role === "sitter" ? (
                    <select value={person.verificationStatus} onChange={async (event) => {
                      await api(`/api/admin/users/${person.id}/verification`, { body: { status: event.target.value } });
                      load();
                    }}>
                      <option value="none">none</option>
                      <option value="pending">pending</option>
                      <option value="verified">verified</option>
                    </select>
                  ) : "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <section className="table-wrap">
        <h2>Circles</h2>
        <table>
          <thead><tr><th>Circle</th><th>Area / City</th><th>Group</th><th>People</th><th>Pros</th></tr></thead>
          <tbody>
            {data.clubs.map((club) => (
              <tr key={club.id}>
                <td><Link to={`/clubs/${club.id}`}>{club.name}</Link></td>
                <td>{club.area || club.city || "—"}</td>
                <td>{club.category}</td>
                <td>{club.members}</td>
                <td>{club.sitters}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <section className="table-wrap">
        <h2>Bookings</h2>
        <table>
          <thead><tr><th>When</th><th>Status</th><th>Parent</th><th>Sitter</th><th>Total</th><th>Fee</th></tr></thead>
          <tbody>
            {data.bookings.map((booking) => (
              <tr key={booking.id}>
                <td><Link to={`/bookings/${booking.id}`}>{formatDate(booking.date)}</Link></td>
                <td>{statusLabel(booking.status)}</td>
                <td>{booking.parentName}</td>
                <td>{booking.providerName || "—"}</td>
                <td>{chargeLabel(booking)}</td>
                <td>{booking.feeCents === null ? "—" : money(booking.feeCents)} {booking.paymentProvider ? `(${booking.paymentProvider})` : ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <ErrorNote error={error} />
    </div>
  );
}

function AdminCoiQueue() {
  const [items, setItems] = useState<{ id: string; name: string; carrier: string | null; expiresOn: string | null }[]>([]);
  function load() {
    api<{ items: typeof items }>("/api/admin/cois/pending").then((data) => setItems(data.items)).catch(() => undefined);
  }
  useEffect(() => {
    load();
  }, []);
  async function review(id: string, decision: "approved" | "rejected") {
    await api(`/api/admin/pros/${id}/coi-review`, { body: { decision } });
    load();
  }
  return (
    <section className="stack">
      <h2>Insurance review</h2>
      {items.length === 0 && <p className="muted">No certificates waiting for review.</p>}
      {items.map((item) => (
        <article key={item.id} className="card" style={{ padding: 12 }}>
          <p><strong>{item.name}</strong> · {item.carrier || "Carrier not listed"}{item.expiresOn ? ` · expires ${item.expiresOn}` : ""}</p>
          <p className="small muted">COI uploaded — pending review</p>
          <div className="row">
            <button className="btn btn-primary" type="button" onClick={() => review(item.id, "approved")}>Approve</button>
            <button className="btn btn-ghost" type="button" onClick={() => review(item.id, "rejected")}>Reject</button>
          </div>
        </article>
      ))}
    </section>
  );
}

function AdminQueues() {
  const [disputes, setDisputes] = useState<{ id: string; bookingId: string; body: string; status: string; openedBy: string }[]>([]);
  const [reports, setReports] = useState<{ id: string; targetType: string; reason: string; status: string; reporter: string }[]>([]);
  const [analytics, setAnalytics] = useState<{ gmvCents: number; feeCents: number; openDisputes: number; openReports: number; byCategory: { name: string; jobs: number; paid_cents: number }[] } | null>(null);
  useEffect(() => {
    api<{ disputes: typeof disputes }>("/api/admin/disputes").then((data) => setDisputes(data.disputes)).catch(() => undefined);
    api<{ reports: typeof reports }>("/api/admin/reports").then((data) => setReports(data.reports)).catch(() => undefined);
    api<NonNullable<typeof analytics>>("/api/admin/analytics").then(setAnalytics).catch(() => undefined);
  }, []);
  return (
    <>
      {analytics && (
        <section className="stack">
          <h2>Analytics</h2>
          <p className="muted">{money(analytics.gmvCents)} paid · {money(analytics.feeCents)} in fees · {analytics.openDisputes} open disputes · {analytics.openReports} open reports</p>
          {analytics.byCategory.map((row) => (
            <p key={row.name}>{row.name}: {row.jobs} jobs · {money(row.paid_cents || 0)} paid</p>
          ))}
        </section>
      )}
      <section className="stack">
        <h2>Disputes</h2>
        {disputes.length === 0 && <p className="muted">No disputes.</p>}
        {disputes.map((dispute) => (
          <article key={dispute.id} className="card" style={{ padding: 12 }}>
            <p><Link to={`/bookings/${dispute.bookingId}`}>{dispute.openedBy}</Link> · {dispute.status}</p>
            <p>{dispute.body}</p>
            {dispute.status === "open" && (
              <button className="btn btn-ghost" type="button" onClick={async () => {
                const resolution = window.prompt("Resolution") || "Resolved.";
                const refund = window.confirm("Refund the payment too?");
                await api(`/api/admin/disputes/${dispute.id}`, { body: { resolution, refund } });
                const next = await api<{ disputes: typeof disputes }>("/api/admin/disputes");
                setDisputes(next.disputes);
              }}>Resolve</button>
            )}
          </article>
        ))}
      </section>
      <section className="stack">
        <h2>Reported content</h2>
        {reports.length === 0 && <p className="muted">No reports.</p>}
        {reports.map((report) => (
          <article key={report.id} className="card" style={{ padding: 12 }}>
            <p>{report.reporter} · {report.targetType} · {report.status}</p>
            <p>{report.reason}</p>
            {report.status === "open" && (
              <button className="btn btn-ghost" type="button" onClick={async () => {
                await api(`/api/admin/reports/${report.id}`, { body: { status: "reviewed" } });
                const next = await api<{ reports: typeof reports }>("/api/admin/reports");
                setReports(next.reports);
              }}>Mark reviewed</button>
            )}
          </article>
        ))}
      </section>
    </>
  );
}
