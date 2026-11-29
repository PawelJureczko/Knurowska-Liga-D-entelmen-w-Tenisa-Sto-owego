import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const base = process.env.TEST_BASE || "http://127.0.0.1:8788";
if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(base))
  throw new Error("Integration tests are restricted to loopback.");
const setupToken = readFileSync(".dev.vars", "utf8").match(
  /^SETUP_TOKEN=(.+)$/m,
)?.[1];
const password = "Testowa fraza lokalna 2026!";
function client() {
  let cookie = "";
  return async (
    path,
    method = "GET",
    body,
    key = crypto.randomUUID(),
    extra = {},
  ) => {
    const result = await fetch(base + "/api" + path, {
      method,
      headers: {
        ...(cookie ? { Cookie: cookie } : {}),
        ...(body !== undefined
          ? { "Content-Type": "application/json", "Idempotency-Key": key }
          : {}),
        ...extra,
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const setCookie = result.headers.get("set-cookie");
    if (setCookie) cookie = setCookie.split(";")[0];
    const data = await result.json();
    return { status: result.status, data, headers: result.headers };
  };
}
const admin = client(),
  player = client(),
  guest = client();
let checks = 0;
function check(condition, message) {
  assert.ok(condition, message);
  checks++;
  console.log(`PASS ${message}`);
}
check((await guest("/data")).status === 401, "ranking requires login");
const importer = {
  Authorization: "Bearer integration-test-token",
};
const candidate = {
  title: "Test importu",
  location: "Knurów",
  event_date: "2099-01-20",
  event_time: null,
  source_url: "https://example.org/import-test",
  source_name: "Test",
  evidence: "Źródło testowe",
  verification: "verified",
};
check(
  (await guest("/tournament-import")).status === 401,
  "import requires its own token",
);
const imported = await guest(
  "/tournament-import",
  "POST",
  [candidate],
  undefined,
  importer,
);
check(
  imported.status === 200 && imported.data.added === 1,
  "import adds an authorized tournament",
);
const repeated = await guest(
  "/tournament-import",
  "POST",
  [candidate],
  undefined,
  importer,
);
check(
  repeated.status === 200 && repeated.data.added === 0,
  "import skips duplicates",
);
const listed = await guest(
  "/tournament-import",
  "GET",
  undefined,
  undefined,
  importer,
);
check(
  listed.status === 200 &&
    listed.data.tournaments.some(
      (x) => x.title === candidate.title && x.verification === "verified",
    ),
  "import retains and lists verification status",
);
check(
  (await guest("/tournaments")).status === 401,
  "tournament calendar requires login",
);
const setup = await admin("/setup", "POST", {
  token: setupToken,
  username: "test-admin",
  name: "Test: Administrator",
  password,
});
check(
  setup.status === 200,
  `bootstrap admin (${setup.status}: ${JSON.stringify(setup.data)})`,
);
check(
  (
    await guest("/setup", "POST", {
      token: setupToken,
      username: "other-admin",
      name: "Test",
      password,
    })
  ).status === 409,
  "bootstrap cannot be repeated",
);
check(
  (await guest("/login", "POST", { username: "test-admin", password: "wrong" }))
    .status === 401,
  "incorrect password rejected",
);
check(
  (await admin("/login", "POST", { username: "test-admin", password }))
    .status === 200,
  "password authentication in Worker runtime",
);
const adminId = setup.data.user.id;
const b = await admin("/users", "POST", {
  username: "test-player",
  name: "Test: Gracz drugi",
  password,
});
const c = await admin("/users", "POST", {
  username: "test-third",
  name: "Test: Gracz trzeci",
  password,
});
check(b.status === 200 && c.status === 200, "admin creates players");
check(
  (await player("/login", "POST", { username: "test-player", password }))
    .status === 200,
  "player login",
);
check(
  (await player("/data")).status === 403,
  "temporary password must be changed before reading league",
);
check(
  (
    await player("/password", "POST", {
      currentPassword: password,
      password: "Nowa testowa fraza 2026!",
    })
  ).status === 200,
  "player changes temporary password",
);
check(
  (await player("/tournaments")).data.events.some(
    (e) => e.id === "fixture-tournament",
  ),
  "logged-in player can see tournament calendar",
);
check(
  (
    await player("/tournaments/fixture-tournament/attendance", "POST", {
      attending: true,
    })
  ).status === 200,
  "player can declare participation",
);
check(
  (await admin("/tournaments")).data.attendance.some(
    (a) => a.tournament_id === "fixture-tournament" && a.user_id === b.data.id,
  ),
  "participation is visible to other users",
);
check(
  (
    await player("/tournaments/fixture-tournament/attendance", "POST", {
      attending: false,
    })
  ).status === 200 &&
    !(await admin("/tournaments")).data.attendance.some(
      (a) => a.user_id === b.data.id,
    ),
  "player can withdraw own participation",
);
check(
  (await player("/tournaments/missing/attendance", "POST", { attending: true }))
    .status === 404,
  "attendance requires existing tournament",
);
check(
  (
    await player("/users", "POST", {
      username: "intruder",
      name: "Test",
      password,
    })
  ).status === 403,
  "player cannot create accounts",
);
check(
  (
    await player("/profile", "PATCH", {
      nickname: "Rakieta",
      avatar_color: "blue",
    })
  ).status === 200,
  "player can edit own nickname and avatar",
);
check(
  (
    await player("/profile", "PATCH", {
      nickname: "Rakieta",
      avatar_color: "invalid",
    })
  ).status === 400,
  "profile colors are validated",
);
const planned = await player("/proposals", "POST", {
  title: "Testowy termin",
  starts_at: new Date(Date.now() + 86400000).toISOString(),
  location: "MOSIR",
});
check(planned.status === 200, "player can propose a future date");
check(
  (
    await player(`/proposals/${planned.data.id}/response`, "POST", {
      response: "maybe",
    })
  ).status === 200,
  "player can set own RSVP",
);
check(
  (
    await admin(`/proposals/${planned.data.id}/response`, "POST", {
      response: "yes",
    })
  ).status === 200,
  "second player can RSVP independently",
);
const plannedData = (await player("/data")).data;
check(
  plannedData.proposals.some((p) => p.id === planned.data.id) &&
    plannedData.proposalResponses.filter(
      (r) => r.proposal_id === planned.data.id,
    ).length === 2,
  "proposals and RSVPs are available to logged-in players",
);
check(
  (
    await player("/proposals", "POST", {
      title: "Test",
      starts_at: "2000-01-01T00:00:00Z",
    })
  ).status === 400,
  "past dates cannot be proposed",
);
const adminProposal = await admin("/proposals", "POST", {
  title: "Termin administratora",
  starts_at: new Date(Date.now() + 2 * 86400000).toISOString(),
});
check(
  (await player(`/proposals/${adminProposal.data.id}`, "DELETE", {})).status ===
    403,
  "player cannot cancel someone else's proposal",
);
check(
  (await player(`/proposals/${planned.data.id}`, "DELETE", {})).status === 200,
  "author can cancel their proposal",
);
const meeting1 = await player("/meetings", "POST", {
  title: "Test: Starsze spotkanie",
  played_at: "2026-11-01T17:00:00Z",
  location: "Test lokalny",
  participants: [adminId, b.data.id, c.data.id],
  tournament: true,
});
const meeting2 = await player("/meetings", "POST", {
  title: "Test: Nowsze spotkanie",
  played_at: "2026-11-20T17:00:00Z",
  participants: [b.data.id, c.data.id],
});
check(
  meeting1.status === 200 && meeting2.status === 200,
  "any player creates meetings",
);
check(
  (await admin("/data")).data.meetings.find((m) => m.id === meeting1.data.id)
    .tournament === 1,
  "optional tournament setting persists",
);
check(
  (
    await player(`/meetings/${meeting2.data.id}/pause`, "POST", {
      user_id: c.data.id,
      paused: true,
    })
  ).status === 200,
  "participants can pause a player in the session",
);
check(
  (await admin("/data")).data.pauses.some(
    (p) => p.meeting_id === meeting2.data.id && p.user_id === c.data.id,
  ),
  "pause is visible to all participants",
);
check(
  (
    await player(`/meetings/${meeting2.data.id}/pause`, "POST", {
      user_id: adminId,
      paused: true,
    })
  ).status === 400,
  "players outside the session cannot be paused",
);
check(
  (
    await admin(`/meetings/${meeting2.data.id}/pause`, "POST", {
      user_id: c.data.id,
      paused: false,
    })
  ).status === 200 &&
    !(await admin("/data")).data.pauses.some(
      (p) => p.meeting_id === meeting2.data.id && p.user_id === c.data.id,
    ),
  "a paused player can return",
);
check(
  (await player("/announcement", "PATCH", { message: "Test" })).status === 403,
  "only administrator can publish announcement",
);
check(
  (await admin("/announcement", "PATCH", { message: "Gramy o 18" })).status ===
    200 && (await player("/data")).data.announcement.message === "Gramy o 18",
  "announcement is shared with logged-in players",
);
check(
  (await admin("/announcement", "PATCH", { message: "" })).status === 200 &&
    (await player("/data")).data.announcement.message === "",
  "administrator can clear announcement",
);
const key = crypto.randomUUID(),
  payload = {
    meeting_id: meeting2.data.id,
    player_a: b.data.id,
    player_b: c.data.id,
    score_a: 11,
    score_b: 9,
  };
const later = await player("/sets", "POST", payload, key);
check(later.status === 200, "player records set of any pair");
check(
  (await player("/sets", "POST", { ...payload, player_a: adminId })).status ===
    400,
  "only session participants may be selected",
);
check(
  (
    await admin("/meetings/" + meeting2.data.id, "PATCH", {
      title: "Test: Nowsze spotkanie",
      played_at: "2026-11-20T17:00:00Z",
      participants: [adminId, c.data.id],
    })
  ).status === 400,
  "admin cannot remove participant with recorded sets",
);
const duplicate = await player("/sets", "POST", payload, key);
check(
  duplicate.data.id === later.data.id &&
    (await admin("/data")).data.totalSets === 1,
  "repeated request does not duplicate result",
);
check(
  (await player("/sets", "POST", { ...payload, score_b: 8 }, key)).status ===
    409,
  "same key cannot record different payload",
);
check(
  (await player("/sets", "POST", { ...payload, score_b: 10 })).status === 400,
  "unfinished set rejected",
);
check(
  (await player("/sets", "POST", { ...payload, player_b: b.data.id }))
    .status === 400,
  "self play rejected",
);
check(
  (
    await player("/sets", "POST", payload, crypto.randomUUID(), {
      Origin: "https://attacker.example",
    })
  ).status === 403,
  "cross origin write rejected",
);
const before = (await admin("/data")).data.ranking.find(
  (p) => p.id === c.data.id,
).rating;
const early = await player("/sets", "POST", {
  ...payload,
  meeting_id: meeting1.data.id,
  player_a: adminId,
  player_b: b.data.id,
  score_a: 11,
  score_b: 0,
});
const historical = (await admin("/data")).data;
check(
  early.status === 200 &&
    early.data.historical &&
    historical.ranking.find((p) => p.id === c.data.id).rating !== before,
  "backdated set recalculates ELO of third player",
);
check(
  (await player("/sets/" + early.data.id, "PATCH", payload)).status === 403,
  "player cannot edit a result",
);
check(
  (await player("/sets/" + later.data.id, "DELETE", {})).status === 403,
  "player cannot undo a result after a newer set",
);
const undoCandidate = await player("/sets", "POST", payload);
check(undoCandidate.status === 200, "player records a set to undo");
const someoneElses = await admin("/sets", "POST", payload);
check(
  (await player("/sets/" + someoneElses.data.id, "DELETE", {})).status === 403,
  "player cannot undo another author's latest set",
);
check(
  (await admin("/sets/" + someoneElses.data.id, "DELETE", {})).status === 200,
  "admin can cancel a set as before",
);
check(
  (await player("/sets/" + undoCandidate.data.id, "DELETE", {})).status === 200,
  "author can undo the most recent set within one minute",
);
check(
  (await player("/sets/" + undoCandidate.data.id, "DELETE", {})).status === 404,
  "undone set cannot be cancelled twice",
);
check(
  (
    await player("/meetings/" + meeting1.data.id, "PATCH", {
      title: "Change",
      played_at: "2026-11-01T17:00:00Z",
    })
  ).status === 403,
  "player cannot edit a meeting",
);
check(
  (
    await admin("/sets/" + early.data.id, "PATCH", {
      ...payload,
      meeting_id: meeting1.data.id,
      player_a: adminId,
      player_b: b.data.id,
      score_a: 9,
      score_b: 11,
    })
  ).status === 200,
  "admin corrects historical set",
);
check(
  (await admin("/sets/" + early.data.id, "DELETE", {})).status === 200,
  "admin cancels historical set",
);
check(
  Math.abs(
    (await admin("/data")).data.ranking.find((p) => p.id === c.data.id).rating -
      before,
  ) < 1e-10,
  "cancelled history restores correct later ELO",
);
const parallel = await Promise.all(
  Array.from({ length: 4 }, () => player("/sets", "POST", payload)),
);
const current = (await admin("/data")).data;
check(
  parallel.every((r) => r.status === 200) &&
    new Set(current.sets.map((s) => s.position)).size === 5,
  "concurrent inserts receive unique positions",
);
const exported = await admin("/export");
check(
  exported.status === 200 &&
    !JSON.stringify(exported.data).includes("password_hash") &&
    !JSON.stringify(exported.data).includes("token_hash"),
  "export contains no password hashes or sessions",
);
check(
  (await player("/export")).status === 403 &&
    (await player("/audit")).status === 403,
  "export and audit are admin only",
);
check(
  (await admin("/audit")).data.some((a) => a.action === "set_edit") &&
    (await admin("/audit")).data.some((a) => a.action === "set_cancel"),
  "corrections are audited",
);
check(
  (await admin("/users/" + adminId, "PATCH", { active: false })).status === 400,
  "admin cannot disable their own account",
);
check(
  (await admin("/users/" + b.data.id, "PATCH", { active: false })).status ===
    200 && (await player("/data")).status === 401,
  "deactivation immediately revokes active sessions",
);
check(
  (await admin("/users/" + b.data.id, "PATCH", { active: true })).status ===
    200,
  "admin can reactivate a player",
);
check(
  (
    await admin("/users/" + b.data.id, "PATCH", {
      password: "Resetowane testowe 2026!",
    })
  ).status === 200,
  "admin resets a player password",
);
check(
  (
    await player("/login", "POST", {
      username: "test-player",
      password: "Nowa testowa fraza 2026!",
    })
  ).status === 401,
  "old password no longer works after reset",
);
check(
  (
    await player("/login", "POST", {
      username: "test-player",
      password: "Resetowane testowe 2026!",
    })
  ).status === 200 && (await player("/data")).status === 403,
  "password reset again requires a new password",
);
check(
  (await admin("/meetings/" + meeting2.data.id, "DELETE", {})).status === 200 &&
    (await admin("/data")).data.totalSets === 0,
  "cancelling meeting removes all its set effects",
);
check(
  (await admin("/data")).headers.get("cache-control") === "no-store",
  "private API data is not cached",
);
for (let i = 0; i < 8; i++)
  await guest("/login", "POST", { username: "rate-limit-test", password });
check(
  (await guest("/login", "POST", { username: "rate-limit-test", password }))
    .status === 429,
  "persistent login rate limiting",
);
console.log(
  `\n${checks} integration checks passed. Fixtures stay in isolated local storage.`,
);
