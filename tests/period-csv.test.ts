import { describe, expect, it } from "vitest";
import { periodSummary, positionHistory } from "../src/period";
import { resultsCsv } from "../src/csv";
import type { LeagueData, RatedSet, User } from "../server/types";
const users = [
  { id: "a", name: "Ala", active: 1 },
  { id: "b", name: "=CMD()", active: 1 },
  { id: "c", name: "Celina", active: 0 },
] as User[];
const make = (
  id: string,
  date: string,
  a: string,
  b: string,
  sa: number,
  sb: number,
  ra: number,
  rb: number,
  d: number,
) =>
  ({
    id,
    meeting_id: "m",
    meeting_title: 'Test; "sesja"',
    position: Number(id),
    player_a: a,
    player_b: b,
    score_a: sa,
    score_b: sb,
    rating_a: ra,
    rating_b: rb,
    delta_a: d,
    delta_b: -d,
    created_by: a,
    created_at: date,
    played_at: date,
    cancelled: 0,
  }) as RatedSet;
const recent = make(
  "2",
  "2026-11-25T12:00:00Z",
  "a",
  "b",
  8,
  11,
  1016,
  984,
  -17.5,
);
const earlier = make(
  "1",
  "2026-11-03T12:00:00Z",
  "a",
  "b",
  11,
  9,
  1000,
  1000,
  16,
);
const data = { users, sets: [recent, earlier] } as LeagueData;
describe("okresy i miejsca", () => {
  it("liczy bieżący tydzień i miesiąc według daty rozegrania", () => {
    expect(
      periodSummary(data, "week", new Date(2026, 10, 27, 15)).sets.map(
        (s) => s.id,
      ),
    ).toEqual(["2"]);
    expect(
      periodSummary(data, "month", new Date(2026, 10, 27, 15)).players.find(
        (p) => p.id === "a",
      ),
    ).toMatchObject({ sets: 2, wins: 1, losses: 1, change: -1.5 });
  });
  it("liczy miejsca z ELO i wygranych, wśród aktywnych graczy", () => {
    expect(positionHistory(data, "a")).toEqual([2, 1, 2]);
  });
  it("eksport CSV zabezpiecza pola tekstowe przed formułami i cytuje separator", () => {
    const csv = resultsCsv(data);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain("'=CMD()");
    expect(csv).toContain('"Test; ""sesja"""');
    expect(csv).toContain('"-17,5"');
  });
});
