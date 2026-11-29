import type {
  LeagueData,
  Meeting,
  RatedSet,
  RankedUser,
} from "../server/types";
import {
  challenges,
  pointStats,
  rematchOfMonth,
  sessionTimeline,
} from "./leagueInsights";
import { sessionSummary } from "./insights";

export function Rematch({ data }: { data: LeagueData }) {
  const match = rematchOfMonth(data.sets, new Date());
  if (!match)
    return (
      <section className="panel extras-panel">
        <h2>Rewanż miesiąca</h2>
        <p>
          Gdy jedna para rozegra co najmniej dwa sety w tym miesiącu, pokażemy
          najbardziej wyrównaną rywalizację.
        </p>
      </section>
    );
  const name = (id: string) =>
    data.users.find((u) => u.id === id)?.name || "Zawodnik";
  return (
    <section className="panel extras-panel">
      <span className="section-kicker">Rywalizacja miesiąca</span>
      <h2>Rewanż miesiąca</h2>
      <p>
        <strong>
          {name(match.a)} {match.winsA} : {match.winsB} {name(match.b)}
        </strong>
      </p>
      <p>
        Ostatni set: {name(match.latest.player_a)} {match.latest.score_a}:
        {match.latest.score_b} {name(match.latest.player_b)}
      </p>
      <small>
        Najmniejsza różnica zwycięstw względem liczby setów w bieżącym miesiącu.
      </small>
    </section>
  );
}
export function PointStats({
  data,
  player,
}: {
  data: LeagueData;
  player: RankedUser;
}) {
  const stats = pointStats(data.sets, player.id);
  return (
    <section className="panel extras-panel">
      <h2>Statystyki punktowe</h2>
      {stats.count ? (
        <div className="insight-list">
          <div className="insight-row">
            <strong>Średnio zdobytych punktów</strong>
            <span>{stats.average.toFixed(1).replace(".", ",")} na set</span>
          </div>
          <div className="insight-row">
            <strong>Bilans punktów</strong>
            <span>
              {stats.balance > 0 ? "+" : ""}
              {stats.balance}
            </span>
          </div>
          <div className="insight-row">
            <strong>Najczęstszy wynik</strong>
            <span>
              {stats.most?.[0]} · {stats.most?.[1]} razy
            </span>
          </div>
          <div className="insight-row">
            <strong>Wygrane na przewagi</strong>
            <span>
              {stats.deuceCount
                ? `${Math.round((stats.deuceWins / stats.deuceCount) * 100)}% (${stats.deuceWins}/${stats.deuceCount})`
                : "Brak setów na przewagi"}
            </span>
          </div>
        </div>
      ) : (
        <p>Statystyki pojawią się po pierwszym secie.</p>
      )}
    </section>
  );
}
export function SessionExtras({
  data,
  meeting,
  sets,
}: {
  data: LeagueData;
  meeting: Meeting;
  sets: RatedSet[];
}) {
  const participants = meeting.participants_json
    ? (JSON.parse(meeting.participants_json) as string[])
    : [...new Set(sets.flatMap((s) => [s.player_a, s.player_b]))];
  const summary = sessionSummary(sets, data.users, participants);
  const table = [...summary.players].sort(
    (a, b) =>
      b.wins - a.wins ||
      a.losses - b.losses ||
      a.name.localeCompare(b.name, "pl"),
  );
  const tasks = challenges(sets, participants, data.users),
    timeline = sessionTimeline(data, meeting.id);
  const name = (id: string) =>
    data.users.find((u) => u.id === id)?.name || "Zawodnik";
  return (
    <div className="session-insights">
      {Boolean(meeting.tournament) && (
        <section className="insight-section">
          <h3>Mini turniej</h3>
          <p>
            Każdy z każdym, tabela zwycięskich setów tej sesji. Remis: mniej
            przegranych, następnie nazwisko.
          </p>
          <ol className="tournament-table">
            {table.map((p) => (
              <li key={p.id}>
                <strong>{p.name}</strong>
                <span>
                  {p.wins} wygr. / {p.losses} przeg.
                </span>
              </li>
            ))}
          </ol>
          <small>
            Możecie grać dodatkowe sety z dowolną parą. Każdy zapisany set liczy
            się do tabeli i ELO.
          </small>
        </section>
      )}
      <section className="insight-section">
        <h3>Wyzwania sesji</h3>
        <p>Rozegraj set z każdym uczestnikiem i wygraj set na przewagi.</p>
        {tasks.length ? (
          tasks.map((p) => (
            <div className="insight-row" key={p.id}>
              <strong>{p.name}</strong>
              <span>
                Każdy z każdym: {p.metAll ? "✓" : "jeszcze nie"} · Wygrana na
                przewagi: {p.deuceWin ? "✓" : "jeszcze nie"}
              </span>
            </div>
          ))
        ) : (
          <p>Wyzwania pojawią się po pierwszym secie.</p>
        )}
      </section>
      <section className="insight-section">
        <h3>Oś czasu sesji</h3>
        {timeline.length ? (
          <ol className="timeline">
            {timeline.map(({ set, notes }) => (
              <li key={set.id}>
                <strong>
                  Set {set.position}: {name(set.player_a)} {set.score_a}:
                  {set.score_b} {name(set.player_b)}
                </strong>
                {notes.map((n) => (
                  <small key={n}>{n}</small>
                ))}
              </li>
            ))}
          </ol>
        ) : (
          <p>Przebieg pojawi się po pierwszym secie.</p>
        )}
      </section>
    </div>
  );
}
