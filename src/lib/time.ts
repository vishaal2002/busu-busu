import type { Clock, Session, Settings } from "../state/store";

/** Time in plain words, and what a week of sessions adds up to. */

export function dateKey(d = new Date()): string {
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

export interface WeekDay {
  key: string;
  /** Short weekday, or "Today". */
  name: string;
  sessions: Session[];
  focusSeconds: number;
}

/** The last seven days, oldest first. Today is always last. */
export function lastSevenDays(sessions: Session[], today = new Date()): WeekDay[] {
  const days = Array.from({ length: 7 }, (_, i): WeekDay => {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 6 + i, 12);
    return { key: dateKey(d), name: i === 6 ? "Today" : d.toLocaleDateString(undefined, { weekday: "short" }), sessions: [], focusSeconds: 0 };
  });
  const byKey = new Map(days.map((d) => [d.key, d]));
  for (const s of sessions) {
    const day = byKey.get(dateKey(new Date(s.startedAt)));
    if (!day) continue;
    day.sessions.push(s);
    day.focusSeconds += s.focusSeconds;
  }
  return days;
}

export function clockTime(d: Date): string {
  return d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

export const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

export function spokenDuration(seconds: number): string {
  if (seconds < 60) return plural(Math.round(seconds), "second");
  const minutes = Math.round(seconds / 60);
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return plural(m, "minute");
  if (m === 0) return plural(h, "hour");
  return `${plural(h, "hour")} ${plural(m, "minute")}`;
}

export function shortDuration(seconds: number): string {
  const minutes = Math.round(seconds / 60);
  const h = Math.floor(minutes / 60);
  if (h === 0) return `${minutes} min`;
  return minutes % 60 === 0 ? `${h} h` : `${h} h ${minutes % 60} min`;
}

/** Short enough to stand under a stack of pom-poms. */
export function tinyDuration(seconds: number): string {
  const minutes = Math.round(seconds / 60);
  const h = Math.floor(minutes / 60);
  return h === 0 ? `${minutes}m` : `${h}h ${minutes % 60}m`;
}

/** Whole minutes until the break, the way people count them: 0 only when it is time. */
export function minutesLeft(clock: Clock): number {
  return Math.ceil(Math.max(clock.target - clock.elapsed, 0) / 60);
}

/** 1 at the start of a session, 0 when it is time to stop. This is how awake Busu Busu is. */
export function energy(clock: Clock): number {
  return Math.min(Math.max(1 - clock.elapsed / Math.max(clock.target, 1), 0), 1);
}

export function breakTime(clock: Clock, now = new Date()): string {
  return clockTime(new Date(now.getTime() + Math.max(clock.target - clock.elapsed, 0) * 1000));
}

const ENOUGH_SESSIONS = 6;
const WORTH_CHANGING_BY = 8;

export interface Suggestion {
  minutes: number;
  sessions: number;
}

/**
 * How long this person really goes before looking up. Only speaks when there is
 * enough to go on and the answer differs from the length they have set.
 */
export function suggestLength(sessions: Session[], settings: Settings): Suggestion | null {
  const recent = sessions.slice(-30).filter((s) => s.focusSeconds >= 10 * 60);
  if (recent.length < ENOUGH_SESSIONS) return null;
  const stretches = recent.map((s) => s.lookUps.find((at) => at >= 10 * 60) ?? s.focusSeconds).sort((a, b) => a - b);
  const median = stretches[Math.floor(stretches.length / 2)];
  const minutes = Math.min(Math.max(Math.round(median / 60 / 5) * 5, 10), 90);
  if (Math.abs(minutes - settings.focusMinutes) < WORTH_CHANGING_BY) return null;
  return { minutes, sessions: recent.length };
}

const FIRSTS: Record<string, string> = {
  "first-break": "Your very first break",
  "daily-3": "Three breaks in one day",
  "steady-day": "Three breaks, none skipped",
  "streak-3": "Three days in a row",
  "streak-7": "Seven days in a row",
  "streak-14": "Two weeks in a row",
  "early-bird": "A break before nine in the morning",
  "night-owl": "A break after nine at night",
  comeback: "Back after skipping one",
  fifty: "Fifty breaks",
};

export function firstName(slug: string): string | null {
  return FIRSTS[slug] ?? null;
}
