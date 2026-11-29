import { describe, expect, it } from "vitest";
import {
  hashPassword,
  secretEqual,
  validatePassword,
  verifyPassword,
} from "../server/auth";
describe("hasła", () => {
  it("przechowuje wersjonowany hash z losową solą i weryfikuje hasło", async () => {
    const first = await hashPassword("Moja długa fraza 2026!"),
      second = await hashPassword("Moja długa fraza 2026!");
    expect(first).not.toBe(second);
    expect(first).not.toContain("Moja");
    expect(await verifyPassword("Moja długa fraza 2026!", first)).toBe(true);
    expect(await verifyPassword("Inne hasło 2026!", first)).toBe(false);
  }, 20_000);
  it("odrzuca za krótkie i zbyt długie hasła", () => {
    expect(() => validatePassword("krótkie")).toThrow();
    expect(() => validatePassword("x".repeat(129))).toThrow();
    expect(() => validatePassword("moja długa fraza")).not.toThrow();
  });
  it("porównuje sekrety o różnych długościach", () => {
    expect(secretEqual("abc", "abc")).toBe(true);
    expect(secretEqual("abc", "abcd")).toBe(false);
    expect(secretEqual("abc", "abd")).toBe(false);
  });
});
