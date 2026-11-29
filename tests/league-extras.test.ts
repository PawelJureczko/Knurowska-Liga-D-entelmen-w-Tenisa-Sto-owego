import { describe, expect, it } from "vitest";
import {
  challenges,
  pointStats,
  rematchOfMonth,
  sessionTimeline,
} from "../src/leagueInsights";
import type { LeagueData, RatedSet, User } from "../server/types";
const users = [
  { id: "a", name: "Ala" },
  { id: "b", name: "Bartek" },
  { id: "c", name: "Celina" },
] as User[];
const make = (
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
const first = make("1", "a", "b", 11, 9, 16),
  second = make("2", "b", "a", 12, 10, 16),
  third = make("3", "a", "c", 11, 5, 18);
const chronological = [first, second, third],
  newest = [...chronological].reverse();
describe("rozbudowane statystyki", () => {
  it("liczy punkty z perspektywy zawodnika i wynik na przewagi", () => {
    expect(pointStats(newest, "a")).toMatchObject({
      count: 3,
      average: 32 / 3,
      balance: 6,
      deuceCount: 1,
      deuceWins: 0,
    });
    expect(pointStats([], "a")).toMatchObject({ count: 0, deuceCount: 0 });
  });
  it("wybiera parę z co najmniej dwoma setami miesiąca oraz ostatni wynik", () => {
    const result = rematchOfMonth(newest, new Date("2026-11-30T12:00:00Z"));
    expect(result).toMatchObject({ a: "a", b: "b", winsA: 1, winsB: 1 });
    expect(result?.latest.id).toBe("2");
    expect(rematchOfMonth(newest, new Date("2026-12-30T12:00:00Z"))).toBeNull();
  });
  it("zalicza wyzwanie tylko po meczu ze wszystkimi uczestnikami", () => {
    const result = challenges(chronological, ["a", "b", "c"], users);
    expect(result.find((p) => p.id === "a")?.metAll).toBe(true);
    expect(result.find((p) => p.id === "b")).toMatchObject({
      metAll: false,
      deuceWin: true,
    });
  });
  it("buduje oś czasu w kolejności setów z prawdziwych zdarzeń", () => {
    const timeline = sessionTimeline(
      { users, sets: newest } as LeagueData,
      "m",
    );
    expect(timeline.map((e) => e.set.id)).toEqual(["1", "2", "3"]);
    expect(timeline[0].notes.join(" ")).toContain("pierwszy set");
    expect(
      sessionTimeline({ users, sets: newest } as LeagueData, "inny"),
    ).toEqual([]);
  });
});
