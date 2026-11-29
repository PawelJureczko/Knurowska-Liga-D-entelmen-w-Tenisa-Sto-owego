import type { LeagueData } from "../server/types";

export function resultsCsv(data: LeagueData) {
  const cell = (value: string | number) => {
    let text =
      typeof value === "number" ? String(value).replace(".", ",") : value;
    if (typeof value === "string" && /^[\s\u0000-\u001f]*[=+\-@]/.test(text))
      text = `'${text}`;
    return `"${text.replace(/"/g, '""')}"`;
  };
  const names = new Map(data.users.map((u) => [u.id, u.name]));
  const rows: (string | number)[][] = [
    [
      "Data sesji",
      "Sesja",
      "Set",
      "Zawodnik",
      "Punkty",
      "Przeciwnik",
      "Punkty przeciwnika",
      "Zmiana ELO zawodnika",
      "Wpisał",
    ],
  ];
  for (const set of [...data.sets].reverse())
    rows.push([
      new Date(set.played_at).toLocaleString("pl-PL"),
      set.meeting_title,
      set.position,
      names.get(set.player_a) || "Zawodnik",
      set.score_a,
      names.get(set.player_b) || "Zawodnik",
      set.score_b,
      Math.round(set.delta_a * 10) / 10,
      names.get(set.created_by) || "Zawodnik",
    ]);
  return "\uFEFF" + rows.map((row) => row.map(cell).join(";")).join("\r\n");
}
