import type { LeagueData } from "../server/types";
export type Period = "week" | "month";
export function periodSummary(data: LeagueData, period: Period, now: Date) {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (period === "week")
    start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  else start.setDate(1);
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const sets = data.sets.filter((s) => {
    const d = new Date(s.played_at);
    return d >= start && d < end;
  });
  const players = data.users
    .map((u) => {
      const own = sets.filter(
        (s) => s.player_a === u.id || s.player_b === u.id,
      );
      const wins = own.filter((s) =>
        s.player_a === u.id ? s.score_a > s.score_b : s.score_b > s.score_a,
      ).length;
      const change = own.reduce(
        (sum, s) => sum + (s.player_a === u.id ? s.delta_a : s.delta_b),
        0,
      );
      return {
        id: u.id,
        name: u.name,
        sets: own.length,
        wins,
        losses: own.length - wins,
        change,
      };
    })
    .filter((p) => p.sets)
    .sort(
      (a, b) =>
        b.sets - a.sets ||
        b.wins - a.wins ||
        a.name.localeCompare(b.name, "pl"),
    );
  return { start, end, sets, players };
}
export function positionHistory(data: LeagueData, playerId: string) {
  const ratings = new Map(data.users.map((u) => [u.id, 1000]));
  const wins = new Map(data.users.map((u) => [u.id, 0]));
  const getPosition = () =>
    data.users
      .filter((u) => u.active || u.id === playerId)
      .sort(
        (a, b) =>
          ratings.get(b.id)! - ratings.get(a.id)! ||
          wins.get(b.id)! - wins.get(a.id)! ||
          a.name.localeCompare(b.name, "pl"),
      )
      .findIndex((u) => u.id === playerId) + 1;
  const result = [getPosition()];
  for (const set of [...data.sets].reverse()) {
    ratings.set(set.player_a, set.rating_a + set.delta_a);
    ratings.set(set.player_b, set.rating_b + set.delta_b);
    const winner = set.score_a > set.score_b ? set.player_a : set.player_b;
    wins.set(winner, (wins.get(winner) || 0) + 1);
    result.push(getPosition());
  }
  return result;
}
