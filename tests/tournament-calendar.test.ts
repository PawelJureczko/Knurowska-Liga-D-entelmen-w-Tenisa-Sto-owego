import { describe, expect, it } from "vitest";
import {
  groundedDate,
  parsePingpongCalendar,
  validateCandidate,
} from "../server/tournament-scan";
import { tournamentIcs } from "../src/tournament-calendar";
const text =
  "Zapraszamy na Otwarty Turniej Tenisa Stołowego. 15 grudnia 2026 w Knurów odbędzie się turniej.";
const input = {
  is_tournament: true,
  title: "Otwarty Turniej Tenisa Stołowego",
  event_date: "2026-12-15",
  location: "Knurów",
  evidence: "15 grudnia 2026 w Knurów odbędzie się turniej.",
};
describe("walidacja wydarzenia", () => {
  it("akceptuje tylko datę, miejscowość i nazwę potwierdzoną w tekście", () => {
    expect(validateCandidate(input, text, "2026-11-29")).toMatchObject({
      event_date: "2026-12-15",
      location: "Knurów",
    });
    expect(
      validateCandidate(
        { ...input, event_date: "2026-12-16" },
        text,
        "2026-11-29",
      ),
    ).toBeNull();
    expect(
      validateCandidate({ ...input, location: "Gliwice" }, text, "2026-11-29"),
    ).toBeNull();
    expect(
      validateCandidate(
        { ...input, evidence: "15 grudnia 2026 w Knurów zmyślone" },
        text,
        "2026-11-29",
      ),
    ).toBeNull();
    expect(
      validateCandidate(
        { ...input, title: "Fałszywy turniej" },
        text,
        "2026-11-29",
      ),
    ).toBeNull();
    expect(validateCandidate(input, text, "2026-12-16")).toBeNull();
  });
  it("nie przyjmuje błędnych dat", () => {
    expect(groundedDate("Turniej 31.02.2026", "2026-02-31")).toBe(false);
    expect(groundedDate("Turniej 5.12.2026", "2026-12-05")).toBe(true);
  });
});
describe("eksport ICS", () => {
  it("zapisuje wydarzenie całodniowe i nie wymyśla godziny", () => {
    const result = tournamentIcs(
      {
        id: "123",
        title: "Turniej, finał",
        location: "Knurów",
        event_date: "2026-12-31",
        event_time: null,
        source_url: "https://example.org/event",
        source_name: "Źródło",
        evidence: "cytat",
        discovered_at: "",
        updated_at: "",
        verification: "unverified",
      },
      new Date("2026-11-29T12:00:00Z"),
    );
    expect(result).toContain("DTSTART;VALUE=DATE:20261231\r\n");
    expect(result).toContain("DTEND;VALUE=DATE:20270101\r\n");
    expect(result).toContain("SUMMARY:Turniej\\, finał\r\n");
    expect(result).not.toContain("DTSTART;TZID");
    expect(result).toContain("Wydarzenie niepotwierdzone");
    expect(result).toContain("https://example.org/event");
  });
});

describe("terminarz PingPong.pl", () => {
  it("wybiera tylko przyszłe turnieje ze znaną datą i śląską miejscowością", () => {
    const page = `Terminy turniejów amatorskich rozgrywanych na Śląsku 2026 r.
      <table><tr><td>03.12</td><td><strong><u>Turniej Deblowy</u></strong> Tychy, hala</td></tr>
      <tr><td>?.12.</td><td><strong>Turniej</strong> Chorzów</td></tr>
      <tr><td>06.12.</td><td><strong>Turniej</strong> Kraków</td></tr>
      <tr><td>31.02.</td><td><strong>Turniej</strong> Tychy</td></tr></table>`;
    expect(parsePingpongCalendar(page, "2026-11-29")).toMatchObject([
      { title: "Turniej Deblowy", location: "Tychy", event_date: "2026-12-03" },
    ]);
    expect(parsePingpongCalendar(page, "2027-01-01")).toEqual([]);
    expect(
      parsePingpongCalendar(
        page.replace("2026 r.", "nieznany rok"),
        "2026-11-29",
      ),
    ).toEqual([]);
  });
});
