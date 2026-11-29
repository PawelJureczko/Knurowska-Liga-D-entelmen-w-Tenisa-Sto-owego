import { digest, secretEqual } from "./auth";

type Candidate = {
  title: string;
  location: string;
  event_date: string;
  event_time: string | null;
  source_url: string;
  source_name: string;
  evidence: string;
  verification?: "verified" | "unverified";
};

export function validCandidate(value: unknown): value is Candidate {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const c = value as Record<string, unknown>;
  if (
    c.verification !== undefined &&
    c.verification !== "verified" &&
    c.verification !== "unverified"
  )
    return false;
  const limited = (key: string, max: number) =>
    typeof c[key] === "string" && !!c[key].trim() && c[key].length <= max;
  if (
    !limited("title", 200) ||
    !limited("location", 200) ||
    !limited("source_name", 100) ||
    !limited("evidence", 1000) ||
    !limited("source_url", 2048) ||
    !limited("event_date", 10)
  )
    return false;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(c.event_date as string)) return false;
  const d = new Date(`${c.event_date}T00:00:00Z`);
  if (
    Number.isNaN(d.getTime()) ||
    d.toISOString().slice(0, 10) !== c.event_date
  )
    return false;
  if (
    c.event_time !== null &&
    (typeof c.event_time !== "string" ||
      !/^([01]\d|2[0-3]):[0-5]\d$/.test(c.event_time))
  )
    return false;
  try {
    const url = new URL(c.source_url as string);
    return (
      url.protocol === "https:" &&
      !!url.hostname &&
      !url.username &&
      !url.password
    );
  } catch {
    return false;
  }
}

export async function tournamentImport(
  request: Request,
  db: D1Database,
  secret?: string,
): Promise<Response> {
  const header = request.headers.get("authorization") || "";
  const supplied = header.startsWith("Bearer ") ? header.slice(7) : "";
  const reply = (body: unknown, status = 200) =>
    Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
  if (!secret || !supplied || !secretEqual(supplied, secret))
    return reply({ error: "Unauthorized" }, 401);
  if (request.method === "GET") {
    const rows = await db
      .prepare(
        "SELECT id, title, location, event_date, event_time, source_url, source_name, evidence, verification FROM tournaments WHERE event_date >= ? ORDER BY event_date,title LIMIT 500",
      )
      .bind(new Date().toISOString().slice(0, 10))
      .all();
    return reply({ tournaments: rows.results });
  }
  if (request.method !== "POST")
    return reply({ error: "Method not allowed" }, 405);
  if (
    !request.headers
      .get("content-type")
      ?.toLowerCase()
      .startsWith("application/json")
  )
    return reply({ error: "JSON required" }, 415);
  const raw = await request.text();
  if (raw.length > 40000) return reply({ error: "Request too large" }, 413);
  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    return reply({ error: "Invalid JSON" }, 400);
  }
  if (
    !Array.isArray(payload) ||
    payload.length < 1 ||
    payload.length > 20 ||
    !payload.every(validCandidate)
  )
    return reply({ error: "Invalid tournament data" }, 400);
  const now = new Date().toISOString();
  const statements = await Promise.all(
    payload.map(async (c: Candidate) => {
      const id = await digest(`${c.source_url}|${c.event_date}`);
      return db
        .prepare(
          "INSERT INTO tournaments (id,source_url,source_name,title,location,event_date,event_time,evidence,discovered_at,updated_at,verification) VALUES (?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING",
        )
        .bind(
          id,
          c.source_url,
          c.source_name.trim(),
          c.title.trim(),
          c.location.trim(),
          c.event_date,
          c.event_time,
          c.evidence.trim(),
          now,
          now,
          c.verification ?? "unverified",
        );
    }),
  );
  const results = await db.batch(statements);
  return reply({
    added: results.reduce((n, r) => n + (r.meta.changes || 0), 0),
    submitted: payload.length,
  });
}
