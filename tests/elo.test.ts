import { describe, expect, it } from "vitest";
import { calculateLeague, eloDelta, validScore } from "../server/elo";
import type { Meeting, SetRow, User } from "../server/types";
const user = (id: string): User => ({
  id,
  name: id,
  username: id,
  role: "player",
  active: 1,
  must_change_password: 0,
  created_at: "2026-01-01",
});
const meeting = (id: string, played_at: string): Meeting => ({
  id,
  title: id,
  played_at,
  location: "",
  created_by: "a",
  cancelled: 0,
  created_at: played_at,
  participants_json: null,
});
const set = (
  id: string,
  meeting_id: string,
  player_a = "a",
  player_b = "b",
  score_a = 11,
  score_b = 9,
): SetRow => ({
  id,
  meeting_id,
  player_a,
  player_b,
  score_a,
  score_b,
  position: 1,
  cancelled: 0,
  created_by: "a",
  created_at: "2026-11-29",
});
describe("zakończone sety do 11", () => {
  it.each([
    [11, 0],
    [11, 9],
    [12, 10],
    [13, 11],
    [9, 11],
    [98, 100],
  ])("akceptuje %i:%i", (a, b) => expect(validScore(a, b)).toBe(true));
  it.each([
    [10, 8],
    [11, 10],
    [12, 9],
    [0, 0],
    [-1, 11],
    [11, 1.5],
    [9999, 9997],
    [NaN, 11],
    [11, Infinity],
  ])("odrzuca %s:%s", (a, b) => expect(validScore(a, b)).toBe(false));
});
describe("ELO zależne od wyniku seta", () => {
  it("odtwarza ustalone przykłady", () => {
    expect(eloDelta(1000, 1000, 11, 9)).toBe(16);
    expect(eloDelta(1000, 1000, 11, 0)).toBe(24);
    expect(eloDelta(1000, 1000, 11, 5)).toBeCloseTo(19.5555556);
  });
  it("zwiększa nagrodę za pokonanie silniejszego gracza", () => {
    expect(eloDelta(900, 1100, 11, 9)).toBeGreaterThan(
      eloDelta(1000, 1000, 11, 9),
    );
  });
  it("jest symetryczne po zamianie graczy", () => {
    expect(eloDelta(940, 1250, 11, 4)).toBeCloseTo(
      -eloDelta(1250, 940, 4, 11),
      10,
    );
  });
  it("traktuje grę na przewagi jak zwycięstwo różnicą dwóch punktów", () =>
    expect(eloDelta(1000, 1000, 18, 16)).toBe(16));
  it("odrzuca nieprawidłowy wynik przed obliczeniem", () =>
    expect(() => eloDelta(1000, 1000, 11, 10)).toThrow());
});
describe("odtwarzanie historii ligi", () => {
  const users = [user("a"), user("b"), user("c")];
  const meetings = [
    meeting("early", "2026-11-01T18:00:00Z"),
    meeting("late", "2026-11-20T18:00:00Z"),
  ];
  it("starszy wpis przelicza późniejszy set i rating trzeciego gracza", () => {
    const late = set("late", "late", "b", "c");
    const before = calculateLeague(users, meetings, [late]);
    const after = calculateLeague(users, meetings, [
      late,
      set("early", "early"),
    ]);
    expect(after.sets.map((s) => s.id)).toEqual(["early", "late"]);
    expect(after.ranking.find((u) => u.id === "c")!.rating).not.toBe(
      before.ranking.find((u) => u.id === "c")!.rating,
    );
    expect(after.ranking.reduce((sum, u) => sum + u.rating, 0)).toBeCloseTo(
      3000,
      10,
    );
  });
  it("anulowanie spotkania usuwa wpływ jego setów", () => {
    const result = calculateLeague(
      users,
      [{ ...meetings[0], cancelled: 1 }],
      [set("s", "early")],
    );
    expect(result.sets).toHaveLength(0);
    expect(result.ranking.every((p) => p.rating === 1000)).toBe(true);
  });
  it("anulowanie starego seta przywraca późniejsze wyniki do właściwego stanu", () => {
    const late = set("late", "late", "b", "c");
    const original = calculateLeague(users, meetings, [late]);
    const corrected = calculateLeague(users, meetings, [
      late,
      { ...set("early", "early"), cancelled: 1 },
    ]);
    expect(corrected.ranking).toEqual(original.ranking);
  });
  it("kolejność wewnątrz spotkania zależy od pozycji, a nie kolejności wejściowej", () => {
    const first = set("one", "early"),
      second = { ...set("two", "early", "b", "c"), position: 2 };
    expect(
      calculateLeague(users, meetings, [second, first]).sets.map((s) => s.id),
    ).toEqual(["one", "two"]);
  });
  it("zachowuje historię nieaktywnych zawodników", () => {
    const result = calculateLeague(
      [{ ...users[0], active: 0 }, ...users.slice(1)],
      meetings,
      [set("s", "early")],
    );
    expect(result.ranking.find((p) => p.id === "a")!.rating).toBe(1016);
  });
});
