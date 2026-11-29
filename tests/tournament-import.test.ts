import { describe, expect, it, vi } from "vitest";
import { tournamentImport, validCandidate } from "../server/tournament-import";

const event = {
  title: "Turniej",
  location: "Knurów",
  event_date: "2027-01-20",
  event_time: null,
  source_url: "https://example.org/tournament",
  source_name: "Organizator",
  evidence: "Komunikat organizatora",
};

describe("cloud tournament import", () => {
  it("requires valid dates, times and an HTTPS source", () => {
    expect(validCandidate(event)).toBe(true);
    expect(validCandidate({ ...event, event_date: "2027-02-30" })).toBe(false);
    expect(validCandidate({ ...event, event_time: "25:10" })).toBe(false);
    expect(validCandidate({ ...event, source_url: "http://example.org" })).toBe(
      false,
    );
    expect(validCandidate({ ...event, verification: "verified" })).toBe(true);
    expect(validCandidate({ ...event, verification: "bad" })).toBe(false);
  });
  it("rejects unauthenticated requests before accessing the database", async () => {
    const prepare = vi.fn();
    const db = { prepare } as unknown as D1Database;
    const request = new Request(
      "https://league.example/api/tournament-import",
      {
        method: "POST",
        headers: { authorization: "Bearer wrong" },
        body: "[]",
      },
    );
    expect((await tournamentImport(request, db, "correct")).status).toBe(401);
    expect(prepare).not.toHaveBeenCalled();
  });
  it("validates a whole batch before preparing any inserts", async () => {
    const prepare = vi.fn();
    const db = { prepare } as unknown as D1Database;
    const request = new Request(
      "https://league.example/api/tournament-import",
      {
        method: "POST",
        headers: {
          authorization: "Bearer correct",
          "content-type": "application/json",
        },
        body: JSON.stringify([event, { ...event, event_date: "bad" }]),
      },
    );
    expect((await tournamentImport(request, db, "correct")).status).toBe(400);
    expect(prepare).not.toHaveBeenCalled();
  });
});
