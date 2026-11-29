import { describe, expect, it } from "vitest";
import { sessionSummary, leagueRecords, earnedBadges } from "../src/insights";
import { canUndoSet } from "../server/undo";
import type { RatedSet, User } from "../server/types";
const users = [
  { id: "a", name: "Ala" },
  { id: "b", name: "Bartek" },
  { id: "c", name: "Celina" },
] as User[];
const set = (
  id: string,
  a: string,
  b: string,
  sa: number,
  sb: number,
  da: number,
): RatedSet => ({
  id,
  player_a: a,
  player_b: b,
  score_a: sa,
  score_b: sb,
  delta_a: da,
  delta_b: -da,
  rating_a: 1000,
  rating_b: 1000,
  position: Number(id),
  created_by: "a",
  created_at: "2026-11-29T12:00:00.000Z",
  cancelled: 0,
  meeting_id: "m",
  meeting_title: "Test",
  played_at: "2026-11-29T12:00:00.000Z",
});
const games = [
  set("1", "a", "b", 11, 5, 18),
  set("2", "b", "a", 10, 12, -15),
  set("3", "c", "a", 15, 13, 17),
];
describe("podsumowanie i rekordy", () => {
  it("sumuje ELO, bilans i łączy pary bez względu na ich kolejność", () => {
    const result = sessionSummary(games, users);
    expect(result.players.find((p) => p.id === "a")).toMatchObject({
      wins: 2,
      losses: 1,
      change: 16,
    });
    expect(result.pairs.find((p) => p.a === "a" && p.b === "b")).toMatchObject({
      winsA: 2,
      winsB: 0,
    });
    expect(result.closest.id).toBe("3");
  });
  it("liczy rekordy chronologicznie i bez fikcyjnych danych", () => {
    expect(leagueRecords([], users)).toEqual([]);
    const records = leagueRecords([...games].reverse(), users);
    expect(records[0].value).toContain("Ala · 2");
    expect(records[1].value).toContain("15:13");
    expect(records[2].value).toContain("+18,0");
  });
  it("pokazuje uczestnika bez setów i przyznaje tylko zdobyte odznaczenia", () => {
    const summary = sessionSummary([games[0]], users, ["a", "b", "c"]);
    expect(summary.players.find((p) => p.id === "c")).toMatchObject({
      wins: 0,
      losses: 0,
      change: 0,
    });
    const badges = earnedBadges([...games].reverse(), users);
    expect(badges.find((p) => p.id === "a")?.badges).toContain(
      "Wygrana na przewagi",
    );
    expect(badges.find((p) => p.id === "b")?.badges).not.toContain(
      "Pierwsza wygrana",
    );
  });
});
describe("cofanie własnego seta", () => {
  const result = games[0],
    time = Date.parse(result.created_at);
  it("działa tylko dla autora i najnowszego seta przez mniej niż minutę", () => {
    expect(canUndoSet(result, "a", "1", time + 59999)).toBe(true);
    expect(canUndoSet(result, "a", "1", time + 60000)).toBe(false);
    expect(canUndoSet(result, "b", "1", time + 1)).toBe(false);
    expect(canUndoSet(result, "a", "2", time + 1)).toBe(false);
    expect(canUndoSet(result, "a", "1", time - 1)).toBe(false);
  });
});
