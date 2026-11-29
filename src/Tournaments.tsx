import { useCallback, useEffect, useState } from "react";
import type { User } from "../server/types";
import { api } from "./api";
import { tournamentIcs } from "./tournament-calendar";
import type { Tournament } from "./tournament-calendar";

type TournamentData = {
  events: Tournament[];
  attendance: { tournament_id: string; user_id: string }[];
  scan: {
    last_attempt: string;
    last_success: string | null;
    status: string;
    message: string;
  } | null;
};
export function Tournaments({ user, users }: { user: User; users: User[] }) {
  const [data, setData] = useState<TournamentData | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState<string | null>(null),
    [month, setMonth] = useState(() => {
      const d = new Date();
      return new Date(d.getFullYear(), d.getMonth(), 1);
    }),
    [selected, setSelected] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      setError("");
      setData(await api<TournamentData>("/tournaments"));
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  async function attend(id: string, attending: boolean) {
    setBusy(id);
    setError("");
    try {
      await api(`/tournaments/${id}/attendance`, {
        method: "POST",
        body: { attending },
      });
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }
  function download(event: Tournament) {
    try {
      const url = URL.createObjectURL(
        new Blob([tournamentIcs(event)], {
          type: "text/calendar;charset=utf-8",
        }),
      );
      const link = document.createElement("a");
      link.href = url;
      link.download = `turniej-${event.event_date}.ics`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  const year = month.getFullYear(),
    monthIndex = month.getMonth(),
    monthKey = `${year}-${String(monthIndex + 1).padStart(2, "0")}`;
  const startWeek = (new Date(year, monthIndex, 1).getDay() + 6) % 7,
    days = new Date(year, monthIndex + 1, 0).getDate();
  const counts = new Map<string, number>();
  for (const event of data?.events || [])
    counts.set(event.event_date, (counts.get(event.event_date) || 0) + 1);
  const events = (data?.events || []).filter(
    (event) =>
      event.event_date.startsWith(monthKey) &&
      (!selected || event.event_date === selected),
  );
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="section-kicker">Poza naszym stołem</span>
          <h1>Kalendarium turniejów</h1>
          <p>Śląskie źródła sprawdzamy w różnych dniach tygodnia.</p>
        </div>
        <button className="button secondary compact" onClick={load}>
          Odśwież listę
        </button>
      </div>
      <section className="panel tournaments-calendar">
        <div className="tournament-month">
          <button
            className="button secondary compact"
            aria-label="Poprzedni miesiąc"
            onClick={() => {
              setMonth(new Date(year, monthIndex - 1, 1));
              setSelected(null);
            }}
          >
            ‹
          </button>
          <h2>
            {month.toLocaleDateString("pl-PL", {
              month: "long",
              year: "numeric",
            })}
          </h2>
          <button
            className="button secondary compact"
            aria-label="Następny miesiąc"
            onClick={() => {
              setMonth(new Date(year, monthIndex + 1, 1));
              setSelected(null);
            }}
          >
            ›
          </button>
        </div>
        <div className="calendar-grid" aria-label="Kalendarz turniejów">
          {["Pn", "Wt", "Śr", "Cz", "Pt", "So", "Nd"].map((day) => (
            <span key={day} className="calendar-weekday">
              {day}
            </span>
          ))}
          {Array.from({ length: startWeek }, (_, i) => (
            <span key={`empty-${i}`} />
          ))}
          {Array.from({ length: days }, (_, i) => {
            const day = i + 1,
              key = `${monthKey}-${String(day).padStart(2, "0")}`,
              count = counts.get(key) || 0;
            return (
              <button
                key={key}
                className={`calendar-day ${selected === key ? "selected" : ""} ${count ? "has-events" : ""}`}
                aria-label={`${day} ${month.toLocaleDateString("pl-PL", { month: "long", year: "numeric" })}, ${count} wydarzeń`}
                aria-pressed={selected === key}
                onClick={() => setSelected(selected === key ? null : key)}
              >
                <span>{day}</span>
                {count > 0 && <small>{count}</small>}
              </button>
            );
          })}
        </div>
        {selected && (
          <button className="text-button" onClick={() => setSelected(null)}>
            Pokaż cały miesiąc
          </button>
        )}
      </section>
      <p className="inline-info">
        Potwierdzone wydarzenia są oznaczone na zielono, niepotwierdzone na
        szaro. Sprawdź datę, godzinę i warunki u organizatora. „Biorę udział” to
        deklaracja w lidze, nie zgłoszenie na turniej.
      </p>
      {data?.scan ? (
        <p className="scan-status">
          Ostatnia próba:{" "}
          {new Date(data.scan.last_attempt).toLocaleString("pl-PL")}.{" "}
          {data.scan.status !== "ok"
            ? "Nie wszystkie źródła lub analizy były dostępne."
            : "Sprawdzone źródła: Śląski Związek Tenisa Stołowego, MOSiR Knurów i MOSiR Łaziska Górne."}{" "}
          {data.scan.last_success &&
            `Ostatnie pełne sprawdzenie: ${new Date(data.scan.last_success).toLocaleString("pl-PL")}.`}
        </p>
      ) : (
        <p className="scan-status">
          Automatyczne sprawdzanie nie zostało jeszcze wykonane.
        </p>
      )}
      {error && (
        <p role="alert" className="inline-info">
          {error}
        </p>
      )}
      {!data && !error && <p role="status">Wczytujemy kalendarium…</p>}
      {data &&
        (events.length ? (
          <div className="tournament-list">
            {events.map((event) => {
              const attendees = data.attendance.filter(
                (r) => r.tournament_id === event.id,
              );
              const attending = attendees.some((r) => r.user_id === user.id);
              return (
                <article key={event.id} className="panel tournament-card">
                  <span
                    className={`tournament-verification ${event.verification === "verified" ? "verified" : "unverified"}`}
                  >
                    {event.verification === "verified"
                      ? "Potwierdzone"
                      : "Niepotwierdzone"}
                  </span>
                  <div className="tournament-date">
                    {new Date(
                      `${event.event_date}T12:00:00`,
                    ).toLocaleDateString("pl-PL", {
                      weekday: "short",
                      day: "numeric",
                      month: "long",
                      year: "numeric",
                    })}
                  </div>
                  <h2>{event.title}</h2>
                  <p>{event.location} · Godzina do potwierdzenia</p>
                  <p className="tournament-evidence">{event.evidence}</p>
                  <a
                    href={event.source_url}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Źródło: {event.source_name} ↗
                  </a>
                  <p>
                    {attendees.length
                      ? `Deklaracje: ${attendees.map((r) => users.find((u) => u.id === r.user_id)?.name || "Zawodnik").join(", ")}`
                      : "Nikt z ligi nie zadeklarował jeszcze udziału."}
                  </p>
                  <div className="tournament-actions">
                    <button
                      className={`button compact ${attending ? "secondary" : "primary"}`}
                      disabled={busy === event.id}
                      onClick={() => attend(event.id, !attending)}
                    >
                      {attending ? "Rezygnuję z deklaracji" : "Biorę udział"}
                    </button>
                    <button
                      className="button secondary compact"
                      onClick={() => download(event)}
                    >
                      Dodaj do kalendarza
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="panel tournament-empty">
            <h2>Brak znalezionych turniejów</h2>
            <p>
              Nie znaleziono wydarzeń dla tego {selected ? "dnia" : "miesiąca"}.
              Przeszukiwane źródła nie obejmują wszystkich organizatorów w
              regionie.
            </p>
          </div>
        ))}
    </>
  );
}
