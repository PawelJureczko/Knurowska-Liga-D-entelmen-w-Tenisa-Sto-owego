export type Tournament = {
  id: string;
  title: string;
  location: string;
  event_date: string;
  event_time: string | null;
  source_url: string;
  source_name: string;
  evidence: string;
  discovered_at: string;
  updated_at: string;
  verification?: "verified" | "unverified";
};
const escape = (s: string) =>
  s
    .replace(/\\/g, "\\\\")
    .replace(/\r\n|\r|\n/g, "\\n")
    .replace(/,/g, "\\,")
    .replace(/;/g, "\\;");
export function tournamentIcs(event: Tournament, now = new Date()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(event.event_date))
    throw new Error("Niepoprawna data wydarzenia.");
  const [y, m, d] = event.event_date.split("-").map(Number);
  const next = new Date(Date.UTC(y, m - 1, d + 1));
  const end = next.toISOString().slice(0, 10).replace(/-/g, "");
  const date = event.event_date.replace(/-/g, "");
  const stamp = now
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}Z$/, "Z");
  const rows = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Knurowska Liga//Turnieje//PL",
    "CALSCALE:GREGORIAN",
    "BEGIN:VEVENT",
    `UID:${escape(event.id)}@knurowska-liga`,
    `DTSTAMP:${stamp}`,
    `DTSTART;VALUE=DATE:${date}`,
    `DTEND;VALUE=DATE:${end}`,
    `SUMMARY:${escape(event.title)}`,
    `LOCATION:${escape(event.location)}`,
    `DESCRIPTION:${escape(`${event.verification === "verified" ? "Wydarzenie potwierdzone" : "Wydarzenie niepotwierdzone — sprawdź datę i rok u organizatora"}. ${event.evidence}\nŹródło wydarzenia: ${event.source_url}\nGodzina do potwierdzenia.`)}`,
    `URL:${event.source_url}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return rows.join("\r\n") + "\r\n";
}
