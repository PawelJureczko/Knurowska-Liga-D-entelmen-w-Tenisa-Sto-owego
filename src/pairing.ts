import type { RatedSet } from "../server/types";

/** Suggest a pair with the fewest head-to-head sets, then balance time at the table. */
export function suggestPair(
  players: string[],
  sets: Pick<RatedSet, "player_a" | "player_b" | "position">[],
): [string, string] | null {
  if (players.length < 2) return null;
  const games = new Map(players.map((id) => [id, 0]));
  const last = new Map(players.map((id) => [id, -1]));
  const pairs = new Map<string, number>();
  const ordered = [...sets].sort((a, b) => a.position - b.position);
  const key = (a: string, b: string) => [a, b].sort().join(":");
  ordered.forEach((set, index) => {
    for (const id of [set.player_a, set.player_b])
      if (games.has(id)) {
        games.set(id, games.get(id)! + 1);
        last.set(id, index);
      }
    const pair = key(set.player_a, set.player_b);
    pairs.set(pair, (pairs.get(pair) || 0) + 1);
  });
  const candidates: { pair: [string, string]; score: number[] }[] = [];
  for (let i = 0; i < players.length; i++)
    for (let j = i + 1; j < players.length; j++) {
      const a = players[i],
        b = players[j];
      candidates.push({
        pair: [a, b],
        score: [
          pairs.get(key(a, b)) || 0,
          games.get(a)! + games.get(b)!,
          Math.max(last.get(a)!, last.get(b)!),
          i,
          j,
        ],
      });
    }
  candidates.sort((a, b) => {
    for (let i = 0; i < a.score.length; i++) {
      const d = a.score[i] - b.score[i];
      if (d) return d;
    }
    return 0;
  });
  return candidates[0].pair;
}
