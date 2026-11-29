import type { RatedSet, User } from "../server/types";

export function sessionSummary(
  sets: RatedSet[],
  users: User[],
  participants: string[] = [],
) {
  const ids = [
    ...new Set([
      ...participants,
      ...sets.flatMap((s) => [s.player_a, s.player_b]),
    ]),
  ];
  const players = ids.map((id) => {
    const own = sets.filter((s) => s.player_a === id || s.player_b === id);
    const wins = own.filter((s) =>
      s.player_a === id ? s.score_a > s.score_b : s.score_b > s.score_a,
    ).length;
    const change = own.reduce(
      (sum, s) => sum + (s.player_a === id ? s.delta_a : s.delta_b),
      0,
    );
    return {
      id,
      name: users.find((u) => u.id === id)?.name || "Zawodnik",
      wins,
      losses: own.length - wins,
      change,
    };
  });
  const pairs = new Map<
    string,
    { a: string; b: string; winsA: number; winsB: number }
  >();
  for (const s of sets) {
    const [a, b] = [s.player_a, s.player_b].sort();
    const key = JSON.stringify([a, b]);
    const pair = pairs.get(key) || { a, b, winsA: 0, winsB: 0 };
    const winner = s.score_a > s.score_b ? s.player_a : s.player_b;
    if (winner === a) pair.winsA++;
    else pair.winsB++;
    pairs.set(key, pair);
  }
  const closest = [...sets].sort(
    (a, b) =>
      Math.abs(a.score_a - a.score_b) - Math.abs(b.score_a - b.score_b) ||
      b.score_a + b.score_b - (a.score_a + a.score_b),
  )[0];
  return { players, pairs: [...pairs.values()], closest };
}

export function leagueRecords(sets: RatedSet[], users: User[]) {
  if (!sets.length) return [];
  const names = (id: string) =>
    users.find((u) => u.id === id)?.name || "Zawodnik";
  let longestStreak = 0,
    holder = "",
    bestGain = -Infinity,
    gainHolder = "";
  const streak = new Map<string, number>();
  const beaten = new Set<string>();
  const firstWins: string[] = [];
  for (const s of [...sets].reverse()) {
    const winner = s.score_a > s.score_b ? s.player_a : s.player_b;
    const loser = winner === s.player_a ? s.player_b : s.player_a;
    streak.set(winner, (streak.get(winner) || 0) + 1);
    streak.set(loser, 0);
    if (streak.get(winner)! > longestStreak) {
      longestStreak = streak.get(winner)!;
      holder = winner;
    }
    const gain = winner === s.player_a ? s.delta_a : s.delta_b;
    if (gain > bestGain) {
      bestGain = gain;
      gainHolder = winner;
    }
    const key = JSON.stringify([winner, loser]);
    if (!beaten.has(key)) {
      beaten.add(key);
      firstWins.push(`${names(winner)} pokonał(a) ${names(loser)}`);
    }
  }
  const longest = [...sets].sort(
    (a, b) => b.score_a + b.score_b - a.score_a - a.score_b,
  )[0];
  return [
    {
      title: "Najdłuższa seria zwycięstw",
      value: `${names(holder)} · ${longestStreak}`,
    },
    {
      title: "Najdłuższy set",
      value: `${longest.score_a}:${longest.score_b} · ${names(longest.player_a)} / ${names(longest.player_b)}`,
    },
    {
      title: "Największy zysk ELO w secie",
      value: `${names(gainHolder)} · +${bestGain.toFixed(1).replace(".", ",")}`,
    },
    {
      title: "Pierwsze zwycięstwa nad rywalami",
      value: firstWins.reverse().join("; "),
    },
  ];
}

export function earnedBadges(sets: RatedSet[], users: User[]) {
  return users.flatMap((user) => {
    const own = [...sets]
      .reverse()
      .filter((s) => s.player_a === user.id || s.player_b === user.id);
    if (!own.length) return [];
    const won = (s: RatedSet) =>
      s.player_a === user.id ? s.score_a > s.score_b : s.score_b > s.score_a;
    let streak = 0,
      bestStreak = 0;
    for (const s of own) {
      streak = won(s) ? streak + 1 : 0;
      bestStreak = Math.max(bestStreak, streak);
    }
    const badges = [
      "Pierwszy set",
      ...(own.some(won) ? ["Pierwsza wygrana"] : []),
      ...(bestStreak >= 3 ? ["Trzy wygrane z rzędu"] : []),
      ...(own.some((s) => won(s) && Math.max(s.score_a, s.score_b) > 11)
        ? ["Wygrana na przewagi"]
        : []),
    ];
    return [{ id: user.id, name: user.name, badges }];
  });
}
