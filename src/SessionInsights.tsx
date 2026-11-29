import { useState } from "react";
import type { LeagueData, Meeting, RatedSet } from "../server/types";
import { sessionSummary, leagueRecords, earnedBadges } from "./insights";
import { suggestPair } from "./pairing";
import { api } from "./api";

const signed = (n: number) =>
  `${n > 0 ? "+" : ""}${n.toFixed(1).replace(".", ",")}`;

export function SessionInsights({
  meeting,
  sets,
  data,
  refresh,
}: {
  meeting: Meeting;
  sets: RatedSet[];
  data: LeagueData;
  refresh: () => Promise<void>;
}) {
  const [error, setError] = useState("");
  const name = (id: string) =>
    data.users.find((u) => u.id === id)?.name || "Zawodnik";
  const roster = meeting.participants_json
    ? (JSON.parse(meeting.participants_json) as string[])
    : data.users.filter((u) => u.active).map((u) => u.id);
  const summary = sessionSummary(
    sets,
    data.users,
    meeting.participants_json ? roster : [],
  );
  const active = roster.filter(
    (id) =>
      data.users.some((u) => u.id === id && u.active) &&
      !data.pauses.some((p) => p.meeting_id === meeting.id && p.user_id === id),
  );
  const next = suggestPair(active, sets);
  const nextAfter =
    next &&
    suggestPair(active, [
      ...sets,
      {
        player_a: next[0],
        player_b: next[1],
        position: Math.max(0, ...sets.map((s) => s.position)) + 1,
      },
    ]);
  const resting = active.filter((id) => next && !next.includes(id));
  async function togglePause(id: string, paused: boolean) {
    setError("");
    try {
      await api(`/meetings/${meeting.id}/pause`, {
        method: "POST",
        body: { user_id: id, paused },
      });
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function imageBlob() {
    const canvas = document.createElement("canvas");
    canvas.width = 1200;
    canvas.height =
      390 + summary.players.length * 75 + Math.max(sets.length, 1) * 60;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Nie udało się przygotować grafiki.");
    ctx.fillStyle = "#131715";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#ff9955";
    ctx.fillRect(60, 65, 10, 100);
    ctx.fillStyle = "#f6f6ef";
    ctx.font = "bold 38px sans-serif";
    ctx.fillText("KNUROWSKA LIGA DŻENTELMENÓW", 95, 95, 1045);
    ctx.font = "bold 52px sans-serif";
    ctx.fillText(meeting.title, 95, 160, 1045);
    ctx.fillStyle = "#b9c5bc";
    ctx.font = "27px sans-serif";
    ctx.fillText(
      `${new Date(meeting.played_at).toLocaleDateString("pl-PL")} · ${meeting.location || "Sesja ligi"}`,
      95,
      205,
      1020,
    );
    ctx.fillStyle = "#ff9955";
    ctx.font = "bold 27px sans-serif";
    ctx.fillText("BILANS SESJI", 65, 275);
    let y = 330;
    for (const p of summary.players) {
      ctx.fillStyle = "#f6f6ef";
      ctx.font = "bold 30px sans-serif";
      ctx.fillText(p.name, 65, y, 620);
      ctx.textAlign = "right";
      ctx.font = "28px sans-serif";
      ctx.fillText(
        `${p.wins} wygr. / ${p.losses} przeg.    ${signed(p.change)} ELO`,
        1135,
        y,
        480,
      );
      ctx.textAlign = "left";
      y += 75;
    }
    ctx.fillStyle = "#ff9955";
    ctx.font = "bold 27px sans-serif";
    ctx.fillText("ROZEGRANE SETY", 65, y + 10);
    y += 65;
    ctx.font = "27px sans-serif";
    ctx.fillStyle = "#f6f6ef";
    for (const set of sets) {
      ctx.fillText(
        `${name(set.player_a)}  ${set.score_a} : ${set.score_b}  ${name(set.player_b)}`,
        65,
        y,
        1070,
      );
      y += 60;
    }
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/png"),
    );
    if (!blob) throw new Error("Nie udało się przygotować grafiki.");
    return blob;
  }
  async function download() {
    setError("");
    try {
      const url = URL.createObjectURL(await imageBlob());
      const link = document.createElement("a");
      link.href = url;
      link.download = "podsumowanie-sesji.png";
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  async function share() {
    setError("");
    try {
      const file = new File([await imageBlob()], "podsumowanie-sesji.png", {
        type: "image/png",
      });
      if (!navigator.canShare?.({ files: [file] })) {
        await download();
        return;
      }
      await navigator.share({ files: [file], title: "Podsumowanie sesji" });
    } catch (e) {
      if ((e as Error).name !== "AbortError")
        setError("Nie udało się udostępnić grafiki. Możesz ją pobrać.");
    }
  }
  return (
    <div className="session-insights">
      <section className="insight-section">
        <h3>Kolejka przy stole</h3>
        {next ? (
          <>
            <p>
              Proponowana para:{" "}
              <strong>
                {name(next[0])} i {name(next[1])}
              </strong>
            </p>
            <p>
              {resting.length
                ? `Odpoczywają: ${resting.map(name).join(", ")}`
                : "Wszyscy grają."}
            </p>
            {nextAfter && (
              <p>
                Potem, jeśli zagracie tę parę: {name(nextAfter[0])} i{" "}
                {name(nextAfter[1])}
              </p>
            )}
            <small>To podpowiedź. Skład seta można zmienić.</small>
          </>
        ) : (
          <p>
            Do podpowiedzi potrzeba co najmniej dwóch dostępnych zawodników.
          </p>
        )}
        <div className="pause-list">
          {roster
            .filter((id) => data.users.some((u) => u.id === id && u.active))
            .map((id) => {
              const paused = data.pauses.some(
                (p) => p.meeting_id === meeting.id && p.user_id === id,
              );
              return (
                <div className="insight-row" key={id}>
                  <span>
                    {name(id)} {paused && "· przerwa"}
                  </span>
                  <button
                    className="button secondary compact"
                    onClick={() => togglePause(id, !paused)}
                  >
                    {paused ? "Wraca do gry" : "Pauza"}
                  </button>
                </div>
              );
            })}
        </div>
        {error && <p role="alert">{error}</p>}
      </section>
      {sets.length > 0 && (
        <section className="insight-section">
          <h3>Podsumowanie sesji</h3>
          <div className="insight-list">
            {summary.players.map((p) => (
              <div className="insight-row" key={p.id}>
                <strong>{p.name}</strong>
                <span>
                  {p.wins} wygr. / {p.losses} przeg. · {signed(p.change)} ELO
                </span>
              </div>
            ))}
          </div>
          <h4>Bezpośrednie pojedynki</h4>
          {summary.pairs.map((p) => (
            <p key={p.a + p.b}>
              {name(p.a)} {p.winsA} : {p.winsB} {name(p.b)}
            </p>
          ))}
          {summary.closest && (
            <p>
              Najbardziej wyrównany set: {name(summary.closest.player_a)}{" "}
              {summary.closest.score_a}:{summary.closest.score_b}{" "}
              {name(summary.closest.player_b)}
            </p>
          )}
          <div className="insight-actions">
            <button className="button secondary compact" onClick={download}>
              Pobierz grafikę
            </button>
            {typeof navigator.share === "function" && (
              <button className="button secondary compact" onClick={share}>
                Udostępnij grafikę
              </button>
            )}
          </div>
          {error && <p role="alert">{error}</p>}
        </section>
      )}
    </div>
  );
}

export function Records({ data }: { data: LeagueData }) {
  const records = leagueRecords(data.sets, data.users);
  if (!records.length) return null;
  return (
    <section className="panel records-panel">
      <div className="section-header">
        <h2>Ligowe rekordy i odznaczenia</h2>
      </div>
      <div className="insight-list">
        {records.map((r) => (
          <div key={r.title} className="insight-row">
            <strong>{r.title}</strong>
            <span>{r.value}</span>
          </div>
        ))}
      </div>
      <h3>Zdobyte odznaczenia</h3>
      <div className="insight-list">
        {earnedBadges(data.sets, data.users).map((player) => (
          <div className="insight-row" key={player.id}>
            <strong>{player.name}</strong>
            <span>{player.badges.join(" · ")}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

export function Comparison({
  data,
  playerId,
}: {
  data: LeagueData;
  playerId: string;
}) {
  const [selected, setSelected] = useState("");
  const opponents = data.users.filter((u) => u.id !== playerId);
  const opponent = opponents.find((u) => u.id === selected) || opponents[0];
  if (!opponent) return null;
  const player = data.users.find((u) => u.id === playerId)!;
  const mutual = data.sets.filter(
    (s) =>
      (s.player_a === playerId && s.player_b === opponent.id) ||
      (s.player_b === playerId && s.player_a === opponent.id),
  );
  const wins = mutual.filter((s) =>
    s.player_a === playerId ? s.score_a > s.score_b : s.score_b > s.score_a,
  ).length;
  let a = 1000,
    b = 1000;
  const timeline = [{ a, b }];
  for (const s of [...data.sets].reverse()) {
    if (s.player_a === playerId) a = s.rating_a + s.delta_a;
    if (s.player_b === playerId) a = s.rating_b + s.delta_b;
    if (s.player_a === opponent.id) b = s.rating_a + s.delta_a;
    if (s.player_b === opponent.id) b = s.rating_b + s.delta_b;
    timeline.push({ a, b });
  }
  const values = timeline.flatMap((v) => [v.a, v.b]),
    min = Math.min(...values) - 15,
    range = Math.max(...values) + 15 - min;
  const points = (key: "a" | "b") =>
    timeline
      .map(
        (v, i) =>
          `${40 + (i / Math.max(1, timeline.length - 1)) * 680},${180 - ((v[key] - min) / range) * 145}`,
      )
      .join(" ");
  return (
    <section className="panel comparison-panel">
      <div className="section-header">
        <h2>Porównaj zawodników</h2>
      </div>
      <label className="field">
        <span>Rywal</span>
        <select
          value={opponent.id}
          onChange={(e) => setSelected(e.target.value)}
        >
          {opponents.map((u) => (
            <option value={u.id} key={u.id}>
              {u.name}
            </option>
          ))}
        </select>
      </label>
      <p>
        <strong>
          {player.name} {wins} : {mutual.length - wins} {opponent.name}
        </strong>{" "}
        · bezpośrednie sety
      </p>
      {data.sets.length > 0 && (
        <>
          <svg
            viewBox="0 0 760 210"
            className="rating-chart"
            role="img"
            aria-label={`Porównanie ELO: ${player.name} i ${opponent.name}; wykres po kolejnych setach ligi`}
          >
            <line
              x1="40"
              y1="180"
              x2="720"
              y2="180"
              className="chart-axis"
              stroke="currentColor"
            />
            <polyline
              points={points("a")}
              fill="none"
              stroke="#ff9955"
              strokeWidth="4"
            />
            <polyline
              points={points("b")}
              fill="none"
              stroke="#f6f6ef"
              strokeDasharray="10 7"
              strokeWidth="3"
            />
            <text x="40" y="205">
              Start
            </text>
            <text x="665" y="205">
              Teraz
            </text>
          </svg>
          <p className="comparison-legend">
            <span>{player.name} — linia ciągła</span>
            <span>{opponent.name} — linia przerywana</span>
          </p>
        </>
      )}
      <h3>Ostatnie bezpośrednie sety</h3>
      {mutual.length ? (
        <ul className="comparison-results">
          {mutual.slice(0, 5).map((s) => (
            <li key={s.id}>
              {data.users.find((u) => u.id === s.player_a)?.name} {s.score_a}:
              {s.score_b} {data.users.find((u) => u.id === s.player_b)?.name}{" "}
              <small>
                · {new Date(s.played_at).toLocaleDateString("pl-PL")}
              </small>
            </li>
          ))}
        </ul>
      ) : (
        <p>Nie rozegraliście jeszcze wspólnego seta.</p>
      )}
    </section>
  );
}
