import { DurableObject } from "cloudflare:workers";
import { calculateLeague, validScore } from "./elo";
import { canUndoSet } from "./undo";
import { scanTournaments } from "./tournament-scan";
import { tournamentImport } from "./tournament-import";
import {
  digest,
  hashPassword,
  randomToken,
  secretEqual,
  validatePassword,
  verifyPassword,
} from "./auth";
import type { Meeting, SetRow, User } from "./types";
interface Env {
  DB: D1Database;
  LEAGUE: DurableObjectNamespace<League>;
  ASSETS: Fetcher;
  AI: Ai;
  SETUP_TOKEN?: string;
  TOURNAMENT_IMPORT_TOKEN?: string;
}
const USER_COLUMNS =
  "id, username, name, role, must_change_password, active, created_at, nickname, avatar_color";
class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
function fail(status: number, message: string): never {
  throw new ApiError(status, message);
}
function json(data: unknown, status = 200, headers: HeadersInit = {}) {
  return Response.json(data, {
    status,
    headers: { "Cache-Control": "no-store", ...headers },
  });
}
function text(value: unknown, field: string, max = 100): string {
  if (typeof value !== "string" || !value.trim() || value.trim().length > max)
    fail(400, `Pole „${field}” musi mieć od 1 do ${max} znaków.`);
  return value.trim();
}
function username(value: unknown) {
  const name = text(value, "Login", 32).toLowerCase();
  if (!/^[a-z0-9._-]{3,32}$/.test(name))
    fail(
      400,
      "Login: 3–32 znaki, litery a–z, cyfry, kropka, podkreślenie lub myślnik.",
    );
  return name;
}
function date(value: unknown) {
  const result = text(value, "Data i godzina", 40),
    parsed = new Date(result);
  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.getTime() > Date.now() + 5 * 60_000 ||
    parsed.getFullYear() < 2000
  )
    fail(400, "Podaj poprawną datę rozegrania, nie późniejszą niż teraz.");
  return parsed.toISOString();
}
function cookie(request: Request, token: string, clear = false) {
  return `league_session=${clear ? "" : token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${clear ? 0 : 60 * 60 * 24 * 30}${new URL(request.url).protocol === "https:" ? "; Secure" : ""}`;
}
function security(response: Response): Response {
  const result = new Response(response.body, response);
  result.headers.set("X-Content-Type-Options", "nosniff");
  result.headers.set("Referrer-Policy", "same-origin");
  result.headers.set("X-Frame-Options", "DENY");
  result.headers.set(
    "Permissions-Policy",
    "camera=(), microphone=(), geolocation=()",
  );
  result.headers.set(
    "Content-Security-Policy",
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; manifest-src 'self'; worker-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
  );
  return result;
}
export default {
  async scheduled(_event: ScheduledEvent, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(
      env.LEAGUE.getByName("tournament-scanner").runTournamentScan(),
    );
  },
  async fetch(request: Request, env: Env): Promise<Response> {
    try {
      const path = new URL(request.url).pathname;
      if (path === "/api/tournament-import")
        return security(
          await tournamentImport(request, env.DB, env.TOURNAMENT_IMPORT_TOKEN),
        );
      if (path.startsWith("/api/"))
        return security(
          await env.LEAGUE.getByName("main-league").fetch(request),
        );
      return security(await env.ASSETS.fetch(request));
    } catch {
      return security(
        json(
          { error: "Serwer jest chwilowo niedostępny. Spróbuj ponownie." },
          503,
        ),
      );
    }
  },
};
export class League extends DurableObject<Env> {
  async runTournamentScan(): Promise<void> {
    await this.ctx.blockConcurrencyWhile(() => scanTournaments(this.env));
  }
  async participants(
    value: unknown,
    previous: string | null = null,
  ): Promise<string[]> {
    if (
      !Array.isArray(value) ||
      value.length < 2 ||
      value.length > 100 ||
      value.some((id) => typeof id !== "string") ||
      new Set(value).size !== value.length
    )
      fail(400, "Wybierz co najmniej dwóch różnych uczestników sesji.");
    const allowedInactive = previous ? (JSON.parse(previous) as string[]) : [];
    for (const id of value) {
      const player = await this.env.DB.prepare(
        "SELECT active FROM users WHERE id=?",
      )
        .bind(id)
        .first<{ active: number }>();
      if (!player || (!player.active && !allowedInactive.includes(id)))
        fail(400, "Wybierz dostępnych uczestników sesji.");
    }
    return value;
  }
  async fetch(request: Request): Promise<Response> {
    // One league serializes writes, so duplicate submissions and historical edits cannot race.
    return this.ctx.blockConcurrencyWhile(async () => {
      try {
        return await this.handle(request);
      } catch (error) {
        if (error instanceof ApiError)
          return json({ error: error.message }, error.status);
        console.error(
          "league request failed",
          error instanceof Error ? error.message : "unknown",
        );
        return json(
          { error: "Nie udało się wykonać operacji. Spróbuj ponownie." },
          500,
        );
      }
    });
  }
  async body(request: Request): Promise<Record<string, unknown>> {
    if (!request.headers.get("content-type")?.includes("application/json"))
      fail(415, "Wymagany jest format JSON.");
    const raw = await request.text();
    if (raw.length > 12_000) fail(413, "Zbyt duże żądanie.");
    try {
      const value = JSON.parse(raw);
      if (!value || Array.isArray(value) || typeof value !== "object")
        fail(400, "Nieprawidłowe dane.");
      return value;
    } catch {
      return fail(400, "Nieprawidłowe dane JSON.");
    }
  }
  async user(request: Request): Promise<User | null> {
    const token = request.headers
      .get("cookie")
      ?.match(/(?:^|;\s*)league_session=([a-f0-9]{64})(?:;|$)/)?.[1];
    if (!token) return null;
    return this.env.DB.prepare(
      `SELECT ${USER_COLUMNS.split(", ")
        .map((c) => "u." + c)
        .join(
          ", ",
        )} FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>? AND u.active=1`,
    )
      .bind(await digest(token), Date.now())
      .first<User>();
  }
  async issueSession(request: Request, user: User): Promise<Response> {
    const token = randomToken();
    await this.env.DB.batch([
      this.env.DB.prepare("DELETE FROM sessions WHERE expires_at<?").bind(
        Date.now(),
      ),
      this.env.DB.prepare(
        "INSERT INTO sessions (token_hash,user_id,expires_at) VALUES (?,?,?)",
      ).bind(await digest(token), user.id, Date.now() + 30 * 86400_000),
    ]);
    return json({ user }, 200, { "Set-Cookie": cookie(request, token) });
  }
  async audit(
    actor: string,
    action: string,
    entity: string,
    before: unknown,
    after: unknown,
  ): Promise<D1PreparedStatement> {
    return this.env.DB.prepare(
      "INSERT INTO audit (actor,action,entity_id,before_json,after_json,created_at) VALUES (?,?,?,?,?,?)",
    ).bind(
      actor,
      action,
      entity,
      before ? JSON.stringify(before) : null,
      after ? JSON.stringify(after) : null,
      new Date().toISOString(),
    );
  }
  async handle(request: Request): Promise<Response> {
    const url = new URL(request.url),
      path = url.pathname,
      method = request.method;
    if (method !== "GET") {
      const origin = request.headers.get("origin");
      if (
        (origin && origin !== url.origin) ||
        request.headers.get("sec-fetch-site") === "cross-site"
      )
        fail(403, "Żądanie z innej strony jest niedozwolone.");
    }
    if (path === "/api/session" && method === "GET") {
      const user = await this.user(request);
      const count = await this.env.DB.prepare(
        "SELECT COUNT(*) AS n FROM users",
      ).first<{ n: number }>();
      return json({
        user,
        setupRequired: count?.n === 0,
        setupAvailable: !!this.env.SETUP_TOKEN,
      });
    }
    if (path === "/api/setup" && method === "POST") {
      const body = await this.body(request);
      if (
        !this.env.SETUP_TOKEN ||
        typeof body.token !== "string" ||
        !secretEqual(body.token, this.env.SETUP_TOKEN)
      )
        fail(403, "Nieprawidłowy klucz uruchomienia.");
      const count = await this.env.DB.prepare(
        "SELECT COUNT(*) AS n FROM users",
      ).first<{ n: number }>();
      if (count?.n) fail(409, "Liga została już uruchomiona.");
      try {
        validatePassword(body.password);
      } catch (error) {
        fail(400, (error as Error).message);
      }
      const id = crypto.randomUUID();
      await this.env.DB.prepare(
        "INSERT INTO users (id,username,name,role,password_hash,must_change_password) VALUES (?,?,?,?,?,0)",
      )
        .bind(
          id,
          username(body.username),
          text(body.name, "Imię", 60),
          "admin",
          await hashPassword(body.password),
        )
        .run();
      const user = await this.env.DB.prepare(
        `SELECT ${USER_COLUMNS} FROM users WHERE id=?`,
      )
        .bind(id)
        .first<User>();
      return this.issueSession(request, user!);
    }
    if (path === "/api/login" && method === "POST") {
      const body = await this.body(request);
      const login =
        typeof body.username === "string"
          ? body.username.trim().toLowerCase().slice(0, 32)
          : "";
      const ip = request.headers.get("cf-connecting-ip") || "local";
      const keys = [await digest(`ip:${ip}`), await digest(`user:${login}`)];
      const now = Date.now();
      for (const key of keys) {
        const limit = await this.env.DB.prepare(
          "SELECT attempts,reset_at FROM login_limits WHERE key=?",
        )
          .bind(key)
          .first<{ attempts: number; reset_at: number }>();
        if (
          limit &&
          limit.reset_at > now &&
          limit.attempts >= (key === keys[0] ? 30 : 8)
        )
          fail(429, "Zbyt wiele prób. Spróbuj ponownie za 15 minut.");
      }
      await this.env.DB.batch(
        keys.map((key) =>
          this.env.DB.prepare(
            "INSERT INTO login_limits (key,attempts,reset_at) VALUES (?,1,?) ON CONFLICT(key) DO UPDATE SET attempts=CASE WHEN reset_at<? THEN 1 ELSE attempts+1 END, reset_at=CASE WHEN reset_at<? THEN ? ELSE reset_at END",
          ).bind(key, now + 15 * 60_000, now, now, now + 15 * 60_000),
        ),
      );
      const stored = await this.env.DB.prepare(
        `SELECT ${USER_COLUMNS}, password_hash FROM users WHERE username=?`,
      )
        .bind(login)
        .first<User & { password_hash: string }>();
      const password =
        typeof body.password === "string" && body.password.length <= 128
          ? body.password
          : "";
      const dummy =
        "pbkdf2-sha256$600000$00000000000000000000000000000000$0000000000000000000000000000000000000000000000000000000000000000";
      const valid = await verifyPassword(
        password,
        stored?.password_hash || dummy,
      );
      if (!stored || !stored.active || !valid)
        fail(401, "Nieprawidłowy login lub hasło.");
      await this.env.DB.prepare("DELETE FROM login_limits WHERE key=?")
        .bind(keys[1])
        .run();
      const { password_hash: _, ...user } = stored;
      return this.issueSession(request, user);
    }
    const user = await this.user(request);
    if (!user) fail(401, "Zaloguj się, aby zobaczyć ligę.");
    if (path === "/api/logout" && method === "POST") {
      const token = request.headers
        .get("cookie")
        ?.match(/league_session=([a-f0-9]{64})/)?.[1];
      if (token)
        await this.env.DB.prepare("DELETE FROM sessions WHERE token_hash=?")
          .bind(await digest(token))
          .run();
      return json({ ok: true }, 200, {
        "Set-Cookie": cookie(request, "", true),
      });
    }
    if (path === "/api/password" && method === "POST") {
      const body = await this.body(request);
      const stored = await this.env.DB.prepare(
        "SELECT password_hash FROM users WHERE id=?",
      )
        .bind(user.id)
        .first<{ password_hash: string }>();
      if (
        typeof body.currentPassword !== "string" ||
        body.currentPassword.length > 128 ||
        !(await verifyPassword(body.currentPassword, stored!.password_hash))
      )
        fail(400, "Obecne hasło jest nieprawidłowe.");
      try {
        validatePassword(body.password);
      } catch (error) {
        fail(400, (error as Error).message);
      }
      if (body.password === body.currentPassword)
        fail(400, "Nowe hasło musi różnić się od obecnego.");
      await this.env.DB.batch([
        this.env.DB.prepare(
          "UPDATE users SET password_hash=?,must_change_password=0 WHERE id=?",
        ).bind(await hashPassword(body.password), user.id),
        this.env.DB.prepare("DELETE FROM sessions WHERE user_id=?").bind(
          user.id,
        ),
        await this.audit(user.id, "password_change", user.id, null, null),
      ]);
      return this.issueSession(request, { ...user, must_change_password: 0 });
    }
    if (user.must_change_password)
      fail(403, "Najpierw zmień hasło tymczasowe.");
    if (path === "/api/data" && method === "GET") {
      const [
        users,
        meetings,
        sets,
        proposals,
        proposalResponses,
        pauses,
        announcement,
      ] = await Promise.all([
        this.env.DB.prepare(
          `SELECT ${USER_COLUMNS} FROM users ORDER BY created_at,id`,
        ).all<User>(),
        this.env.DB.prepare(
          "SELECT * FROM meetings ORDER BY played_at DESC,created_at DESC,id DESC",
        ).all<Meeting>(),
        this.env.DB.prepare(
          "SELECT * FROM sets ORDER BY position,id",
        ).all<SetRow>(),
        this.env.DB.prepare(
          "SELECT * FROM proposals WHERE cancelled=0 ORDER BY starts_at",
        ).all(),
        this.env.DB.prepare("SELECT * FROM proposal_responses").all(),
        this.env.DB.prepare("SELECT * FROM meeting_pauses").all(),
        this.env.DB.prepare(
          "SELECT message,updated_by,updated_at FROM announcements WHERE id=1",
        ).first(),
      ]);
      const calculated = calculateLeague(
        users.results,
        meetings.results,
        sets.results,
      );
      return json({
        user,
        users: users.results,
        meetings: meetings.results,
        ranking: calculated.ranking,
        sets: calculated.sets.reverse(),
        totalSets: calculated.sets.length,
        proposals: proposals.results,
        proposalResponses: proposalResponses.results,
        pauses: pauses.results,
        announcement,
      });
    }
    if (path === "/api/tournaments" && method === "GET") {
      const [events, attendance, scan] = await Promise.all([
        this.env.DB.prepare(
          "SELECT * FROM tournaments WHERE event_date>=? ORDER BY event_date,title LIMIT 250",
        )
          .bind(new Date().toISOString().slice(0, 10))
          .all(),
        this.env.DB.prepare(
          "SELECT tournament_id,user_id FROM tournament_attendance",
        ).all(),
        this.env.DB.prepare(
          "SELECT last_attempt,last_success,status,message FROM tournament_scan_status WHERE id=1",
        ).first(),
      ]);
      return json({
        events: events.results,
        attendance: attendance.results,
        scan,
      });
    }
    if (path === "/api/export" && method === "GET") {
      if (user.role !== "admin")
        fail(403, "Eksport jest dostępny tylko dla administratora.");
      const [
        users,
        meetings,
        sets,
        audit,
        proposals,
        proposalResponses,
        pauses,
        announcement,
        tournaments,
        tournamentAttendance,
      ] = await Promise.all([
        this.env.DB.prepare(`SELECT ${USER_COLUMNS} FROM users`).all(),
        this.env.DB.prepare("SELECT * FROM meetings").all(),
        this.env.DB.prepare("SELECT * FROM sets").all(),
        this.env.DB.prepare("SELECT * FROM audit ORDER BY id").all(),
        this.env.DB.prepare("SELECT * FROM proposals").all(),
        this.env.DB.prepare("SELECT * FROM proposal_responses").all(),
        this.env.DB.prepare("SELECT * FROM meeting_pauses").all(),
        this.env.DB.prepare("SELECT * FROM announcements").all(),
        this.env.DB.prepare("SELECT * FROM tournaments").all(),
        this.env.DB.prepare("SELECT * FROM tournament_attendance").all(),
      ]);
      return json(
        {
          format: 1,
          exportedAt: new Date().toISOString(),
          users: users.results,
          meetings: meetings.results,
          sets: sets.results,
          audit: audit.results,
          proposals: proposals.results,
          proposalResponses: proposalResponses.results,
          pauses: pauses.results,
          announcement: announcement.results,
          tournaments: tournaments.results,
          tournamentAttendance: tournamentAttendance.results,
        },
        200,
        { "Content-Disposition": 'attachment; filename="knurowska-liga.json"' },
      );
    }
    if (path === "/api/audit" && method === "GET") {
      if (user.role !== "admin") fail(403, "Brak uprawnień.");
      return json(
        (
          await this.env.DB.prepare(
            "SELECT a.*,u.name AS actor_name FROM audit a JOIN users u ON u.id=a.actor ORDER BY a.id DESC LIMIT 100",
          ).all()
        ).results,
      );
    }
    if (method !== "POST" && method !== "PATCH" && method !== "DELETE")
      fail(404, "Nie znaleziono takiej operacji.");
    const body = await this.body(request);
    const requestId = request.headers.get("idempotency-key");
    if (!requestId || !/^[a-f0-9-]{36}$/.test(requestId))
      fail(400, "Brak poprawnego identyfikatora zapisu.");
    const fingerprint = await digest(
      `${method}:${path}:${JSON.stringify(body)}`,
    );
    const prior = await this.env.DB.prepare(
      "SELECT actor,result_json FROM requests WHERE request_id=?",
    )
      .bind(requestId)
      .first<{ actor: string; result_json: string }>();
    if (prior) {
      const saved = JSON.parse(prior.result_json);
      if (prior.actor !== user.id || saved.fingerprint !== fingerprint)
        fail(409, "Identyfikator został już użyty dla innego zapisu.");
      return json(saved.result);
    }
    const now = new Date().toISOString();
    const statements: D1PreparedStatement[] = [];
    let result: Record<string, unknown> = { ok: true };
    const parts = path.split("/"),
      id = parts[3];
    if (
      parts[2] === "tournaments" &&
      id &&
      parts[4] === "attendance" &&
      method === "POST"
    ) {
      if (
        !(await this.env.DB.prepare("SELECT id FROM tournaments WHERE id=?")
          .bind(id)
          .first())
      )
        fail(404, "Nie znaleziono turnieju.");
      if (typeof body.attending !== "boolean")
        fail(400, "Wybierz deklarację udziału.");
      statements.push(
        body.attending
          ? this.env.DB.prepare(
              "INSERT OR IGNORE INTO tournament_attendance (tournament_id,user_id) VALUES (?,?)",
            ).bind(id, user.id)
          : this.env.DB.prepare(
              "DELETE FROM tournament_attendance WHERE tournament_id=? AND user_id=?",
            ).bind(id, user.id),
      );
    } else if (path === "/api/announcement" && method === "PATCH") {
      if (user.role !== "admin")
        fail(403, "Tylko administrator zarządza ogłoszeniem.");
      if (typeof body.message !== "string" || body.message.trim().length > 500)
        fail(400, "Ogłoszenie może mieć najwyżej 500 znaków.");
      const message = body.message.trim();
      const before = await this.env.DB.prepare(
        "SELECT * FROM announcements WHERE id=1",
      ).first();
      statements.push(
        this.env.DB.prepare(
          "INSERT INTO announcements (id,message,updated_by,updated_at) VALUES (1,?,?,?) ON CONFLICT(id) DO UPDATE SET message=excluded.message,updated_by=excluded.updated_by,updated_at=excluded.updated_at",
        ).bind(message, user.id, now),
        await this.audit(user.id, "announcement_edit", "1", before, {
          message,
        }),
      );
    } else if (
      parts[2] === "meetings" &&
      id &&
      parts[4] === "pause" &&
      method === "POST"
    ) {
      const meeting = await this.env.DB.prepare(
        "SELECT participants_json FROM meetings WHERE id=? AND cancelled=0",
      )
        .bind(id)
        .first<{ participants_json: string | null }>();
      if (!meeting) fail(404, "Nie znaleziono aktywnej sesji.");
      const playerId = text(body.user_id, "Zawodnik", 40);
      const player = await this.env.DB.prepare(
        "SELECT active FROM users WHERE id=?",
      )
        .bind(playerId)
        .first<{ active: number }>();
      if (
        !player?.active ||
        (meeting.participants_json &&
          !(JSON.parse(meeting.participants_json) as string[]).includes(
            playerId,
          ))
      )
        fail(400, "Wybierz aktywnego uczestnika sesji.");
      if (typeof body.paused !== "boolean") fail(400, "Podaj stan pauzy.");
      statements.push(
        body.paused
          ? this.env.DB.prepare(
              "INSERT OR IGNORE INTO meeting_pauses (meeting_id,user_id) VALUES (?,?)",
            ).bind(id, playerId)
          : this.env.DB.prepare(
              "DELETE FROM meeting_pauses WHERE meeting_id=? AND user_id=?",
            ).bind(id, playerId),
      );
    } else if (path === "/api/profile" && method === "PATCH") {
      const nickname =
        typeof body.nickname === "string" ? body.nickname.trim() : "";
      if (nickname.length > 32)
        fail(400, "Pseudonim może mieć najwyżej 32 znaki.");
      if (
        !["orange", "green", "blue", "purple"].includes(
          String(body.avatar_color),
        )
      )
        fail(400, "Wybierz dostępny kolor awatara.");
      statements.push(
        this.env.DB.prepare(
          "UPDATE users SET nickname=?, avatar_color=? WHERE id=?",
        ).bind(nickname, body.avatar_color, user.id),
        await this.audit(
          user.id,
          "profile_edit",
          user.id,
          { nickname: user.nickname, avatar_color: user.avatar_color },
          { nickname, avatar_color: body.avatar_color },
        ),
      );
    } else if (path === "/api/proposals" && method === "POST") {
      const parsed = new Date(text(body.starts_at, "Termin", 40));
      if (!Number.isFinite(parsed.getTime()) || parsed.getTime() <= Date.now())
        fail(400, "Wybierz termin w przyszłości.");
      const proposalId = crypto.randomUUID();
      const title = text(body.title, "Nazwa", 100);
      const location =
        typeof body.location === "string"
          ? body.location.trim().slice(0, 100)
          : "";
      statements.push(
        this.env.DB.prepare(
          "INSERT INTO proposals (id,title,starts_at,location,created_by,created_at) VALUES (?,?,?,?,?,?)",
        ).bind(proposalId, title, parsed.toISOString(), location, user.id, now),
        await this.audit(user.id, "proposal_create", proposalId, null, {
          title,
          starts_at: parsed.toISOString(),
          location,
        }),
      );
      result = { ok: true, id: proposalId };
    } else if (parts[2] === "proposals" && id && method === "DELETE") {
      const proposal = await this.env.DB.prepare(
        "SELECT * FROM proposals WHERE id=? AND cancelled=0",
      )
        .bind(id)
        .first<{ created_by: string }>();
      if (!proposal) fail(404, "Nie znaleziono propozycji.");
      if (proposal.created_by !== user.id && user.role !== "admin")
        fail(403, "Tylko autor lub administrator może anulować termin.");
      statements.push(
        this.env.DB.prepare("UPDATE proposals SET cancelled=1 WHERE id=?").bind(
          id,
        ),
        await this.audit(user.id, "proposal_cancel", id, proposal, {
          cancelled: 1,
        }),
      );
    } else if (
      parts[2] === "proposals" &&
      id &&
      parts[4] === "response" &&
      method === "POST"
    ) {
      if (
        !(await this.env.DB.prepare(
          "SELECT id FROM proposals WHERE id=? AND cancelled=0",
        )
          .bind(id)
          .first())
      )
        fail(404, "Nie znaleziono propozycji.");
      if (!["yes", "maybe", "no"].includes(String(body.response)))
        fail(400, "Wybierz odpowiedź.");
      statements.push(
        this.env.DB.prepare(
          "INSERT INTO proposal_responses (proposal_id,user_id,response) VALUES (?,?,?) ON CONFLICT(proposal_id,user_id) DO UPDATE SET response=excluded.response",
        ).bind(id, user.id, body.response),
      );
    } else if (path === "/api/users" && method === "POST") {
      if (user.role !== "admin")
        fail(403, "Tylko administrator dodaje zawodników.");
      try {
        validatePassword(body.password);
      } catch (error) {
        fail(400, (error as Error).message);
      }
      const login = username(body.username);
      if (
        await this.env.DB.prepare("SELECT id FROM users WHERE username=?")
          .bind(login)
          .first()
      )
        fail(409, "Ten login jest już zajęty.");
      const newId = crypto.randomUUID(),
        name = text(body.name, "Imię", 60);
      statements.push(
        this.env.DB.prepare(
          "INSERT INTO users (id,username,name,password_hash) VALUES (?,?,?,?)",
        ).bind(newId, login, name, await hashPassword(body.password)),
        await this.audit(user.id, "user_create", newId, null, {
          username: login,
          name,
        }),
      );
      result = { ok: true, id: newId };
    } else if (parts[2] === "users" && id && method === "PATCH") {
      if (user.role !== "admin")
        fail(403, "Tylko administrator zmienia zawodników.");
      const target = await this.env.DB.prepare(
        `SELECT ${USER_COLUMNS} FROM users WHERE id=?`,
      )
        .bind(id)
        .first<User>();
      if (!target) fail(404, "Nie znaleziono zawodnika.");
      if (body.password !== undefined) {
        try {
          validatePassword(body.password);
        } catch (error) {
          fail(400, (error as Error).message);
        }
        statements.push(
          this.env.DB.prepare(
            "UPDATE users SET password_hash=?,must_change_password=1 WHERE id=?",
          ).bind(await hashPassword(body.password), id),
          this.env.DB.prepare("DELETE FROM sessions WHERE user_id=?").bind(id),
          await this.audit(user.id, "password_reset", id, null, null),
        );
      } else {
        if (typeof body.active !== "boolean") fail(400, "Podaj stan konta.");
        if (target.role === "admin")
          fail(400, "Nie można wyłączyć konta administratora.");
        statements.push(
          this.env.DB.prepare("UPDATE users SET active=? WHERE id=?").bind(
            body.active ? 1 : 0,
            id,
          ),
          this.env.DB.prepare("DELETE FROM sessions WHERE user_id=?").bind(id),
          await this.audit(
            user.id,
            "user_active",
            id,
            { active: target.active },
            { active: body.active ? 1 : 0 },
          ),
        );
      }
    } else if (path === "/api/meetings" && method === "POST") {
      const newId = crypto.randomUUID();
      const participants = await this.participants(body.participants);
      const meeting = {
        title: text(body.title, "Nazwa spotkania", 100),
        played_at: date(body.played_at),
        location:
          typeof body.location === "string"
            ? body.location.trim().slice(0, 100)
            : "",
      };
      statements.push(
        this.env.DB.prepare(
          "INSERT INTO meetings (id,title,played_at,location,created_by,created_at,participants_json,tournament) VALUES (?,?,?,?,?,?,?,?)",
        ).bind(
          newId,
          meeting.title,
          meeting.played_at,
          meeting.location,
          user.id,
          now,
          JSON.stringify(participants),
          body.tournament === true ? 1 : 0,
        ),
        await this.audit(user.id, "meeting_create", newId, null, {
          ...meeting,
          participants,
          tournament: body.tournament === true,
        }),
      );
      result = { ok: true, id: newId };
    } else if (
      parts[2] === "meetings" &&
      id &&
      (method === "PATCH" || method === "DELETE")
    ) {
      if (user.role !== "admin")
        fail(403, "Tylko administrator edytuje lub anuluje spotkania.");
      const before = await this.env.DB.prepare(
        "SELECT * FROM meetings WHERE id=?",
      )
        .bind(id)
        .first<Meeting>();
      if (!before || before.cancelled)
        fail(404, "Nie znaleziono aktywnego spotkania.");
      if (method === "DELETE")
        statements.push(
          this.env.DB.prepare(
            "UPDATE meetings SET cancelled=1 WHERE id=?",
          ).bind(id),
          await this.audit(user.id, "meeting_cancel", id, before, {
            cancelled: 1,
          }),
        );
      else {
        const participants =
          body.participants === null && before.participants_json === null
            ? null
            : await this.participants(
                body.participants,
                before.participants_json,
              );
        if (participants) {
          const used = await this.env.DB.prepare(
            "SELECT player_a, player_b FROM sets WHERE meeting_id=? AND cancelled=0",
          )
            .bind(id)
            .all<{ player_a: string; player_b: string }>();
          if (
            used.results.some(
              (s) =>
                !participants.includes(s.player_a) ||
                !participants.includes(s.player_b),
            )
          )
            fail(
              400,
              "Nie można usunąć z sesji zawodnika, który ma zapisany set. Najpierw popraw jego wyniki.",
            );
        }
        const after = {
          title: text(body.title, "Nazwa spotkania", 100),
          played_at: date(body.played_at),
          location:
            typeof body.location === "string"
              ? body.location.trim().slice(0, 100)
              : "",
        };
        statements.push(
          this.env.DB.prepare(
            "UPDATE meetings SET title=?,played_at=?,location=?,participants_json=?,tournament=? WHERE id=?",
          ).bind(
            after.title,
            after.played_at,
            after.location,
            participants ? JSON.stringify(participants) : null,
            body.tournament === undefined
              ? before.tournament || 0
              : body.tournament === true
                ? 1
                : 0,
            id,
          ),
          await this.audit(user.id, "meeting_edit", id, before, {
            ...after,
            participants,
            tournament:
              body.tournament === undefined
                ? Boolean(before.tournament)
                : body.tournament === true,
          }),
        );
        if (participants)
          statements.push(
            this.env.DB.prepare(
              "DELETE FROM meeting_pauses WHERE meeting_id=? AND user_id NOT IN (SELECT value FROM json_each(?))",
            ).bind(id, JSON.stringify(participants)),
          );
      }
    } else if (
      (path === "/api/sets" && method === "POST") ||
      (parts[2] === "sets" && id && (method === "PATCH" || method === "DELETE"))
    ) {
      const before = id
        ? await this.env.DB.prepare("SELECT * FROM sets WHERE id=?")
            .bind(id)
            .first<SetRow>()
        : null;
      if (id && (!before || before.cancelled))
        fail(404, "Nie znaleziono aktywnego seta.");
      if (id && user.role !== "admin") {
        const latest = await this.env.DB.prepare(
          "SELECT s.id FROM sets s JOIN meetings m ON m.id=s.meeting_id WHERE s.cancelled=0 AND m.cancelled=0 ORDER BY s.created_at DESC, s.id DESC LIMIT 1",
        ).first<{ id: string }>();
        if (
          method !== "DELETE" ||
          !before ||
          !canUndoSet(before, user.id, latest?.id, Date.now())
        )
          fail(
            403,
            "Możesz cofnąć tylko ostatni własny set przez minutę od zapisu.",
          );
      }
      if (method === "DELETE")
        statements.push(
          this.env.DB.prepare("UPDATE sets SET cancelled=1 WHERE id=?").bind(
            id,
          ),
          await this.audit(user.id, "set_cancel", id, before, { cancelled: 1 }),
        );
      else {
        const meetingId = text(body.meeting_id, "Spotkanie", 40);
        const selectedMeeting = await this.env.DB.prepare(
          "SELECT participants_json FROM meetings WHERE id=? AND cancelled=0",
        )
          .bind(meetingId)
          .first<{ participants_json: string | null }>();
        if (!selectedMeeting) fail(400, "Wybierz aktywne spotkanie.");
        const a = text(body.player_a, "Zawodnik", 40),
          b = text(body.player_b, "Przeciwnik", 40);
        if (a === b) fail(400, "Wybierz dwóch różnych zawodników.");
        if (selectedMeeting.participants_json) {
          const participants = JSON.parse(
            selectedMeeting.participants_json,
          ) as string[];
          if (!participants.includes(a) || !participants.includes(b))
            fail(400, "Wybierz zawodników zapisanych do tej sesji.");
        }
        for (const player of [a, b]) {
          const existing = await this.env.DB.prepare(
            "SELECT id,active FROM users WHERE id=?",
          )
            .bind(player)
            .first<{ id: string; active: number }>();
          if (
            !existing ||
            (!existing.active &&
              (!before || ![before.player_a, before.player_b].includes(player)))
          )
            fail(400, "Wybierz aktywnych zawodników.");
        }
        if (
          typeof body.score_a !== "number" ||
          typeof body.score_b !== "number" ||
          !validScore(body.score_a, body.score_b)
        )
          fail(
            400,
            "Set gramy do 11, z przewagą dwóch punktów (np. 11:9 lub 13:11).",
          );
        const next = await this.env.DB.prepare(
          "SELECT COALESCE(MAX(position),0)+1 AS n FROM sets WHERE meeting_id=?",
        )
          .bind(meetingId)
          .first<{ n: number }>();
        const position =
          before?.meeting_id === meetingId ? before.position : next!.n;
        const newId = id || crypto.randomUUID();
        const after = {
          meeting_id: meetingId,
          player_a: a,
          player_b: b,
          score_a: body.score_a,
          score_b: body.score_b,
          position,
        };
        if (before)
          statements.push(
            this.env.DB.prepare(
              "UPDATE sets SET meeting_id=?,player_a=?,player_b=?,score_a=?,score_b=?,position=? WHERE id=?",
            ).bind(
              meetingId,
              a,
              b,
              body.score_a,
              body.score_b,
              position,
              newId,
            ),
          );
        else
          statements.push(
            this.env.DB.prepare(
              "INSERT INTO sets (id,meeting_id,player_a,player_b,score_a,score_b,position,created_by,created_at) VALUES (?,?,?,?,?,?,?,?,?)",
            ).bind(
              newId,
              meetingId,
              a,
              b,
              body.score_a,
              body.score_b,
              position,
              user.id,
              now,
            ),
          );
        statements.push(
          await this.audit(
            user.id,
            before ? "set_edit" : "set_create",
            newId,
            before,
            after,
          ),
        );
        result = {
          ok: true,
          id: newId,
          historical: !!(await this.env.DB.prepare(
            "SELECT id FROM meetings WHERE cancelled=0 AND played_at>(SELECT played_at FROM meetings WHERE id=?) LIMIT 1",
          )
            .bind(meetingId)
            .first()),
        };
      }
    } else fail(404, "Nie znaleziono takiej operacji.");
    statements.push(
      this.env.DB.prepare(
        "INSERT INTO requests (request_id,actor,result_json,created_at) VALUES (?,?,?,?)",
      ).bind(
        requestId,
        user.id,
        JSON.stringify({ fingerprint, result }),
        Date.now(),
      ),
    );
    await this.env.DB.batch(statements);
    return json(result);
  }
}
