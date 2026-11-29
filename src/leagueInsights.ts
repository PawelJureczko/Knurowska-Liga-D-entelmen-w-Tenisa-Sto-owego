import type { LeagueData, RatedSet, User } from "../server/types";

export function pointStats(sets: RatedSet[], playerId: string) {
  const own = sets.filter(
    (s) => s.player_a === playerId || s.player_b === playerId,
  );
  const results = own.map((s) =>
    s.player_a === playerId ? [s.score_a, s.score_b] : [s.score_b, s.score_a],
  );
  const points = results.reduce((sum, [a]) => sum + a, 0);
  const conceded = results.reduce((sum, [, b]) => sum + b, 0);
  const counts = new Map<string, number>();
  for (const [a, b] of results)
    counts.set(`${a}:${b}`, (counts.get(`${a}:${b}`) || 0) + 1);
  const most = [...counts].sort(
    (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
  )[0];
  const deuce = results.filter(([a, b]) => Math.max(a, b) > 11);
  return {
    count: own.length,
    average: own.length ? points / own.length : 0,
    balance: points - conceded,
    most,
    deuceWins: deuce.filter(([a, b]) => a > b).length,
    deuceCount: deuce.length,
  };
}
export function rematchOfMonth(sets: RatedSet[], now: Date) {
  const month = sets.filter((s) => {
    const d = new Date(s.played_at);
    return (
      d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear()
    );
  });
  const pairs = new Map<
    string,
    { a: string; b: string; winsA: number; winsB: number; latest: RatedSet }
  >();
  for (const s of month) {
    const [a, b] = [s.player_a, s.player_b].sort(),
      key = JSON.stringify([a, b]);
    const pair = pairs.get(key) || { a, b, winsA: 0, winsB: 0, latest: s };
    const winner = s.score_a > s.score_b ? s.player_a : s.player_b;
    if (winner === a) pair.winsA++;
    else pair.winsB++;
    pairs.set(key, pair);
  }
  return (
    [...pairs.values()]
      .filter((p) => p.winsA + p.winsB >= 2)
      .sort(
        (a, b) =>
          Math.abs(a.winsA - a.winsB) / (a.winsA + a.winsB) -
            Math.abs(b.winsA - b.winsB) / (b.winsA + b.winsB) ||
          b.winsA + b.winsB - a.winsA - a.winsB ||
          a.a.localeCompare(b.a) ||
          a.b.localeCompare(b.b),
      )[0] || null
  );
}
export function challenges(
  sets: RatedSet[],
  participants: string[],
  users: User[],
) {
  return participants.map((id) => {
    const own = sets.filter((s) => s.player_a === id || s.player_b === id);
    const opponents = new Set(
      own.map((s) => (s.player_a === id ? s.player_b : s.player_a)),
    );
    return {
      id,
      name: users.find((u) => u.id === id)?.name || "Zawodnik",
      metAll:
        participants.length >= 2 &&
        participants.filter((p) => p !== id).every((p) => opponents.has(p)),
      deuceWin: own.some(
        (s) =>
          Math.max(s.score_a, s.score_b) > 11 &&
          (s.player_a === id ? s.score_a > s.score_b : s.score_b > s.score_a),
      ),
    };
  });
}
export function sessionTimeline(data: LeagueData, meetingId: string) {
  const current = new Map(data.users.map((u) => [u.id, 1000]));
  const played = new Set<string>(),
    beaten = new Set<string>();
  const lead = () => {
    const ranked = [...current.entries()].sort((a, b) => b[1] - a[1]);
    return ranked.length &&
      (ranked.length === 1 || Math.abs(ranked[0][1] - ranked[1][1]) > 1e-8)
      ? ranked[0][0]
      : null;
  };
  return [...data.sets].reverse().flatMap((s) => {
    const previous = lead();
    const winner = s.score_a > s.score_b ? s.player_a : s.player_b;
    const loser = winner === s.player_a ? s.player_b : s.player_a;
    const key = JSON.stringify([winner, loser]);
    const notes: string[] = [];
    for (const id of [s.player_a, s.player_b])
      if (!played.has(id))
        notes.push(
          `${data.users.find((u) => u.id === id)?.name || "Zawodnik"}: pierwszy set`,
        );
    if (!beaten.has(key))
      notes.push(
        `${data.users.find((u) => u.id === winner)?.name || "Zawodnik"}: pierwsza wygrana z tym rywalem`,
      );
    played.add(s.player_a);
    played.add(s.player_b);
    beaten.add(key);
    current.set(s.player_a, s.rating_a + s.delta_a);
    current.set(s.player_b, s.rating_b + s.delta_b);
    const after = lead();
    if (after && after !== previous)
      notes.push(
        `Lider rankingu: ${data.users.find((u) => u.id === after)?.name || "Zawodnik"}`,
      );
    return s.meeting_id === meetingId ? [{ set: s, notes }] : [];
  });
}
