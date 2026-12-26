import { create } from "zustand";

export type DaySignal = "dawn" | "day" | "dusk" | "night";

export interface Settings {
  focusMinutes: number;
  breakSeconds: number;
  idleSeconds: number;
  /** Wait for a pause in typing before asking. */
  waitForLull: boolean;
  /** Start the break by itself if the ask goes unanswered. */
  insist: boolean;
}

export interface DayStats {
  taken: number;
  skipped: number;
  focusSeconds: number;
}

export interface Stats {
  days: Record<string, DayStats>;
  achievements: { slug: string; unlockedAt: string }[];
}

/** How a break was spent. */
export type BreakKind = "breathe" | "lookAway" | "move" | "letGo";

/** How someone was when they were asked. */
export type Feeling = "woundUp" | "wornOut" | "stiff" | "onMyMind";

/** And how the break left them. */
export type After = "better" | "same" | "worse";

/** One finished stretch of focus. On screen, a pom-pom. */
export interface Session {
  id: string;
  startedAt: string;
  endedAt: string;
  focusSeconds: number;
  task: string | null;
  /** Null when no break was taken. */
  breakKind: BreakKind | null;
  breakSeconds: number;
  /** Seconds into the session at which the person looked up from their work. */
  lookUps: number[];
  /** Firsts reached by the break that ended it. */
  marks: string[];
  /** Only there if they said. */
  feeling?: Feeling;
  after?: After;
}

/** Where Busu Busu lives on the desktop, as a share of the screen: 0, 0 is the top left. */
export interface Perch {
  x: number;
  y: number;
  /** Out of sight, and only turns up to ask for a break. */
  hidden: boolean;
}

export interface Note {
  id: string;
  at: string;
  text: string;
}

export type Phase = "focusing" | "waiting" | "asking" | "onBreak" | "paused" | "away";

/** Where the session stands right now. The native core sends one every second. */
export interface Clock {
  phase: Phase;
  /** Seconds of active focus so far. */
  elapsed: number;
  /** Seconds at which it is time for a break. */
  target: number;
  task: string | null;
  /** What the break under way is for, if they said. */
  feeling?: Feeling | null;
}

export interface Journal {
  /** Oldest first. */
  sessions: Session[];
  notes: Note[];
}

export const DEFAULT_SETTINGS: Settings = {
  focusMinutes: 50,
  breakSeconds: 120,
  idleSeconds: 300,
  waitForLull: true,
  insist: false,
};

interface BusuState {
  perch: Perch;
  daySignal: DaySignal;
  clock: Clock;
  settings: Settings;
  stats: Stats | null;
  journal: Journal;
  setPerch: (p: Perch) => void;
  setClock: (c: Clock) => void;
  setSettings: (s: Settings) => void;
  setStats: (s: Stats) => void;
  setJournal: (j: Journal) => void;
  tickDay: () => void;
}

export function computeDaySignal(d = new Date()): DaySignal {
  const h = d.getHours();
  if (h < 6) return "night";
  if (h < 9) return "dawn";
  if (h < 17) return "day";
  if (h < 21) return "dusk";
  return "night";
}

export const useBusu = create<BusuState>((set) => ({
  daySignal: computeDaySignal(),
  perch: { x: 1, y: 1, hidden: false },
  clock: { phase: "focusing", elapsed: 0, target: DEFAULT_SETTINGS.focusMinutes * 60, task: null },
  settings: DEFAULT_SETTINGS,
  stats: null,
  journal: { sessions: [], notes: [] },
  setPerch: (perch) => set({ perch }),
  setClock: (clock) => set({ clock }),
  setSettings: (settings) => set({ settings }),
  setStats: (stats) => set({ stats }),
  setJournal: (journal) => set({ journal }),
  tickDay: () => set({ daySignal: computeDaySignal() }),
}));
