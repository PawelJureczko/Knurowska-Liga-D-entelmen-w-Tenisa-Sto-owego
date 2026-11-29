import { useCallback, useEffect, useRef, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import {
  ArrowClockwise,
  CalendarBlank,
  CalendarDots,
  ChartLineUp,
  CheckCircle,
  DownloadSimple,
  GearSix,
  Info,
  ListNumbers,
  MapPin,
  PencilSimple,
  Plus,
  SignOut,
  PingPong as TableTennis,
  Trash,
  Trophy,
  UserCircle,
  UsersThree,
  WarningCircle,
  X,
} from "@phosphor-icons/react";
import type { Icon } from "@phosphor-icons/react";
import { api, ApiError } from "./api";
import { eloDelta, validScore } from "../server/elo";
import { suggestPair } from "./pairing";
import { Comparison, Records, SessionInsights } from "./SessionInsights";
import { Calendar } from "./Calendar";
import { Rematch, PointStats, SessionExtras } from "./Extras";
import { resultsCsv } from "./csv";
import { PeriodicSummary, PositionHistory } from "./PeriodicSummary";
import { Tournaments } from "./Tournaments";
import type {
  LeagueData,
  Meeting,
  RankedUser,
  RatedSet,
  User,
} from "../server/types";
const LEAGUE = "Knurowska Liga Dżentelmenów Tenisa Stołowego";
type View =
  "ranking" | "meetings" | "history" | "profile" | "admin" | "tournaments";
type ModalState =
  | { kind: "set"; set?: RatedSet; meetingId?: string }
  | { kind: "meeting"; meeting?: Meeting }
  | { kind: "password" }
  | { kind: "profile" }
  | { kind: "user" }
  | { kind: "reset"; user: User }
  | {
      kind: "confirm";
      title: string;
      description: string;
      action: () => Promise<void>;
    }
  | null;
const dateLabel = (value: string, time = false) =>
  new Date(value).toLocaleDateString("pl-PL", {
    day: "numeric",
    month: "long",
    ...(time ? { hour: "2-digit", minute: "2-digit" } : { year: "numeric" }),
  });
const smallDate = (value: string) =>
  new Date(value).toLocaleDateString("pl-PL", {
    day: "2-digit",
    month: "short",
  });
const number = (value: number, digits = 0) =>
  value.toLocaleString("pl-PL", {
    maximumFractionDigits: digits,
    minimumFractionDigits: digits,
  });
const delta = (value: number) => `${value > 0 ? "+" : ""}${number(value, 1)}`;
const initials = (name: string) =>
  name
    .split(/\s+/)
    .map((s) => s[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
const localTime = (value = new Date().toISOString()) => {
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
};
const ACTIVE_KEY = "kld-set-draft";
function Field({
  label,
  children,
  hint,
}: {
  label: string;
  children: ReactNode;
  hint?: string;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}
function ErrorMessage({ message }: { message?: string }) {
  return message ? (
    <p className="error-message" role="alert">
      <WarningCircle size={20} />
      {message}
    </p>
  ) : null;
}
function Empty({
  icon: IconComponent = TableTennis,
  title,
  children,
  action,
}: {
  icon?: Icon;
  title: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="empty-state">
      <IconComponent size={38} weight="duotone" />
      <h3>{title}</h3>
      <p>{children}</p>
      {action}
    </div>
  );
}
function Avatar({
  user,
  large = false,
}: {
  user: Pick<User, "name" | "nickname" | "avatar_color">;
  large?: boolean;
}) {
  return (
    <span
      className={`avatar avatar-${user.avatar_color || "orange"} ${large ? "large" : ""}`}
      aria-hidden="true"
    >
      {initials(user.nickname || user.name)}
    </span>
  );
}
function Dialog({
  title,
  children,
  onClose,
  wide = false,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    const prior = document.activeElement;
    dialog.showModal();
    return () => {
      dialog.close();
      if (prior instanceof HTMLElement && prior.isConnected) prior.focus();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className={`dialog ${wide ? "wide" : ""}`}
      aria-labelledby="dialog-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === ref.current) onClose();
      }}
    >
      <div className="dialog-inner">
        <div className="dialog-header">
          <h2 id="dialog-title">{title}</h2>
          <button
            className="icon-button"
            aria-label="Zamknij"
            onClick={onClose}
          >
            <X size={22} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
function Login({
  setup,
  available,
  onLogin,
}: {
  setup: boolean;
  available: boolean;
  onLogin: (user: User) => void;
}) {
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setBusy(true);
    const form = Object.fromEntries(new FormData(event.currentTarget));
    try {
      const result = await api<{ user: User }>(setup ? "/setup" : "/login", {
        method: "POST",
        body: form,
      });
      onLogin(result.user);
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="login-page">
      <section className="login-story">
        <div className="wordmark">
          <span>
            KLD<span className="wordmark-dot">.</span>
          </span>
          <small>KNURÓW · TENIS STOŁOWY</small>
        </div>
        <div className="login-pitch">
          <span className="overline">Dobra gra. Dobre towarzystwo.</span>
          <h1>
            Panowie,
            <br />
            do stołu<span className="accent">.</span>
          </h1>
          <p>
            Jedna liga. Każdy set ma znaczenie.
            <br />
            Resztę rozstrzygnie ranking.
          </p>
        </div>
        <div className="court-art" aria-hidden="true">
          <div className="court-half" />
          <div className="court-net" />
          <div className="court-ball" />
        </div>
        <p className="login-full-name">{LEAGUE}</p>
      </section>
      <section className="login-panel">
        <div className="login-form-wrap">
          <span className="section-kicker">Twoje miejsce w lidze</span>
          <h2>{setup ? "Pierwszy serwis." : "Dobrze Cię widzieć."}</h2>
          <p className="muted">
            {setup
              ? "Utwórz konto administratora i otwórz ligę."
              : "Zaloguj się, sprawdź ranking i dopisz kolejny set."}
          </p>
          {setup && !available ? (
            <ErrorMessage message="Administrator musi skonfigurować klucz uruchomienia na serwerze. Instrukcja znajduje się w README projektu." />
          ) : (
            <form onSubmit={submit} className="form-stack">
              {setup && (
                <>
                  <Field label="Klucz uruchomienia">
                    <input
                      name="token"
                      type="password"
                      required
                      autoComplete="off"
                    />
                  </Field>
                  <Field label="Twoje imię lub pseudonim">
                    <input
                      name="name"
                      required
                      maxLength={60}
                      autoComplete="name"
                    />
                  </Field>
                </>
              )}
              <Field label="Login">
                <input
                  name="username"
                  required
                  minLength={3}
                  maxLength={32}
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  placeholder="Twój login"
                />
              </Field>
              <Field
                label="Hasło"
                hint={
                  setup
                    ? "Minimum 12 znaków. Możesz użyć długiej frazy."
                    : undefined
                }
              >
                <input
                  name="password"
                  type="password"
                  required
                  minLength={setup ? 12 : undefined}
                  maxLength={128}
                  autoComplete={setup ? "new-password" : "current-password"}
                  placeholder="Twoje hasło"
                />
              </Field>
              <ErrorMessage message={error} />
              <button className="button primary full" disabled={busy}>
                {busy ? "Chwileczkę…" : setup ? "Otwórz ligę" : "Wejdź do ligi"}
              </button>
            </form>
          )}
          <div className="login-note">
            <Info size={20} />
            <p>
              {setup
                ? "Klucz uruchomienia znajdziesz w konfiguracji serwera. Pierwsze konto otrzyma uprawnienia administratora."
                : "Nie masz konta lub nie pamiętasz hasła? Zwróć się do administratora ligi."}
            </p>
          </div>
        </div>
        <p className="login-bottom">Widzimy się przy stole.</p>
      </section>
    </main>
  );
}
export default function App() {
  const [session, setSession] = useState<{
    user: User | null;
    setupRequired: boolean;
    setupAvailable: boolean;
  } | null>(null);
  const [data, setData] = useState<LeagueData | null>(null),
    [view, setView] = useState<View>(() =>
      new URLSearchParams(location.search).get("view") === "meetings"
        ? "meetings"
        : "ranking",
    );
  const [modal, setModal] = useState<ModalState>(null),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(false);
  const [toast, setToast] = useState(""),
    [profileId, setProfileId] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());
  const [online, setOnline] = useState(navigator.onLine),
    [install, setInstall] = useState<
      (Event & { prompt?: () => Promise<void> }) | null
    >(null);
  const user = session?.user,
    isAdmin = user?.role === "admin";
  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setData(await api<LeagueData>("/data"));
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        setSession({ user: null, setupRequired: false, setupAvailable: false });
        setData(null);
      } else setError((error as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);
  const loadSession = useCallback(async () => {
    setError("");
    try {
      setSession(await api("/session"));
    } catch (error) {
      setError((error as Error).message);
    }
  }, []);
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [view]);
  useEffect(() => {
    loadSession();
  }, [loadSession]);
  useEffect(() => {
    if (user && !user.must_change_password) refresh();
  }, [user?.id, user?.must_change_password, refresh]);
  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(""), 6500);
    return () => clearTimeout(id);
  }, [toast]);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    const change = () => setOnline(navigator.onLine);
    const prompt = (event: Event) => {
      event.preventDefault();
      setInstall(event);
    };
    window.addEventListener("online", change);
    window.addEventListener("offline", change);
    window.addEventListener("beforeinstallprompt", prompt);
    return () => {
      window.removeEventListener("online", change);
      window.removeEventListener("offline", change);
      window.removeEventListener("beforeinstallprompt", prompt);
    };
  }, []);
  function loggedIn(user: User) {
    setSession({ user, setupRequired: false, setupAvailable: false });
    setData(null);
  }
  async function saved(message: string) {
    setModal(null);
    setToast(message);
    await refresh();
  }
  async function logout() {
    try {
      await api("/logout", { method: "POST", body: {} });
      sessionStorage.removeItem(ACTIVE_KEY);
      setData(null);
      setSession({ user: null, setupRequired: false, setupAvailable: false });
    } catch (error) {
      setError((error as Error).message);
    }
  }
  function openProfile(id: string) {
    setProfileId(id);
    setView("profile");
  }
  function confirmCancel(kind: "sets" | "meetings", id: string) {
    setModal({
      kind: "confirm",
      title: kind === "sets" ? "Anulować ten set?" : "Anulować spotkanie?",
      description:
        kind === "sets"
          ? "Set pozostanie w historii zmian, ale przestanie wpływać na ranking. Późniejsze ELO zostanie przeliczone."
          : "Wszystkie sety tego spotkania przestaną wpływać na ranking. Dane pozostaną w historii zmian.",
      action: async () => {
        await api(`/${kind}/${id}`, { method: "DELETE", body: {} });
        await saved("Anulowano. Ranking został przeliczony.");
      },
    });
  }
  const latestSet = data?.sets.reduce<RatedSet | null>(
    (latest, set) =>
      !latest ||
      set.created_at > latest.created_at ||
      (set.created_at === latest.created_at && set.id > latest.id)
        ? set
        : latest,
    null,
  );
  const undoId =
    latestSet &&
    latestSet.created_by === user?.id &&
    now - Date.parse(latestSet.created_at) >= 0 &&
    now - Date.parse(latestSet.created_at) < 60_000
      ? latestSet.id
      : undefined;
  async function undoSet(id: string) {
    try {
      await api(`/sets/${id}`, { method: "DELETE", body: {} });
      setToast("Ostatni set cofnięty. Ranking jest aktualny.");
      await refresh();
    } catch (error) {
      await refresh();
      setError((error as Error).message);
    }
  }
  if (!session)
    return (
      <main className="initial-state">
        <div className="wordmark">
          KLD<span className="accent">.</span>
        </div>
        {error ? (
          <>
            <ErrorMessage message={error} />
            <button className="button secondary" onClick={loadSession}>
              Spróbuj ponownie
            </button>
          </>
        ) : (
          <p role="status">Otwieramy ligę…</p>
        )}
      </main>
    );
  if (!user)
    return (
      <Login
        setup={session.setupRequired}
        available={session.setupAvailable}
        onLogin={loggedIn}
      />
    );
  if (user.must_change_password)
    return (
      <main className="initial-state">
        <div className="password-card">
          <span className="section-kicker">Witaj w lidze, {user.name}</span>
          <h1>
            Twoje konto.
            <br />
            Twoje hasło.
          </h1>
          <p className="muted">
            Zmień hasło tymczasowe, aby przejść do rankingu.
          </p>
          <PasswordForm onSaved={loggedIn} />
          <button className="text-button" onClick={logout}>
            Wyloguj
          </button>
        </div>
      </main>
    );
  const nav: { id: View; label: string; icon: Icon }[] = [
    { id: "ranking", label: "Ranking", icon: Trophy },
    { id: "meetings", label: "Sesje", icon: CalendarBlank },
    { id: "tournaments", label: "Turnieje", icon: CalendarDots },
    { id: "history", label: "Wyniki", icon: ListNumbers },
    { id: "profile", label: "Moja forma", icon: ChartLineUp },
    ...(isAdmin
      ? [{ id: "admin" as View, label: "Zarządzanie", icon: GearSix }]
      : []),
  ];
  const selectedProfile = data?.ranking.find(
    (p) => p.id === (profileId || user.id),
  );
  return (
    <div className="app-shell">
      <a className="skip-link" href="#content">
        Przejdź do treści
      </a>
      <aside className="sidebar">
        <a
          className="brand"
          href="#ranking"
          onClick={() => setView("ranking")}
          aria-label="Knurowska Liga, ranking"
        >
          <div className="wordmark">
            KLD<span className="wordmark-dot">.</span>
          </div>
          <p>
            Knurowska Liga
            <br />
            Dżentelmenów
          </p>
          <span>Tenis stołowy</span>
        </a>
        <div className="sidebar-line" />
        <nav aria-label="Nawigacja główna">
          {nav.map((item) => (
            <button
              key={item.id}
              className={`nav-item ${view === item.id ? "active" : ""}`}
              aria-current={view === item.id ? "page" : undefined}
              onClick={() => {
                setView(item.id);
                if (item.id === "profile") setProfileId(user.id);
              }}
            >
              <item.icon
                size={22}
                weight={view === item.id ? "fill" : "regular"}
              />
              <span>{item.label}</span>
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="league-signoff">
            <TableTennis size={28} weight="duotone" />
            <p>
              Dobra gra.
              <br />
              Dobre towarzystwo.
            </p>
          </div>
          {install && (
            <button
              className="text-button install-button"
              onClick={async () => {
                await install.prompt?.();
                setInstall(null);
              }}
            >
              <DownloadSimple size={18} />
              Zainstaluj aplikację
            </button>
          )}
          <button
            className="account-button"
            onClick={() => setModal({ kind: "password" })}
            title="Zmień hasło"
          >
            <Avatar user={user} />
            <span>
              <strong>{user.name}</strong>
              <small>{isAdmin ? "Administrator" : "Zawodnik"}</small>
            </span>
            <GearSix size={18} />
          </button>
          <button className="logout-button" onClick={logout}>
            <SignOut size={18} />
            Wyloguj się
          </button>
        </div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <div className="mobile-wordmark">
            KLD<span className="accent">.</span>
          </div>
          <span className="topbar-name">{LEAGUE}</span>
          <div className="topbar-right">
            <span className="today">
              {new Date().toLocaleDateString("pl-PL", {
                day: "numeric",
                month: "long",
                year: "numeric",
              })}
            </span>
            <button
              className="icon-button"
              aria-label="Odśwież dane"
              disabled={loading}
              onClick={refresh}
            >
              <ArrowClockwise size={20} className={loading ? "spinning" : ""} />
            </button>
            <button
              className="mobile-account icon-button"
              aria-label="Zmień hasło"
              onClick={() => setModal({ kind: "password" })}
            >
              <UserCircle size={25} />
            </button>
            <button
              className="mobile-account icon-button"
              aria-label="Wyloguj się"
              onClick={logout}
            >
              <SignOut size={22} />
            </button>
          </div>
        </header>
        <main id="content" className="content">
          {!online && (
            <div className="connection-notice" role="status">
              <WarningCircle size={20} />
              Brak internetu. Do zapisu wyników potrzebujesz połączenia.
              Formularz zachowa Twój wpis.
            </div>
          )}
          <ErrorMessage message={error} />
          {data?.announcement?.message && (
            <section className="announcement" aria-label="Ogłoszenie ligi">
              <strong>Ogłoszenie ligi</strong>
              <p>{data.announcement.message}</p>
              <small>
                Aktualizacja: {dateLabel(data.announcement.updated_at, true)}
              </small>
            </section>
          )}
          {!data ? (
            <div className="page-loading" role="status">
              {loading ? (
                "Pobieramy wyniki i przeliczamy ranking…"
              ) : (
                <button className="button secondary" onClick={refresh}>
                  Wczytaj ligę ponownie
                </button>
              )}
            </div>
          ) : (
            <>
              {view === "ranking" && (
                <Ranking
                  data={data}
                  onAdd={() => setModal({ kind: "set" })}
                  onProfile={openProfile}
                  onMeeting={() => setModal({ kind: "meeting" })}
                  onResults={() => setView("history")}
                />
              )}
              {view === "meetings" && (
                <Meetings
                  data={data}
                  onNew={() => setModal({ kind: "meeting" })}
                  onAdd={(id) => setModal({ kind: "set", meetingId: id })}
                  onEdit={(meeting) => setModal({ kind: "meeting", meeting })}
                  onCancel={(id) => confirmCancel("meetings", id)}
                  onEditSet={(set) => setModal({ kind: "set", set })}
                  onCancelSet={(id) => confirmCancel("sets", id)}
                  undoId={undoId}
                  onUndo={undoSet}
                  refresh={refresh}
                />
              )}
              {view === "tournaments" && (
                <Tournaments user={data.user} users={data.users} />
              )}
              {view === "history" && (
                <History
                  data={data}
                  onAdd={() => setModal({ kind: "set" })}
                  onEdit={(set) => setModal({ kind: "set", set })}
                  onCancel={(id) => confirmCancel("sets", id)}
                  undoId={undoId}
                  onUndo={undoSet}
                />
              )}
              {view === "profile" && selectedProfile && (
                <Profile
                  player={selectedProfile}
                  data={data}
                  onSelect={setProfileId}
                  onEditProfile={() => setModal({ kind: "profile" })}
                />
              )}
              {view === "admin" && isAdmin && (
                <Admin
                  data={data}
                  refresh={refresh}
                  onNew={() => setModal({ kind: "user" })}
                  onReset={(target) =>
                    setModal({ kind: "reset", user: target })
                  }
                  onToggle={(target) =>
                    setModal({
                      kind: "confirm",
                      title: target.active
                        ? `Wyłączyć konto ${target.name}?`
                        : `Włączyć konto ${target.name}?`,
                      description: target.active
                        ? "Zawodnik straci dostęp do ligi. Jego wyniki i ELO zostaną zachowane."
                        : "Zawodnik ponownie uzyska dostęp do ligi.",
                      action: async () => {
                        await api(`/users/${target.id}`, {
                          method: "PATCH",
                          body: { active: !target.active },
                        });
                        await saved("Zmieniono dostęp zawodnika.");
                      },
                    })
                  }
                />
              )}
            </>
          )}
          <footer className="page-footer">
            <span>Knurowska Liga Dżentelmenów</span>
            <span>Przy stole liczy się każdy set.</span>
          </footer>
        </main>
      </div>
      {toast && (
        <div className="toast" role="status">
          <CheckCircle size={22} weight="fill" />
          <span>{toast}</span>
          {undoId && toast.startsWith("Set zapisany") && (
            <button
              className="button secondary compact"
              onClick={() => undoSet(undoId)}
            >
              Cofnij set
            </button>
          )}
          <button
            className="icon-button"
            aria-label="Zamknij powiadomienie"
            onClick={() => setToast("")}
          >
            <X size={18} />
          </button>
        </div>
      )}
      {modal && (
        <Dialog
          title={
            modal.kind === "set"
              ? modal.set
                ? "Popraw wynik seta"
                : "Dopisz kolejny set"
              : modal.kind === "meeting"
                ? modal.meeting
                  ? "Edytuj sesję"
                  : "Dodaj sesję"
                : modal.kind === "password"
                  ? "Zmień hasło"
                  : modal.kind === "profile"
                    ? "Twój pseudonim i awatar"
                    : modal.kind === "user"
                      ? "Dodaj zawodnika"
                      : modal.kind === "reset"
                        ? `Nowe hasło: ${modal.user.name}`
                        : modal.title
          }
          onClose={() => setModal(null)}
          wide={modal.kind === "set"}
        >
          {modal.kind === "set" && data && (
            <SetForm
              data={data}
              existing={modal.set}
              meetingId={modal.meetingId}
              onSaved={async (historical) => {
                await saved(
                  historical
                    ? "Zapisano starszy set. Późniejsze ELO zostało przeliczone."
                    : "Set zapisany. Ranking jest aktualny.",
                );
              }}
              onNext={async () => {
                setToast("Set zapisany. Możesz dodać kolejny.");
                await refresh();
              }}
              onNewMeeting={() => setModal({ kind: "meeting" })}
            />
          )}
          {modal.kind === "meeting" && (
            <MeetingForm
              existing={modal.meeting}
              users={data?.users || []}
              onSaved={async () =>
                saved("Spotkanie zapisane. Ranking jest aktualny.")
              }
            />
          )}
          {modal.kind === "password" && (
            <PasswordForm
              onSaved={(updated) => {
                setSession({ ...session, user: updated });
                setModal(null);
                setToast("Hasło zostało zmienione.");
              }}
            />
          )}
          {modal.kind === "profile" && (
            <PersonalizeForm
              user={data?.user || user}
              onSaved={async () => {
                await loadSession();
                await saved("Profil został zapisany.");
              }}
            />
          )}
          {(modal.kind === "user" || modal.kind === "reset") && (
            <UserForm
              target={modal.kind === "reset" ? modal.user : undefined}
              onSaved={async () =>
                saved(
                  modal.kind === "reset"
                    ? "Hasło tymczasowe zostało ustawione."
                    : "Zawodnik dołącza do ligi z 1000 ELO.",
                )
              }
            />
          )}
          {modal.kind === "confirm" && (
            <Confirm
              description={modal.description}
              action={modal.action}
              onClose={() => setModal(null)}
            />
          )}
        </Dialog>
      )}
    </div>
  );
}
function PageHeading({
  kicker,
  title,
  children,
  action,
}: {
  kicker: string;
  title: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="page-heading">
      <div>
        <span className="section-kicker">{kicker}</span>
        <h1>{title}</h1>
        <p>{children}</p>
      </div>
      {action}
    </div>
  );
}
function Ranking({
  data,
  onAdd,
  onProfile,
  onMeeting,
  onResults,
}: {
  data: LeagueData;
  onAdd: () => void;
  onProfile: (id: string) => void;
  onMeeting: () => void;
  onResults: () => void;
}) {
  const active = data.ranking.filter((p) => p.active),
    recent = data.sets.slice(0, 4),
    lastMeeting = data.meetings.find((m) => !m.cancelled);
  return (
    <>
      <section className="ranking-intro">
        <div>
          <span className="section-kicker">Nasza liga. Nasze zasady.</span>
          <h1>
            Każdy set
            <br />
            ma znaczenie<span className="accent">.</span>
          </h1>
          <p>Rywalizacja przy stole. Dżentelmeni poza nim.</p>
        </div>
        <div className="intro-action">
          <button className="button primary large" onClick={onAdd}>
            <Plus size={24} weight="bold" />
            Dodaj set
          </button>
          <span>Do 11 punktów. Do ostatniej piłki.</span>
        </div>
      </section>
      <div className="league-stats">
        <div>
          <UsersThree size={23} />
          <strong>{active.length}</strong>
          <span>
            {active.length === 1
              ? "zawodnik"
              : active.length > 1 && active.length < 5
                ? "zawodników w grze"
                : "zawodników"}
          </span>
        </div>
        <div>
          <TableTennis size={23} />
          <strong>{data.totalSets}</strong>
          <span>rozegranych setów</span>
        </div>
        <div>
          <CalendarBlank size={23} />
          <strong>{data.meetings.filter((m) => !m.cancelled).length}</strong>
          <span>spotkań przy stole</span>
        </div>
        <div className="elo-stat">
          <span className="elo-symbol">ELO</span>
          <span>
            Ranking ciągły
            <br />
            <strong>Liczy się też wynik seta</strong>
          </span>
        </div>
      </div>
      <div className="dashboard-grid">
        <section className="ranking-panel panel">
          <div className="section-header">
            <div>
              <span className="section-kicker">Układ sił</span>
              <h2>Ranking ligi</h2>
            </div>
            <span className="muted small">ELO · od pierwszego seta</span>
          </div>
          <div className="ranking-table">
            <div className="ranking-table-head" aria-hidden="true">
              <span>Poz.</span>
              <span>Zawodnik</span>
              <span>ELO</span>
              <span className="desktop-stat">Sety</span>
              <span className="desktop-stat">W / P</span>
            </div>
            {active.map((player, index) => (
              <button
                className={`ranking-row ${index === 0 && data.totalSets ? "leader" : ""} ${player.id === data.user.id ? "is-you" : ""}`}
                key={player.id}
                onClick={() => onProfile(player.id)}
                aria-label={`Miejsce ${index + 1}, ${player.name}, ${number(player.rating)} ELO, wygrane ${player.wins}, przegrane ${player.losses}, pokaż profil`}
              >
                <span className="rank-position">
                  {index === 0 && data.totalSets ? (
                    <Trophy size={21} weight="fill" />
                  ) : (
                    String(index + 1).padStart(2, "0")
                  )}
                </span>
                <span className="player-cell">
                  <Avatar user={player} />
                  <span>
                    <strong>
                      {player.name}{" "}
                      {player.nickname && <small>„{player.nickname}”</small>}
                      {player.id === data.user.id && (
                        <small className="you-label">Ty</small>
                      )}
                    </strong>
                    <small className="player-subline">
                      {player.sets
                        ? `${player.wins} wygranych · ${player.losses} przegranych`
                        : "Czas na pierwszy serwis"}
                    </small>
                  </span>
                </span>
                <span className="rating-cell">
                  <strong>{number(player.rating)}</strong>
                  <small
                    className={player.lastDelta >= 0 ? "positive" : "negative"}
                  >
                    {player.sets ? delta(player.lastDelta) : "start"}
                  </small>
                </span>
                <span className="desktop-stat">{player.sets}</span>
                <span className="desktop-stat record">
                  <span>{player.wins}</span>
                  <span className="muted"> / {player.losses}</span>
                </span>
              </button>
            ))}
          </div>
          <div className="table-note">
            <Info size={17} />
            <span>
              Start: 1000 ELO. Silniejszy rywal i wyższa wygrana dają więcej
              punktów.
            </span>
          </div>
          {active.length < 2 && (
            <p className="inline-note">
              Dodaj przynajmniej drugiego zawodnika w zakładce Zarządzanie, aby
              rozpocząć grę.
            </p>
          )}
        </section>
        <aside className="right-column">
          <section className="meeting-feature">
            <CalendarBlank size={28} weight="duotone" />
            <span className="section-kicker">
              {lastMeeting
                ? "Ostatnie spotkanie"
                : "Wszystko zaczyna się przy stole"}
            </span>
            <h2>{lastMeeting ? lastMeeting.title : "Zbierzmy się do gry."}</h2>
            <p>
              {lastMeeting
                ? dateLabel(lastMeeting.played_at, true)
                : "Utwórz spotkanie i zapisz pierwszą wymianę w historii ligi."}
            </p>
            {lastMeeting?.location && (
              <p className="location">
                <MapPin size={17} />
                {lastMeeting.location}
              </p>
            )}
            <button className="button secondary" onClick={onMeeting}>
              <Plus size={19} />
              Dodaj sesję
            </button>
          </section>
          <section className="rules-note">
            <span className="section-kicker">Fair play w liczbach</span>
            <h3>11:0 waży więcej niż 11:9.</h3>
            <p>
              Premia za przewagę zwiększa zmianę ELO maksymalnie o 50%. Gra na
              przewagi? Liczy się różnica punktów.
            </p>
          </section>
        </aside>
        <section className="recent-panel panel">
          <div className="section-header">
            <div>
              <span className="section-kicker">Prosto ze stołu</span>
              <h2>Ostatnie sety</h2>
            </div>
            <button className="text-button" onClick={onResults}>
              Wszystkie wyniki
            </button>
          </div>
          {recent.length ? (
            recent.map((set) => (
              <SetLine key={set.id} set={set} users={data.users} />
            ))
          ) : (
            <Empty title="Pierwszy set przed Wami.">
              Gdy zapiszecie wynik, pojawi się tutaj razem ze zmianą ELO.
            </Empty>
          )}
        </section>
      </div>
      <Rematch data={data} />
      <PeriodicSummary data={data} />
    </>
  );
}
function SetLine({
  set,
  users,
  admin = false,
  onEdit,
  onCancel,
  onUndo,
}: {
  set: RatedSet;
  users: User[];
  admin?: boolean;
  onEdit?: () => void;
  onCancel?: () => void;
  onUndo?: () => void;
}) {
  const a = users.find((u) => u.id === set.player_a)!,
    b = users.find((u) => u.id === set.player_b)!,
    author = users.find((u) => u.id === set.created_by);
  return (
    <div className="set-line">
      <div className="set-date">
        <span>{smallDate(set.played_at)}</span>
        <small>Set {set.position}</small>
      </div>
      <div
        className={`set-player left ${set.score_a > set.score_b ? "winner" : ""}`}
      >
        <strong>{a?.name || "Zawodnik"}</strong>
        <small className={set.delta_a >= 0 ? "positive" : "negative"}>
          {delta(set.delta_a)} ELO
        </small>
      </div>
      <div className="score-display">
        <strong className={set.score_a > set.score_b ? "won" : ""}>
          {set.score_a}
        </strong>
        <span>:</span>
        <strong className={set.score_b > set.score_a ? "won" : ""}>
          {set.score_b}
        </strong>
      </div>
      <div
        className={`set-player ${set.score_b > set.score_a ? "winner" : ""}`}
      >
        <strong>{b?.name || "Zawodnik"}</strong>
        <small className={set.delta_b >= 0 ? "positive" : "negative"}>
          {delta(set.delta_b)} ELO
        </small>
      </div>
      <div className="set-meta">
        <span>{set.meeting_title}</span>
        <small>Wpisał: {author?.name}</small>
      </div>
      {admin && (
        <div className="row-actions">
          <button
            className="icon-button"
            aria-label={`Edytuj set ${set.position}: ${a?.name} i ${b?.name}`}
            onClick={onEdit}
          >
            <PencilSimple size={19} />
          </button>
          <button
            className="icon-button danger-text"
            aria-label={`Anuluj set ${set.position}: ${a?.name} i ${b?.name}`}
            onClick={onCancel}
          >
            <Trash size={19} />
          </button>
        </div>
      )}
      {onUndo && (
        <button className="button secondary compact undo-set" onClick={onUndo}>
          Cofnij set
        </button>
      )}
    </div>
  );
}
function Meetings({
  data,
  onNew,
  onAdd,
  onEdit,
  onCancel,
  onEditSet,
  onCancelSet,
  undoId,
  onUndo,
  refresh,
}: {
  data: LeagueData;
  onNew: () => void;
  onAdd: (id: string) => void;
  onEdit: (meeting: Meeting) => void;
  onCancel: (id: string) => void;
  onEditSet: (set: RatedSet) => void;
  onCancelSet: (id: string) => void;
  undoId?: string;
  onUndo: (id: string) => void;
  refresh: () => Promise<void>;
}) {
  const [expanded, setExpanded] = useState<string | null>(null),
    [query, setQuery] = useState("");
  const all = data.meetings.filter((m) => !m.cancelled),
    meetings = all.filter((m) =>
      `${m.title} ${m.location}`
        .toLocaleLowerCase("pl")
        .includes(query.toLocaleLowerCase("pl")),
    );
  return (
    <>
      <PageHeading
        kicker="Widzimy się przy stole"
        title="Sesje"
        action={
          <button className="button primary" onClick={onNew}>
            <Plus size={21} />
            Dodaj sesję
          </button>
        }
      >
        Wspólny wieczór. Dowolna liczba setów.
      </PageHeading>
      <Calendar data={data} refresh={refresh} />
      {all.length > 0 && (
        <div className="filter-bar">
          <Field label="Szukaj spotkania">
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Nazwa lub miejsce"
            />
          </Field>
        </div>
      )}
      {meetings.length ? (
        <div className="meeting-list">
          {meetings.map((meeting) => {
            const sets = data.sets
                .filter((s) => s.meeting_id === meeting.id)
                .sort((a, b) => a.position - b.position),
              players = meeting.participants_json
                ? (JSON.parse(meeting.participants_json) as string[])
                : [...new Set(sets.flatMap((s) => [s.player_a, s.player_b]))];
            return (
              <section className="meeting-card panel" key={meeting.id}>
                <div className="meeting-top">
                  <div className="date-block">
                    <strong>{new Date(meeting.played_at).getDate()}</strong>
                    <span>
                      {new Date(meeting.played_at).toLocaleDateString("pl-PL", {
                        month: "short",
                      })}
                    </span>
                  </div>
                  <div className="meeting-title">
                    <span className="section-kicker">
                      {dateLabel(meeting.played_at, true)}
                    </span>
                    <h2>{meeting.title}</h2>
                    <p>
                      {meeting.location || "Miejsce niepodane"} · {sets.length}{" "}
                      setów · {players.length} graczy
                    </p>
                    {meeting.participants_json && (
                      <p>
                        Uczestnicy:{" "}
                        {players
                          .map(
                            (id) =>
                              data.users.find((u) => u.id === id)?.name ||
                              "Zawodnik",
                          )
                          .join(", ")}
                      </p>
                    )}
                  </div>
                  <div className="meeting-actions">
                    <button
                      className="button primary compact"
                      onClick={() => onAdd(meeting.id)}
                    >
                      <Plus size={19} />
                      Dodaj set
                    </button>
                    {data.user.role === "admin" && (
                      <>
                        <button
                          className="icon-button"
                          aria-label={`Edytuj spotkanie ${meeting.title}`}
                          onClick={() => onEdit(meeting)}
                        >
                          <PencilSimple size={20} />
                        </button>
                        <button
                          className="icon-button danger-text"
                          aria-label={`Anuluj spotkanie ${meeting.title}`}
                          onClick={() => onCancel(meeting.id)}
                        >
                          <Trash size={20} />
                        </button>
                      </>
                    )}
                  </div>
                </div>
                <button
                  className="meeting-expand text-button"
                  aria-expanded={expanded === meeting.id}
                  onClick={() =>
                    setExpanded(expanded === meeting.id ? null : meeting.id)
                  }
                >
                  {expanded === meeting.id
                    ? "Ukryj wyniki"
                    : `Pokaż wyniki (${sets.length})`}
                </button>
                {expanded === meeting.id && (
                  <div className="meeting-sets">
                    <SessionInsights
                      meeting={meeting}
                      sets={sets}
                      data={data}
                      refresh={refresh}
                    />
                    <SessionExtras meeting={meeting} sets={sets} data={data} />
                    {sets.length ? (
                      sets.map((set) => (
                        <SetLine
                          key={set.id}
                          set={set}
                          users={data.users}
                          admin={data.user.role === "admin"}
                          onEdit={() => onEditSet(set)}
                          onCancel={() => onCancelSet(set.id)}
                          onUndo={
                            set.id === undoId ? () => onUndo(set.id) : undefined
                          }
                        />
                      ))
                    ) : (
                      <p className="inline-note">
                        Spotkanie czeka na pierwszy set.
                      </p>
                    )}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      ) : (
        <div className="panel">
          <Empty
            icon={CalendarBlank}
            title={query ? "Nie ma takiego spotkania." : "Rezerwujemy stół?"}
            action={
              !query && (
                <button className="button primary" onClick={onNew}>
                  Utwórz pierwsze spotkanie
                </button>
              )
            }
          >
            {query
              ? "Spróbuj innej nazwy lub miejsca."
              : "Dodaj datę i nazwę spotkania. Sety dopiszecie w trakcie gry lub później."}
          </Empty>
        </div>
      )}
    </>
  );
}
function History({
  data,
  onAdd,
  onEdit,
  onCancel,
  undoId,
  onUndo,
}: {
  data: LeagueData;
  onAdd: () => void;
  onEdit: (set: RatedSet) => void;
  onCancel: (id: string) => void;
  undoId?: string;
  onUndo: (id: string) => void;
}) {
  const [meeting, setMeeting] = useState(""),
    [player, setPlayer] = useState(""),
    [limit, setLimit] = useState(30);
  const sets = data.sets.filter(
    (s) =>
      (!meeting || s.meeting_id === meeting) &&
      (!player || s.player_a === player || s.player_b === player),
  );
  return (
    <>
      <PageHeading
        kicker="Czarno na białym"
        title="Wyniki setów"
        action={
          <button className="button primary" onClick={onAdd}>
            <Plus size={21} />
            Dodaj set
          </button>
        }
      >
        Każdy wynik, jego autor i zmiana w rankingu.
      </PageHeading>
      <div className="filter-bar">
        <Field label="Spotkanie">
          <select
            value={meeting}
            onChange={(e) => {
              setMeeting(e.target.value);
              setLimit(30);
            }}
          >
            <option value="">Wszystkie spotkania</option>
            {data.meetings
              .filter((m) => !m.cancelled)
              .map((m) => (
                <option key={m.id} value={m.id}>
                  {m.title} · {smallDate(m.played_at)}
                </option>
              ))}
          </select>
        </Field>
        <Field label="Zawodnik">
          <select
            value={player}
            onChange={(e) => {
              setPlayer(e.target.value);
              setLimit(30);
            }}
          >
            <option value="">Wszyscy zawodnicy</option>
            {data.users.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </Field>
        <span className="filter-count">{sets.length} setów</span>
      </div>
      <section className="panel history-panel">
        {sets.length ? (
          sets
            .slice(0, limit)
            .map((set) => (
              <SetLine
                key={set.id}
                set={set}
                users={data.users}
                admin={data.user.role === "admin"}
                onEdit={() => onEdit(set)}
                onCancel={() => onCancel(set.id)}
                onUndo={set.id === undoId ? () => onUndo(set.id) : undefined}
              />
            ))
        ) : (
          <Empty title="Tutaj jeszcze bez rozstrzygnięcia.">
            Brak setów pasujących do wybranych filtrów.
          </Empty>
        )}
        {sets.length > limit && (
          <button
            className="button secondary load-more"
            onClick={() => setLimit(limit + 30)}
          >
            Pokaż kolejne 30 setów
          </button>
        )}
      </section>
    </>
  );
}
function Profile({
  player,
  data,
  onSelect,
  onEditProfile,
}: {
  player: RankedUser;
  data: LeagueData;
  onSelect: (id: string) => void;
  onEditProfile: () => void;
}) {
  const sets = data.sets.filter(
      (s) => s.player_a === player.id || s.player_b === player.id,
    ),
    ordered = [...sets].reverse();
  const ratings = [
    1000,
    ...ordered.map((s) =>
      s.player_a === player.id
        ? s.rating_a + s.delta_a
        : s.rating_b + s.delta_b,
    ),
  ];
  const min = Math.min(...ratings) - 15,
    max = Math.max(...ratings) + 15,
    range = max - min;
  const points = ratings
    .map(
      (r, i) =>
        `${45 + (i / Math.max(1, ratings.length - 1)) * 670},${195 - ((r - min) / range) * 155}`,
    )
    .join(" ");
  const h2h = data.users
    .filter((p) => p.id !== player.id)
    .map((p) => {
      const mutual = sets.filter(
        (s) => s.player_a === p.id || s.player_b === p.id,
      );
      return {
        user: p,
        total: mutual.length,
        wins: mutual.filter((s) =>
          s.player_a === player.id
            ? s.score_a > s.score_b
            : s.score_b > s.score_a,
        ).length,
      };
    })
    .filter((p) => p.total);
  return (
    <>
      <PageHeading
        kicker="Forma przy stole"
        title={player.id === data.user.id ? "Moja forma" : "Profil zawodnika"}
        action={
          <Field label="Zawodnik">
            <select
              value={player.id}
              onChange={(e) => onSelect(e.target.value)}
            >
              {data.users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
          </Field>
        }
      >
        Liczby, za którymi stoją rozegrane sety.
      </PageHeading>
      <section className="profile-summary panel">
        <Avatar user={player} large />
        <div>
          <h2>{player.name}</h2>
          {player.nickname && <p>„{player.nickname}”</p>}
          <p className="muted">
            {player.active ? "Zawodnik ligi" : "Konto nieaktywne"}
          </p>
        </div>
        <div className="profile-elo">
          <strong>{number(player.rating)}</strong>
          <span>ELO</span>
        </div>
      </section>
      {player.id === data.user.id && (
        <button className="button secondary compact" onClick={onEditProfile}>
          Zmień pseudonim i awatar
        </button>
      )}
      <div className="profile-stats">
        <div>
          <span>Rozegrane sety</span>
          <strong>{player.sets}</strong>
        </div>
        <div>
          <span>Wygrane / przegrane</span>
          <strong>
            {player.wins}
            <small> / {player.losses}</small>
          </strong>
        </div>
        <div>
          <span>Skuteczność</span>
          <strong>
            {player.sets
              ? `${number((player.wins / player.sets) * 100)}%`
              : "Brak setów"}
          </strong>
        </div>
        <div>
          <span>Ostatnia zmiana</span>
          <strong className={player.lastDelta >= 0 ? "positive" : "negative"}>
            {player.sets ? delta(player.lastDelta) : "0"}
          </strong>
        </div>
      </div>
      <section className="panel chart-panel">
        <div className="section-header">
          <h2>Droga w rankingu</h2>
          <span className="muted small">Od 1000 ELO</span>
        </div>
        {sets.length ? (
          <>
            <svg
              viewBox="0 0 760 235"
              className="rating-chart"
              role="img"
              aria-label={`ELO po kolejnych setach, od 1000 do ${number(player.rating)}. Szczegółowe wyniki poniżej.`}
            >
              <line
                x1="45"
                y1="195"
                x2="715"
                y2="195"
                stroke="currentColor"
                className="chart-axis"
              />
              <text x="8" y="45">
                {Math.round(max)}
              </text>
              <text x="8" y="198">
                {Math.round(min)}
              </text>
              <polyline
                points={points}
                fill="none"
                stroke="var(--accent)"
                strokeWidth="3"
                strokeLinejoin="round"
              />
              <circle
                cx={ratings.length > 1 ? 715 : 45}
                cy={195 - ((player.rating - min) / range) * 155}
                r="5"
                fill="var(--accent)"
              />
              <text x="45" y="225">
                Start
              </text>
              <text x="665" y="225">
                Teraz
              </text>
            </svg>
          </>
        ) : (
          <Empty icon={ChartLineUp} title="Wszystko przed Tobą.">
            Wykres pojawi się po pierwszym rozegranym secie.
          </Empty>
        )}
      </section>
      <Comparison data={data} playerId={player.id} />
      <PositionHistory data={data} player={player} />
      <PointStats data={data} player={player} />
      <Records data={data} />
      {h2h.length > 0 && (
        <section className="panel opponents-panel">
          <div className="section-header">
            <h2>Przy wspólnym stole</h2>
          </div>
          {h2h.map((p) => (
            <div className="opponent-row" key={p.user.id}>
              <Avatar user={p.user} />
              <strong>{p.user.name}</strong>
              <span>
                {p.wins} wygranych / {p.total - p.wins} przegranych
              </span>
            </div>
          ))}
        </section>
      )}
      <section className="panel">
        <div className="section-header">
          <h2>Ostatnie sety zawodnika</h2>
        </div>
        {sets.length ? (
          sets
            .slice(0, 10)
            .map((s) => <SetLine key={s.id} set={s} users={data.users} />)
        ) : (
          <p className="inline-note">Jeszcze bez rozegranych setów.</p>
        )}
      </section>
    </>
  );
}
function AnnouncementEditor({
  data,
  refresh,
}: {
  data: LeagueData;
  refresh: () => Promise<void>;
}) {
  const [message, setMessage] = useState(data.announcement?.message || "");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await api("/announcement", { method: "PATCH", body: { message } });
      await refresh();
      setNotice(
        message.trim() ? "Ogłoszenie zapisane." : "Ogłoszenie usunięte.",
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="panel announcement-editor" onSubmit={submit}>
      <h2>Ogłoszenie ligi</h2>
      <p>
        Widoczne dla zalogowanych. Wyczyść pole i zapisz, aby usunąć ogłoszenie.
      </p>
      <Field label="Treść">
        <textarea
          value={message}
          maxLength={500}
          rows={3}
          onChange={(e) => setMessage(e.target.value)}
        />
      </Field>
      <ErrorMessage message={error} />
      {notice && <p role="status">{notice}</p>}
      <button className="button secondary compact" disabled={busy}>
        Zapisz ogłoszenie
      </button>
    </form>
  );
}
function Admin({
  data,
  refresh,
  onNew,
  onReset,
  onToggle,
}: {
  data: LeagueData;
  refresh: () => Promise<void>;
  onNew: () => void;
  onReset: (user: User) => void;
  onToggle: (user: User) => void;
}) {
  const [lastExport, setLastExport] = useState(
    () => localStorage.getItem("kld-last-export") || "",
  );
  const [error, setError] = useState(""),
    [audit, setAudit] = useState<
      | { id: number; actor_name: string; action: string; created_at: string }[]
      | null
    >(null);
  const labels: Record<string, string> = {
    set_create: "Dodano set",
    set_edit: "Poprawiono set",
    set_cancel: "Anulowano set",
    meeting_create: "Utworzono spotkanie",
    meeting_edit: "Poprawiono spotkanie",
    meeting_cancel: "Anulowano spotkanie",
    user_create: "Dodano zawodnika",
    user_active: "Zmieniono dostęp",
    password_reset: "Zresetowano hasło",
    password_change: "Zmieniono hasło",
    announcement_edit: "Zmieniono ogłoszenie",
  };
  async function showAudit() {
    try {
      setAudit(await api("/audit"));
    } catch (error) {
      setError((error as Error).message);
    }
  }
  async function download() {
    try {
      const body = await api("/export"),
        url = URL.createObjectURL(
          new Blob([JSON.stringify(body, null, 2)], {
            type: "application/json",
          }),
        );
      const link = document.createElement("a");
      link.href = url;
      link.download = `knurowska-liga-${new Date().toISOString().slice(0, 10)}.json`;
      link.click();
      const exportedAt = new Date().toISOString();
      localStorage.setItem("kld-last-export", exportedAt);
      setLastExport(exportedAt);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      setError((error as Error).message);
    }
  }
  return (
    <>
      <PageHeading
        kicker="Panel administratora"
        title="Zarządzanie ligą"
        action={
          <button className="button primary" onClick={onNew}>
            <Plus size={21} />
            Dodaj zawodnika
          </button>
        }
      >
        Konta, dostęp i historia zmian pod Twoją kontrolą.
      </PageHeading>
      <ErrorMessage message={error} />
      <AnnouncementEditor data={data} refresh={refresh} />
      <section className="panel">
        <div className="section-header">
          <h2>Zawodnicy</h2>
          <span className="muted small">{data.users.length} kont</span>
        </div>
        {data.users.map((user) => (
          <div className="admin-user-row" key={user.id}>
            <Avatar user={user} />
            <div className="admin-user-name">
              <strong>{user.name}</strong>
              <small>
                {user.username} ·{" "}
                {user.role === "admin"
                  ? "Administrator"
                  : user.active
                    ? "Aktywny"
                    : "Konto wyłączone"}
                {user.must_change_password ? " · Hasło tymczasowe" : ""}
              </small>
            </div>
            <div className="admin-user-actions">
              <button
                className="button secondary compact"
                onClick={() => onReset(user)}
              >
                Reset hasła
              </button>
              {user.role !== "admin" && (
                <button className="text-button" onClick={() => onToggle(user)}>
                  {user.active ? "Wyłącz konto" : "Włącz konto"}
                </button>
              )}
            </div>
          </div>
        ))}
      </section>
      <div className="admin-tools">
        <section className="panel tool-panel">
          <DownloadSimple size={28} />
          <h2>Dane ligi</h2>
          <p>
            Eksport zawodników, spotkań, setów i historii zmian. Plik nie
            zawiera haseł ani sesji.
          </p>
          <p>
            {lastExport
              ? `Ostatnią próbę pobrania rozpoczęto na tym urządzeniu: ${new Date(lastExport).toLocaleDateString("pl-PL")}.`
              : "Na tym urządzeniu nie zapisano informacji o eksporcie."}{" "}
            {(!lastExport ||
              Date.now() - Date.parse(lastExport) > 30 * 86400_000) &&
              "Warto regularnie pobierać kopię danych."}{" "}
            Eksport jest kopią danych do odczytu, nie zawiera haseł i nie
            przywraca automatycznie całej bazy.
          </p>
          <button className="button secondary" onClick={download}>
            Pobierz dane JSON
          </button>
          <button
            className="button secondary"
            onClick={() => {
              const url = URL.createObjectURL(
                new Blob([resultsCsv(data)], {
                  type: "text/csv;charset=utf-8",
                }),
              );
              const a = document.createElement("a");
              a.href = url;
              a.download = "wyniki-ligi.csv";
              a.click();
              setTimeout(() => URL.revokeObjectURL(url), 10000);
            }}
          >
            Pobierz wyniki CSV
          </button>
        </section>
        <section className="panel tool-panel">
          <ListNumbers size={28} />
          <h2>Historia zmian</h2>
          <p>
            Sprawdź, kto dodał wynik, poprawił spotkanie lub zarządzał kontami.
          </p>
          <button className="button secondary" onClick={showAudit}>
            Pokaż historię zmian
          </button>
        </section>
      </div>
      {audit && (
        <section className="panel audit-panel">
          <div className="section-header">
            <h2>Ostatnie 100 zmian</h2>
          </div>
          {audit.length ? (
            audit.map((entry) => (
              <div className="audit-row" key={entry.id}>
                <strong>{labels[entry.action] || entry.action}</strong>
                <span>{entry.actor_name}</span>
                <small>{dateLabel(entry.created_at, true)}</small>
              </div>
            ))
          ) : (
            <p className="inline-note">Historia jest jeszcze pusta.</p>
          )}
        </section>
      )}
      <p className="inline-note">
        Eksport JSON służy do odczytu i archiwizacji wyników. Pełną kopię bazy
        wykonasz poleceniem opisanym w README.
      </p>
    </>
  );
}
function SetForm({
  data,
  existing,
  meetingId,
  onSaved,
  onNext,
  onNewMeeting,
}: {
  data: LeagueData;
  existing?: RatedSet;
  meetingId?: string;
  onSaved: (historical: boolean) => Promise<void>;
  onNext: () => Promise<void>;
  onNewMeeting: () => void;
}) {
  const [draft] = useState(() => {
    try {
      return JSON.parse(sessionStorage.getItem(ACTIVE_KEY) || "{}");
    } catch {
      return {};
    }
  });
  const activeMeetings = data.meetings.filter((m) => !m.cancelled),
    allAvailable = data.users.filter(
      (u) =>
        u.active ||
        (existing && [existing.player_a, existing.player_b].includes(u.id)),
    );
  const [meeting, setMeeting] = useState(
    existing?.meeting_id ||
      meetingId ||
      (activeMeetings.some((m) => m.id === draft.meeting)
        ? draft.meeting
        : "") ||
      activeMeetings[0]?.id ||
      "",
  );
  const participantsFor = (meetingId: string) => {
    const selected = activeMeetings.find((m) => m.id === meetingId);
    const ids: string[] | null = selected?.participants_json
      ? JSON.parse(selected.participants_json)
      : null;
    return allAvailable.filter((u) => !ids || ids.includes(u.id));
  };
  const pairingFor = (
    meetingId: string,
    extra: { player_a: string; player_b: string; position: number }[] = [],
  ) =>
    suggestPair(
      participantsFor(meetingId)
        .filter(
          (u) =>
            u.active &&
            !data.pauses.some(
              (p) => p.meeting_id === meetingId && p.user_id === u.id,
            ),
        )
        .map((u) => u.id),
      [...data.sets.filter((s) => s.meeting_id === meetingId), ...extra],
    );
  const initialPair = pairingFor(meeting);
  const hasDraft =
    !existing &&
    draft.meeting === meeting &&
    Boolean(draft.scoreA || draft.scoreB) &&
    draft.a !== draft.b &&
    participantsFor(meeting).some((u) => u.id === draft.a) &&
    participantsFor(meeting).some((u) => u.id === draft.b);
  const [a, setA] = useState(
      existing?.player_a || (hasDraft ? draft.a : "") || initialPair?.[0] || "",
    ),
    [b, setB] = useState(
      existing?.player_b || (hasDraft ? draft.b : "") || initialPair?.[1] || "",
    );
  const activeUsers = participantsFor(meeting);
  const [scoreA, setScoreA] = useState(
      existing ? String(existing.score_a) : hasDraft ? draft.scoreA || "" : "",
    ),
    [scoreB, setScoreB] = useState(
      existing ? String(existing.score_b) : hasDraft ? draft.scoreB || "" : "",
    );
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const submission = useRef<{ fingerprint: string; key: string } | null>(null),
    formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (!existing)
      sessionStorage.setItem(
        ACTIVE_KEY,
        JSON.stringify({ meeting, a, b, scoreA, scoreB }),
      );
  }, [meeting, a, b, scoreA, scoreB, existing]);
  const valid =
    scoreA !== "" &&
    scoreB !== "" &&
    validScore(Number(scoreA), Number(scoreB)) &&
    a !== b;
  const pa = data.ranking.find((p) => p.id === a),
    pb = data.ranking.find((p) => p.id === b);
  const preview =
    valid && pa && pb
      ? eloDelta(pa.rating, pb.rating, Number(scoreA), Number(scoreB))
      : null;
  const historical = activeMeetings.some(
    (m) =>
      m.played_at >
      (activeMeetings.find((m) => m.id === meeting)?.played_at || ""),
  );
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (!valid) {
      setError(
        "Podaj wynik zakończonego seta do 11, z przewagą dwóch punktów. Wybierz dwóch różnych graczy.",
      );
      return;
    }
    setBusy(true);
    const body = {
        meeting_id: meeting,
        player_a: a,
        player_b: b,
        score_a: Number(scoreA),
        score_b: Number(scoreB),
      },
      fingerprint = JSON.stringify(body);
    if (submission.current?.fingerprint !== fingerprint)
      submission.current = { fingerprint, key: crypto.randomUUID() };
    const submitAction = (
      event.nativeEvent as SubmitEvent
    ).submitter?.getAttribute("value");
    const again = submitAction === "next" || submitAction === "rematch";
    try {
      const result = await api<{ historical: boolean }>(
        existing ? `/sets/${existing.id}` : "/sets",
        {
          method: existing ? "PATCH" : "POST",
          body,
          key: submission.current.key,
        },
      );
      sessionStorage.removeItem(ACTIVE_KEY);
      submission.current = null;
      if (again && !existing) {
        const nextPair = pairingFor(meeting, [
          {
            player_a: a,
            player_b: b,
            position:
              Math.max(
                0,
                ...data.sets
                  .filter((s) => s.meeting_id === meeting)
                  .map((s) => s.position),
              ) + 1,
          },
        ]);
        if (nextPair && submitAction !== "rematch") {
          setA(nextPair[0]);
          setB(nextPair[1]);
        }
        setScoreA("");
        setScoreB("");
        await onNext();
        formRef.current
          ?.querySelector<HTMLInputElement>('[name="score_a"]')
          ?.focus();
      } else await onSaved(result.historical);
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  if (allAvailable.length < 2)
    return (
      <Empty icon={UsersThree} title="Potrzebujemy drugiej rakietki.">
        Administrator musi dodać co najmniej dwóch aktywnych zawodników.
      </Empty>
    );
  if (!activeMeetings.length)
    return (
      <Empty
        icon={CalendarBlank}
        title="Najpierw sesja."
        action={
          <button className="button primary" onClick={onNewMeeting}>
            Dodaj sesję
          </button>
        }
      >
        Każdy set zapisujemy w konkretnej sesji.
      </Empty>
    );
  return (
    <form className="form-stack" ref={formRef} onSubmit={submit}>
      <Field label="Sesja">
        <select
          value={meeting}
          required
          onChange={(e) => {
            const id = e.target.value;
            setMeeting(id);
            const pair = pairingFor(id);
            setA(pair?.[0] || "");
            setB(pair?.[1] || "");
          }}
        >
          {activeMeetings.map((m) => (
            <option key={m.id} value={m.id}>
              {m.title} · {smallDate(m.played_at)}
            </option>
          ))}
        </select>
      </Field>
      {activeUsers.filter((u) => u.active).length < 2 && (
        <p className="inline-info">
          W tej sesji jest mniej niż dwóch aktywnych zawodników. Administrator
          może zmienić jej skład.
        </p>
      )}
      {!existing && activeUsers.length >= 2 && (
        <p className="score-rule">
          {initialPair
            ? "Proponowana para uwzględnia rozegrane sety i pauzy. Możesz wybrać innych zawodników."
            : "Mniej niż dwóch zawodników jest dostępnych bez pauzy. Możesz wybrać parę ręcznie."}
        </p>
      )}
      <div className="score-form">
        <div>
          <Field label="Zawodnik">
            <select value={a} onChange={(e) => setA(e.target.value)} required>
              <option value="" disabled>
                Wybierz zawodnika
              </option>
              {activeUsers.map((u) => (
                <option key={u.id} value={u.id} disabled={u.id === b}>
                  {u.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Punkty">
            <input
              name="score_a"
              aria-label="Punkty zawodnika"
              className="score-input"
              inputMode="numeric"
              type="number"
              min="0"
              max="999"
              required
              value={scoreA}
              onChange={(e) => setScoreA(e.target.value)}
              placeholder="0"
              autoComplete="off"
            />
          </Field>
        </div>
        <span className="versus" aria-hidden="true">
          :
        </span>
        <div>
          <Field label="Przeciwnik">
            <select value={b} onChange={(e) => setB(e.target.value)} required>
              <option value="" disabled>
                Wybierz zawodnika
              </option>
              {activeUsers.map((u) => (
                <option key={u.id} value={u.id} disabled={u.id === a}>
                  {u.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Punkty">
            <input
              name="score_b"
              aria-label="Punkty przeciwnika"
              className="score-input"
              inputMode="numeric"
              type="number"
              min="0"
              max="999"
              required
              value={scoreB}
              onChange={(e) => setScoreB(e.target.value)}
              placeholder="0"
              autoComplete="off"
            />
          </Field>
        </div>
      </div>
      {a && b && (
        <div className="inline-info pair-history">
          <span>
            <strong>Ostatnie sety tej pary</strong>
            <br />
            {(() => {
              const recent = data.sets
                .filter(
                  (s) =>
                    [s.player_a, s.player_b].includes(a) &&
                    [s.player_a, s.player_b].includes(b),
                )
                .slice(0, 3);
              return recent.length
                ? recent
                    .map(
                      (s) =>
                        `${data.users.find((u) => u.id === s.player_a)?.name || "Zawodnik"} ${s.score_a}:${s.score_b} ${data.users.find((u) => u.id === s.player_b)?.name || "Zawodnik"}`,
                    )
                    .join(" · ")
                : "Ta para jeszcze nie grała.";
            })()}
          </span>
        </div>
      )}
      <p className="score-rule">
        Do 11 punktów, z przewagą dwóch. Np. 11:8, 12:10, 15:13.
      </p>
      {preview !== null && !existing && !historical && (
        <div className="elo-preview">
          <span>Przewidywana zmiana ELO</span>
          <div>
            <strong className={preview >= 0 ? "positive" : "negative"}>
              {delta(preview)}
            </strong>
            <span>/</span>
            <strong className={preview <= 0 ? "positive" : "negative"}>
              {delta(-preview)}
            </strong>
          </div>
        </div>
      )}
      {(historical || existing) && (
        <div className="inline-info">
          <Info size={20} />
          <span>
            Ten zapis przeliczy ranking od miejsca seta w historii, również dla
            późniejszych wyników.
          </span>
        </div>
      )}
      <ErrorMessage message={error} />
      <div className="form-actions">
        <button
          className="button primary"
          type="submit"
          value="save"
          disabled={busy || !a || !b}
        >
          {busy
            ? "Zapisujemy…"
            : existing
              ? "Zapisz poprawiony wynik"
              : "Zapisz set"}
        </button>
        {!existing && (
          <button
            className="button secondary"
            type="submit"
            value="next"
            disabled={busy || !a || !b}
          >
            Zapisz i dodaj kolejny
          </button>
        )}
        {!existing && (
          <button
            className="button secondary"
            type="submit"
            value="rematch"
            disabled={busy || !a || !b}
          >
            Zapisz i rewanż
          </button>
        )}
      </div>
      <p className="form-footnote">
        {existing
          ? "Korekta zostanie zapisana w historii zmian."
          : "Autor może cofnąć ostatni set przez minutę. Późniejsze poprawki wykonuje administrator."}
      </p>
    </form>
  );
}
function MeetingForm({
  existing,
  users,
  onSaved,
}: {
  existing?: Meeting;
  users: User[];
  onSaved: () => Promise<void>;
}) {
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    key = useRef(crypto.randomUUID());
  const [createdAt] = useState(() => new Date());
  const [tournament, setTournament] = useState(Boolean(existing?.tournament));
  const [selected, setSelected] = useState<string[] | null>(() =>
    existing?.participants_json
      ? JSON.parse(existing.participants_json)
      : existing
        ? null
        : users.filter((u) => u.active).map((u) => u.id),
  );
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const form = Object.fromEntries(new FormData(event.currentTarget));
    try {
      await api(existing ? `/meetings/${existing.id}` : "/meetings", {
        method: existing ? "PATCH" : "POST",
        body: {
          ...form,
          participants: selected,
          tournament,
          played_at: new Date(String(form.played_at)).toISOString(),
        },
        key: key.current,
      });
      await onSaved();
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="form-stack" onSubmit={submit}>
      <Field label="Nazwa spotkania">
        <input
          name="title"
          required
          maxLength={100}
          defaultValue={
            existing?.title ?? createdAt.toLocaleDateString("pl-PL")
          }
          placeholder="Np. Niedziela przy stole"
        />
      </Field>
      <Field
        label="Data i godzina rozegrania"
        hint="Według tej daty układamy spotkania w historii ELO."
      >
        <input
          type="datetime-local"
          name="played_at"
          required
          defaultValue={localTime(
            existing?.played_at ?? createdAt.toISOString(),
          )}
          max={localTime()}
          min="2000-01-01T00:00"
        />
      </Field>
      <Field label="Miejsce (opcjonalnie)">
        <input
          name="location"
          maxLength={100}
          defaultValue={existing ? existing.location || "" : "Knurów MOSIR"}
          placeholder="Gdzie gramy?"
        />
      </Field>
      <label className="participant-option">
        <input
          type="checkbox"
          checked={tournament}
          onChange={(e) => setTournament(e.target.checked)}
        />
        <span>Mini turniej: tabela setów tej sesji</span>
      </label>
      <fieldset className="participants-field">
        <legend>Uczestnicy sesji</legend>
        {selected === null ? (
          <>
            <p>Starsza sesja jest dostępna dla wszystkich zawodników.</p>
            <button
              type="button"
              className="button secondary compact"
              onClick={() =>
                setSelected(users.filter((u) => u.active).map((u) => u.id))
              }
            >
              Wybierz skład
            </button>
          </>
        ) : (
          <>
            <p>
              Zaznacz osoby, które grają podczas tej sesji. Możesz wybrać co
              najmniej dwie.
            </p>
            <div className="participants-list">
              {users
                .filter((u) => u.active || selected.includes(u.id))
                .map((u) => (
                  <label className="participant-option" key={u.id}>
                    <input
                      type="checkbox"
                      checked={selected.includes(u.id)}
                      onChange={(e) =>
                        setSelected(
                          e.target.checked
                            ? [...selected, u.id]
                            : selected.filter((id) => id !== u.id),
                        )
                      }
                    />
                    <span>
                      {u.name}
                      {!u.active && " (konto nieaktywne)"}
                    </span>
                  </label>
                ))}
            </div>
          </>
        )}
      </fieldset>
      <ErrorMessage message={error} />
      <button
        className="button primary"
        disabled={busy || (selected !== null && selected.length < 2)}
      >
        {busy ? "Zapisujemy…" : existing ? "Zapisz zmiany" : "Dodaj sesję"}
      </button>
    </form>
  );
}
function PersonalizeForm({
  user,
  onSaved,
}: {
  user: User;
  onSaved: () => Promise<void>;
}) {
  const [nickname, setNickname] = useState(user.nickname || "");
  const [color, setColor] = useState(user.avatar_color || "orange");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api("/profile", {
        method: "PATCH",
        body: { nickname, avatar_color: color },
      });
      await onSaved();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="form-stack" onSubmit={submit}>
      <Avatar user={{ name: user.name, nickname, avatar_color: color }} large />
      <Field label="Pseudonim (opcjonalnie)">
        <input
          value={nickname}
          maxLength={32}
          onChange={(e) => setNickname(e.target.value)}
        />
      </Field>
      <Field label="Kolor awatara">
        <select value={color} onChange={(e) => setColor(e.target.value)}>
          <option value="orange">Pomarańczowy</option>
          <option value="green">Zielony</option>
          <option value="blue">Niebieski</option>
          <option value="purple">Fioletowy</option>
        </select>
      </Field>
      <ErrorMessage message={error} />
      <button className="button primary" disabled={busy}>
        Zapisz profil
      </button>
    </form>
  );
}
function PasswordForm({ onSaved }: { onSaved: (user: User) => void }) {
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const body = Object.fromEntries(new FormData(event.currentTarget));
    if (body.password !== body.confirm) {
      setError("Nowe hasła muszą być takie same.");
      return;
    }
    setBusy(true);
    try {
      const result = await api<{ user: User }>("/password", {
        method: "POST",
        body,
      });
      onSaved(result.user);
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="form-stack" onSubmit={submit}>
      <Field label="Obecne hasło">
        <input
          name="currentPassword"
          type="password"
          required
          maxLength={128}
          autoComplete="current-password"
        />
      </Field>
      <Field
        label="Nowe hasło"
        hint="Od 12 do 128 znaków. Długa fraza też jest dobrym hasłem."
      >
        <input
          name="password"
          type="password"
          required
          minLength={12}
          maxLength={128}
          autoComplete="new-password"
        />
      </Field>
      <Field label="Powtórz nowe hasło">
        <input
          name="confirm"
          type="password"
          required
          minLength={12}
          maxLength={128}
          autoComplete="new-password"
        />
      </Field>
      <ErrorMessage message={error} />
      <button className="button primary" disabled={busy}>
        {busy ? "Zmieniamy hasło…" : "Zapisz nowe hasło"}
      </button>
    </form>
  );
}
function UserForm({
  target,
  onSaved,
}: {
  target?: User;
  onSaved: () => Promise<void>;
}) {
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [password, setPassword] = useState(""),
    key = useRef(crypto.randomUUID());
  function generate() {
    const bytes = crypto.getRandomValues(new Uint8Array(18));
    setPassword(
      Array.from(
        bytes,
        (b) => "abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789"[b % 51],
      ).join(""),
    );
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setBusy(true);
    const body = Object.fromEntries(new FormData(event.currentTarget));
    try {
      await api(target ? `/users/${target.id}` : "/users", {
        method: target ? "PATCH" : "POST",
        body,
        key: key.current,
      });
      await onSaved();
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="form-stack" onSubmit={submit}>
      {!target && (
        <>
          <Field label="Imię lub pseudonim">
            <input name="name" required maxLength={60} autoComplete="off" />
          </Field>
          <Field
            label="Login"
            hint="3–32 znaki: litery a–z, cyfry, kropka, podkreślenie lub myślnik."
          >
            <input
              name="username"
              required
              pattern="[a-zA-Z0-9._\-]{3,32}"
              minLength={3}
              maxLength={32}
              autoCapitalize="none"
              autoComplete="off"
              spellCheck={false}
            />
          </Field>
        </>
      )}
      <Field
        label="Hasło tymczasowe"
        hint="Przekaż je zawodnikowi. Będzie musiał je zmienić przy pierwszym logowaniu."
      >
        <input
          name="password"
          required
          minLength={12}
          maxLength={128}
          autoComplete="off"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </Field>
      <button type="button" className="text-button" onClick={generate}>
        Wygeneruj hasło
      </button>
      <ErrorMessage message={error} />
      <button className="button primary" disabled={busy}>
        {busy
          ? "Zapisujemy…"
          : target
            ? "Ustaw hasło tymczasowe"
            : "Dodaj zawodnika"}
      </button>
    </form>
  );
}
function Confirm({
  description,
  action,
  onClose,
}: {
  description: string;
  action: () => Promise<void>;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  return (
    <div className="form-stack">
      <p className="muted">{description}</p>
      <ErrorMessage message={error} />
      <div className="form-actions">
        <button
          className="button danger"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await action();
            } catch (error) {
              setError((error as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy ? "Zapisujemy…" : "Potwierdź"}
        </button>
        <button className="button secondary" onClick={onClose}>
          Wróć
        </button>
      </div>
    </div>
  );
}
