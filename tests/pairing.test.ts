import { describe, expect, it } from "vitest";
import { suggestPair } from "../src/pairing";
const s = (a: string, b: string, position: number) => ({
  player_a: a,
  player_b: b,
  position,
});
describe("podpowiedź pary w sesji", () => {
  it("rotuje trzy osoby każdy z każdym i nie narzuca gry", () => {
    const players = ["a", "b", "c"];
    expect(suggestPair(players, [])).toEqual(["a", "b"]);
    expect(suggestPair(players, [s("a", "b", 1)])).toEqual(["a", "c"]);
    expect(suggestPair(players, [s("a", "b", 1), s("a", "c", 2)])).toEqual([
      "b",
      "c",
    ]);
    expect(
      suggestPair(players, [s("a", "b", 1), s("a", "c", 2), s("b", "c", 3)]),
    ).toEqual(["a", "b"]);
  });
  it("uwzględnia powtórki i wybiera zaniedbane pary", () =>
    expect(
      suggestPair(["a", "b", "c"], [s("a", "b", 1), s("a", "b", 2)]),
    ).toEqual(["a", "c"]));
  it("dla dwóch osób proponuje tę samą parę", () =>
    expect(suggestPair(["a", "b"], [s("a", "b", 1)])).toEqual(["a", "b"]));
  it("respektuje kolejność pozycji i brak wystarczającego składu", () => {
    expect(suggestPair(["a"], [])).toBeNull();
    expect(
      suggestPair(["a", "b", "c"], [s("a", "c", 2), s("a", "b", 1)]),
    ).toEqual(["b", "c"]);
  });
});
