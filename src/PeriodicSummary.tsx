import { useState } from "react";
import type { LeagueData, RankedUser } from "../server/types";
import { periodSummary, positionHistory } from "./period";
import type { Period } from "./period";

export function PositionHistory({
  data,
  player,
}: {
  data: LeagueData;
  player: RankedUser;
}) {
  const positions = positionHistory(data, player.id);
  const count = data.users.filter((u) => u.active || u.id === player.id).length;
  const coordinates = positions
    .map(
      (p, i) =>
        `${40 + (i / Math.max(1, positions.length - 1)) * 680},${30 + ((p - 1) / Math.max(1, count - 1)) * 150}`,
    )
    .join(" ");
  return (
    <section className="panel period-panel">
      <h2>Historia miejsca w rankingu</h2>
      {data.sets.length ? (
        <>
          <p>
            {player.name}: teraz miejsce {positions[positions.length - 1]}.
            Historia przeliczona wśród obecnie aktywnych zawodników. Kolejność
            uwzględnia ELO, wygrane i nazwisko.
          </p>
          <svg
            className="rating-chart"
            viewBox="0 0 760 210"
            role="img"
            aria-label={`Historia miejsca ${player.name} po kolejnych setach: ${positions.join(", ")}`}
          >
            <line
              x1="40"
              y1="30"
              x2="720"
              y2="30"
              stroke="currentColor"
              className="chart-axis"
            />
            <text x="3" y="35">
              1.
            </text>
            <text x="3" y="185">
              {count}.
            </text>
            <polyline
              points={coordinates}
              fill="none"
              stroke="var(--accent)"
              strokeWidth="4"
            />
            <text x="40" y="205">
              Start
            </text>
            <text x="665" y="205">
              Teraz
            </text>
          </svg>
        </>
      ) : (
        <p>Historia miejsc pojawi się po pierwszym secie.</p>
      )}
    </section>
  );
}

export function PeriodicSummary({ data }: { data: LeagueData }) {
  const [period, setPeriod] = useState<Period>("week"),
    [error, setError] = useState("");
  const summary = periodSummary(data, period, new Date());
  const label = period === "week" ? "Ten tydzień" : "Ten miesiąc";
  const date = summary.start.toLocaleDateString("pl-PL");
  const signed = (n: number) =>
    `${n > 0 ? "+" : ""}${n.toFixed(1).replace(".", ",")}`;
  async function image() {
    const canvas = document.createElement("canvas");
    canvas.width = 1200;
    canvas.height = 340 + Math.max(1, summary.players.length) * 90;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Nie udało się przygotować grafiki.");
    ctx.fillStyle = "#131715";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#ff9955";
    ctx.fillRect(60, 60, 9, 100);
    ctx.fillStyle = "#f6f6ef";
    ctx.font = "bold 38px sans-serif";
    ctx.fillText("KNUROWSKA LIGA DŻENTELMENÓW", 95, 95, 1030);
    ctx.font = "bold 52px sans-serif";
    ctx.fillText(label, 95, 160, 1030);
    ctx.font = "28px sans-serif";
    ctx.fillStyle = "#b9c5bc";
    ctx.fillText(`Od ${date} · ${summary.sets.length} setów`, 95, 215, 1030);
    let y = 300;
    for (const p of summary.players) {
      ctx.fillStyle = "#f6f6ef";
      ctx.font = "bold 30px sans-serif";
      ctx.fillText(p.name, 65, y, 550);
      ctx.textAlign = "right";
      ctx.font = "28px sans-serif";
      ctx.fillText(
        `${p.sets} setów · ${p.wins}/${p.losses} · ${signed(p.change)} ELO`,
        1135,
        y,
        560,
      );
      ctx.textAlign = "left";
      y += 90;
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
      const url = URL.createObjectURL(await image());
      const a = document.createElement("a");
      a.href = url;
      a.download = `podsumowanie-${period}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  async function share() {
    setError("");
    try {
      const file = new File([await image()], `podsumowanie-${period}.png`, {
        type: "image/png",
      });
      if (!navigator.canShare?.({ files: [file] })) {
        await download();
        return;
      }
      await navigator.share({ title: label, files: [file] });
    } catch (e) {
      if ((e as Error).name !== "AbortError")
        setError("Nie udało się udostępnić. Możesz pobrać grafikę.");
    }
  }
  return (
    <section className="panel period-panel">
      <div className="section-header">
        <h2>Podsumowanie okresu</h2>
        <label className="field">
          Okres
          <select
            value={period}
            onChange={(e) => setPeriod(e.target.value as Period)}
          >
            <option value="week">Ten tydzień</option>
            <option value="month">Ten miesiąc</option>
          </select>
        </label>
      </div>
      <p>
        Od {date} · {summary.sets.length} rozegranych setów
      </p>
      {summary.players.length ? (
        <>
          <p>
            Najaktywniejsi:{" "}
            {summary.players
              .filter((p) => p.sets === summary.players[0].sets)
              .map((p) => p.name)
              .join(", ")}{" "}
            ({summary.players[0].sets} setów).
          </p>
          <div className="insight-list">
            {summary.players.map((p) => (
              <div className="insight-row" key={p.id}>
                <strong>{p.name}</strong>
                <span>
                  {p.sets} setów · {p.wins} wygr. / {p.losses} przeg. ·{" "}
                  {signed(p.change)} ELO
                </span>
              </div>
            ))}
          </div>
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
        </>
      ) : (
        <p>W tym okresie nie rozegrano jeszcze seta.</p>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
