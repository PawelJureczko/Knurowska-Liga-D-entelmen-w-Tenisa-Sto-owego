import type { Meeting, RankedUser, RatedSet, SetRow, User } from "./types";
export const INITIAL_RATING = 1000;
export const K = 32;
export function validScore(a: number, b: number): boolean {
  if (
    !Number.isSafeInteger(a) ||
    !Number.isSafeInteger(b) ||
    a < 0 ||
    b < 0 ||
    a > 999 ||
    b > 999
  )
    return false;
  const high = Math.max(a, b),
    low = Math.min(a, b);
  return (high === 11 && low <= 9) || (high > 11 && high - low === 2);
}
export function eloDelta(
  ratingA: number,
  ratingB: number,
  scoreA: number,
  scoreB: number,
): number {
  if (!validScore(scoreA, scoreB)) throw new Error("Nieprawidłowy wynik seta");
  const expected = 1 / (1 + 10 ** ((ratingB - ratingA) / 400));
  const multiplier = 1 + Math.min(0.5, (Math.abs(scoreA - scoreB) - 2) / 18);
  return K * multiplier * ((scoreA > scoreB ? 1 : 0) - expected);
}
export function calculateLeague(
  users: User[],
  meetings: Meeting[],
  sets: SetRow[],
): { ranking: RankedUser[]; sets: RatedSet[] } {
  const players = new Map(
    users.map((user) => [
      user.id,
      {
        ...user,
        rating: INITIAL_RATING,
        wins: 0,
        losses: 0,
        sets: 0,
        lastDelta: 0,
        streak: 0,
      },
    ]),
  );
  const meetingById = new Map(
    meetings.filter((m) => !m.cancelled).map((m) => [m.id, m]),
  );
  const ordered = sets
    .filter((s) => !s.cancelled && meetingById.has(s.meeting_id))
    .sort((a, b) => {
      const ma = meetingById.get(a.meeting_id)!,
        mb = meetingById.get(b.meeting_id)!;
      return (
        ma.played_at.localeCompare(mb.played_at) ||
        ma.created_at.localeCompare(mb.created_at) ||
        ma.id.localeCompare(mb.id) ||
        a.position - b.position ||
        a.id.localeCompare(b.id)
      );
    });
  const rated: RatedSet[] = [];
  for (const set of ordered) {
    const a = players.get(set.player_a),
      b = players.get(set.player_b),
      meeting = meetingById.get(set.meeting_id)!;
    if (!a || !b) throw new Error("Wynik wskazuje nieistniejącego zawodnika");
    const delta = eloDelta(a.rating, b.rating, set.score_a, set.score_b);
    rated.push({
      ...set,
      rating_a: a.rating,
      rating_b: b.rating,
      delta_a: delta,
      delta_b: -delta,
      meeting_title: meeting.title,
      played_at: meeting.played_at,
    });
    a.rating += delta;
    b.rating -= delta;
    a.lastDelta = delta;
    b.lastDelta = -delta;
    a.sets++;
    b.sets++;
    if (set.score_a > set.score_b) {
      a.wins++;
      b.losses++;
      a.streak = Math.max(a.streak, 0) + 1;
      b.streak = Math.min(b.streak, 0) - 1;
    } else {
      b.wins++;
      a.losses++;
      b.streak = Math.max(b.streak, 0) + 1;
      a.streak = Math.min(a.streak, 0) - 1;
    }
  }
  return {
    ranking: [...players.values()].sort(
      (a, b) =>
        b.rating - a.rating ||
        b.wins - a.wins ||
        a.name.localeCompare(b.name, "pl"),
    ),
    sets: rated,
  };
}
