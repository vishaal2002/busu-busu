import {
  DEFAULT_SETTINGS, type After, type BreakKind, type Settings, type Session, type Journal, type Perch, type Stats, type Clock,
} from "../state/store";

/**
 * A stand-in for the native core, for `npm run dev` in a browser.
 * Never bundled: core.ts only imports it in development.
 *
 *   ?window=companion|visit|break   which surface to show
 *   ?hour=20                  pretend it is another time of day
 *   ?at=0.6                   how far into the session we are
 *   ?speed=60                 seconds that pass per second
 *   ?empty                    no history
 *   ?ask                      it is asking how you are
 *   ?from=1180,690            where the small one stands, for a visit. Add ,out to come in from the side
 *   ?feeling=woundUp          what was answered, for the break
 *   ?stance=0,300,360,880     how much of the companion's window is on the screen
 */

const params = new URLSearchParams(location.search);
const speed = Number(params.get("speed") ?? 1);
const handlers = new Map<string, Set<(p: unknown) => void>>();
const emit = (event: string, payload: unknown = null) =>
  handlers.get(event)?.forEach((h) => h(structuredClone(payload)));

function sampleSessions(): Session[] {
  if (params.has("empty")) return [];
  const rows: [number, number, number, number, number[], BreakKind | null, string | null, string[]][] = [
    [6, 9, 10, 32, [18], "breathe", "Sort the reading pile", ["first-break"]],
    [6, 14, 0, 51, [], "move", "Draft the workshop outline", []],
    [4, 8, 5, 24, [], "lookAway", null, ["early-bird"]],
    [4, 10, 30, 55, [22, 41], "breathe", "Workshop slides", []],
    [4, 15, 0, 18, [], null, "Invoices", []],
    [3, 11, 0, 92, [37], "move", "Rewrite the introduction", []],
    [2, 9, 40, 47, [12, 31], "breathe", "Chapter four, second pass", []],
    [2, 13, 15, 38, [], "lookAway", "Reply to Imogen properly", []],
    [2, 17, 30, 20, [9], "breathe", null, ["daily-3"]],
    [1, 10, 0, 64, [40], "move", "Chapter four, third pass", ["streak-3"]],
    [1, 21, 40, 28, [], "lookAway", "Plan tomorrow", ["night-owl"]],
    [0, 8, 10, 35, [19], "breathe", "Morning pages", []],
    [0, 9, 5, 48, [], "move", "Chapter five, opening", []],
  ];
  return rows.map(([ago, h, m, minutes, looks, rest, task, marks], i) => {
    const start = new Date();
    start.setDate(start.getDate() - ago);
    start.setHours(h, m, 0, 0);
    return {
      id: `sample-${i}`, startedAt: start.toISOString(),
      endedAt: new Date(start.getTime() + minutes * 60_000 + 150_000).toISOString(),
      focusSeconds: minutes * 60, task, breakKind: rest, breakSeconds: rest === "move" ? 540 : rest ? 120 : 0,
      lookUps: looks.map((x) => x * 60), marks, ...(rest ? { after: (i % 4 === 3 ? "same" : "better") as After } : {}),
    };
  });
}

let settings: Settings = { ...DEFAULT_SETTINGS, breakSeconds: Number(params.get("rest") ?? DEFAULT_SETTINGS.breakSeconds) };
const target = settings.focusMinutes * 60;
let clock: Clock = {
  phase: params.has("ask") ? "asking" : params.get("window") === "break" ? "onBreak" : "focusing",
  elapsed: params.has("ask") || params.get("window") === "break" ? target : target * Number(params.get("at") ?? 0.35),
  target,
  task: params.has("empty") ? null : "Chapter five, the argument",
  feeling: params.get("feeling") as Clock["feeling"],
};
const sessions = sampleSessions();
let journal: Journal = {
  sessions,
  notes: params.has("empty") ? [] : [
    { id: "t1", at: new Date().toISOString(), text: "Ask Priya about the venue deposit" },
    { id: "t2", at: new Date().toISOString(), text: "Was the quote from the 1974 edition?" },
  ],
};
const stats: Stats = {
  days: {},
  achievements: sessions.flatMap((s) => s.marks.map((slug) => ({ slug, unlockedAt: s.endedAt }))),
};

const setJournal = (next: Partial<Journal>) => {
  journal = { ...journal, ...next };
  emit("busu://journal", journal);
};
const setClock = (next: Partial<Clock>) => {
  clock = { ...clock, ...next };
  emit("busu://clock", clock);
};
const restart = () => setClock({ phase: "focusing", elapsed: 0, target: settings.focusMinutes * 60 });

function logSession(breakKind: BreakKind | null, breakSeconds: number): Session | null {
  if (clock.elapsed < 300) return null;
  const now = Date.now();
  const session: Session = {
    id: `s${now}`, startedAt: new Date(now - clock.elapsed * 1000).toISOString(), endedAt: new Date(now).toISOString(),
    focusSeconds: Math.round(clock.elapsed), task: clock.task, breakKind, breakSeconds, lookUps: [840, 1900], marks: [],
  };
  setJournal({ sessions: [...journal.sessions, session] });
  return session;
}

setInterval(() => {
  if (clock.phase === "focusing") {
    const elapsed = clock.elapsed + speed;
    setClock(elapsed >= clock.target ? { elapsed, phase: "asking" } : { elapsed });
  } else {
    setClock({});
  }
}, 1000);
const label = params.get("window") ?? "main";
if (label === "companion" || label === "visit") {
  let over = false;
  window.addEventListener("pointermove", (e) => {
    const solid = [...document.querySelectorAll("[data-solid]")].some((el) => {
      const r = el.getBoundingClientRect();
      return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    });
    if (solid || over) emit(`busu://pointer/${label}`, solid ? [e.clientX, e.clientY] : null);
    over = solid;
  });
}
if (params.has("ask")) setTimeout(() => emit("busu://ask-here"), 300);

let perch: Perch = { x: 1, y: 1, hidden: false };
const setPerch = (next: Partial<Perch>) => {
  perch = { ...perch, ...next };
  emit("busu://perch", perch);
};
const stance = params.get("stance")?.split(",").map(Number) ?? null;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const commands: Record<string, (args: any) => unknown> = {
  get_settings: () => settings,
  update_settings: (a) => {
    const lengthChanged = a.settings.focusMinutes !== settings.focusMinutes;
    settings = a.settings;
    if (lengthChanged) setClock({ target: settings.focusMinutes * 60 });
    emit("busu://settings-changed", settings);
    return settings;
  },
  get_stats: () => stats,
  get_clock: () => clock,
  get_journal: () => journal,
  set_remaining: (a) => setClock({ target: clock.elapsed + a.seconds, phase: "focusing" }),
  set_task: (a) => setClock({ task: a.text.trim() || null }),
  pause: (a) => setClock({ phase: a.paused ? "paused" : "focusing" }),
  add_note: (a) => setJournal({ notes: [...journal.notes, { id: `t${Date.now()}-${journal.notes.length}`, at: new Date().toISOString(), text: a.text }] }),
  remove_note: (a) => setJournal({ notes: journal.notes.filter((t) => t.id !== a.id) }),
  ask_now: () => {
    location.assign("?window=visit&ask");
  },
  begin_break: (a) => {
    setClock({ phase: "onBreak" });
    setTimeout(() => location.assign(`?window=break${a.feeling ? `&feeling=${a.feeling}` : ""}`), 900);
  },
  feel_after: (a) => setJournal({ sessions: journal.sessions.map((s) => (s.id === a.id ? { ...s, after: a.after } : s)) }),
  open_helplines: () => console.info("opens https://findahelpline.com"),
  finish_break: (a) => {
    const session = logSession(a.kind, a.breakSeconds);
    restart();
    return session;
  },
  close_break: () => location.assign("?window=main&at=0.02"),
  cancel_break: () => location.assign("?window=main&at=1"),
  snooze: (a) => {
    setClock({ phase: "focusing", target: clock.elapsed + a.minutes * 60 });
    emit("busu://snoozed");
  },
  skip_break: () => {
    logSession(null, 0);
    restart();
    emit("busu://break-skipped");
  },
  settle_companion: () => stance,
  start_visit: () => {
    const [x, y, out] = params.get("from")?.split(",") ?? [];
    return { x: Number(x ?? innerWidth - 100), y: Number(y ?? innerHeight - 30), outside: out === "out" };
  },
  visit_began: () => console.info("visit began"),
  end_visit: () => console.info("visit over"),
  get_perch: () => perch,
  move_companion: (a) => {
    setPerch({ x: a.x, y: a.y });
    emit("busu://walk", 1);
    setTimeout(() => emit("busu://walk-finished"), 900);
  },
  hide_companion: (a) => setPerch({ hidden: a.hidden }),
};

export function invoke(command: string, args: unknown): unknown {
  return structuredClone(commands[command]?.(args));
}

export function listen(event: string, handler: (p: unknown) => void): () => void {
  const set = handlers.get(event) ?? new Set();
  handlers.set(event, set.add(handler));
  return () => set.delete(handler);
}

const hour = params.get("hour");
if (hour !== null) {
  const RealDate = Date;
  const shift = new RealDate().setHours(Number(hour)) - RealDate.now();
  globalThis.Date = class extends RealDate {
    constructor(...args: ConstructorParameters<typeof Date> | []) {
      if (args.length === 0) super(RealDate.now() + shift);
      else super(...(args as ConstructorParameters<typeof Date>));
    }
    static now() {
      return RealDate.now() + shift;
    }
  } as DateConstructor;
}
