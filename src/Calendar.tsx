import { useState } from "react";
import type { FormEvent } from "react";
import type { LeagueData } from "../server/types";
import { api } from "./api";

export function Calendar({
  data,
  refresh,
}: {
  data: LeagueData;
  refresh: () => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const status = { yes: "Będę", maybe: "Może", no: "Nie mogę" } as const;
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    setBusy(true);
    const fields = new FormData(e.currentTarget);
    try {
      const local = String(fields.get("starts_at"));
      await api("/proposals", {
        method: "POST",
        body: {
          title: fields.get("title"),
          starts_at: new Date(local).toISOString(),
          location: fields.get("location"),
        },
      });
      setOpen(false);
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function respond(id: string, response: string) {
    setError("");
    try {
      await api(`/proposals/${id}/response`, {
        method: "POST",
        body: { response },
      });
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    }
  }
  async function cancel(id: string) {
    if (!window.confirm("Anulować tę propozycję terminu?")) return;
    setError("");
    try {
      await api(`/proposals/${id}`, { method: "DELETE", body: {} });
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    }
  }
  async function copyLink() {
    const link = `${location.origin}/?view=meetings#terminy`;
    try {
      await navigator.clipboard.writeText(link);
      setNotice("Link skopiowany. Zalogowani zawodnicy zobaczą propozycje.");
    } catch {
      setNotice(`Link do terminów: ${link}`);
    }
  }
  return (
    <section className="panel calendar-panel" id="terminy">
      <div className="section-header">
        <div>
          <span className="section-kicker">Następna gra</span>
          <h2>Umówmy się</h2>
        </div>
        <button
          className="button secondary compact"
          onClick={() => setOpen(!open)}
        >
          {open ? "Zamknij formularz" : "Zaproponuj termin"}
        </button>
      </div>
      <p>
        Proponujcie termin i zaznaczajcie obecność. To plan, który nie wpływa na
        ranking.
      </p>
      {open && (
        <form className="form-stack calendar-form" onSubmit={submit}>
          <label className="field">
            Nazwa
            <input
              name="title"
              defaultValue="Gramy w tenisa"
              maxLength={100}
              required
            />
          </label>
          <label className="field">
            Data i godzina
            <input type="datetime-local" name="starts_at" required />
          </label>
          <label className="field">
            Miejsce
            <input
              name="location"
              defaultValue="Knurów MOSIR"
              maxLength={100}
            />
          </label>
          <button className="button primary compact" disabled={busy}>
            {busy ? "Zapisujemy…" : "Dodaj termin"}
          </button>
        </form>
      )}
      {error && <p role="alert">{error}</p>}
      {data.proposals.length ? (
        <div className="calendar-list">
          {data.proposals.map((p) => {
            const responses = data.proposalResponses.filter(
              (r) => r.proposal_id === p.id,
            );
            const selected = responses.find(
              (r) => r.user_id === data.user.id,
            )?.response;
            const past = new Date(p.starts_at).getTime() < Date.now();
            return (
              <article className="calendar-item" key={p.id}>
                <h3>{p.title}</h3>
                <p>
                  {new Date(p.starts_at).toLocaleString("pl-PL", {
                    dateStyle: "long",
                    timeStyle: "short",
                  })}{" "}
                  · {p.location || "Miejsce do ustalenia"}
                  {past && " · termin minął"}
                </p>
                {!past && (
                  <div className="rsvp-buttons" aria-label="Twoja obecność">
                    {(Object.keys(status) as (keyof typeof status)[]).map(
                      (key) => (
                        <button
                          key={key}
                          className={`button compact ${selected === key ? "primary" : "secondary"}`}
                          aria-pressed={selected === key}
                          onClick={() => respond(p.id, key)}
                        >
                          {status[key]}
                        </button>
                      ),
                    )}
                  </div>
                )}
                {Object.entries(status).map(([key, label]) => {
                  const names = responses
                    .filter((r) => r.response === key)
                    .map(
                      (r) =>
                        data.users.find((u) => u.id === r.user_id)?.name ||
                        "Zawodnik",
                    );
                  return names.length ? (
                    <p key={key}>
                      <strong>{label}:</strong> {names.join(", ")}
                    </p>
                  ) : null;
                })}
                {(p.created_by === data.user.id ||
                  data.user.role === "admin") && (
                  <button
                    className="text-button danger-text"
                    onClick={() => cancel(p.id)}
                  >
                    Anuluj termin
                  </button>
                )}
              </article>
            );
          })}
        </div>
      ) : (
        <p className="inline-note">Na razie brak zaplanowanych terminów.</p>
      )}
      <button className="text-button" onClick={copyLink}>
        Kopiuj link do terminów
      </button>
      {notice && <p role="status">{notice}</p>}
    </section>
  );
}
