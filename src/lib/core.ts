import { invoke as tauriInvoke } from "@tauri-apps/api/core";
import { listen as tauriListen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import type { After, BreakKind, Clock, Feeling, Journal, Perch, Session, Settings, Stats } from "../state/store";

/**
 * The one door to the native core. In a plain browser during development a
 * simulated core stands behind it, so every flow can be opened and tested
 * without building the desktop app.
 */

export interface Commands {
  get_settings: [undefined, Settings];
  update_settings: [{ settings: Settings }, Settings];
  get_stats: [undefined, Stats];
  get_clock: [undefined, Clock];
  get_journal: [undefined, Journal];
  /** Seconds left until the break. */
  set_remaining: [{ seconds: number }, void];
  set_task: [{ text: string }, void];
  pause: [{ paused: boolean }, void];
  add_note: [{ text: string }, void];
  remove_note: [{ id: string }, void];
  /** Busu Busu walks over and asks, whatever the time. */
  ask_now: [undefined, void];
  begin_break: [{ feeling: Feeling | null }, void];
  /** Ends the session and returns it, if it was long enough to keep. */
  finish_break: [{ kind: BreakKind; breakSeconds: number }, Session | null];
  feel_after: [{ id: string; after: After }, void];
  /** Opens a list of free helplines in the browser, and puts a break away first. */
  open_helplines: [undefined, void];
  close_break: [undefined, void];
  /** Leaves the break screen without a break. The clock stays where it was. */
  cancel_break: [undefined, void];
  snooze: [{ minutes: number }, void];
  skip_break: [undefined, void];
  /** Back where it lives. Says which part of its window can be seen. */
  settle_companion: [undefined, Stance | null];
  get_perch: [undefined, Perch];
  move_companion: [{ x: number; y: number }, void];
  hide_companion: [{ hidden: boolean }, void];
  /** Holds Busu Busu's window to the pointer until it is put down. */
  pick_up_companion: [undefined, void];
  put_down_companion: [undefined, void];
  open_home: [undefined, void];
  finish_capture: [undefined, void];
  /** Where to set off from. Null when nobody is asking any more. */
  start_visit: [undefined, Place | null];
  /** The big one is drawn, so the small one can go. */
  visit_began: [undefined, void];
  end_visit: [undefined, void];
  /** Areas of this window that take the pointer, in css px. */
  set_hit_areas: [{ areas: [number, number, number, number][] }, void];
}

/** Left, top, right and bottom of what can be seen of Busu Busu's window, in css px. */
export type Stance = [number, number, number, number];

/** The middle of the lower edge of the small body, in css px of the visit's window. */
export interface Place {
  x: number;
  y: number;
  /** It comes in from the side instead. */
  outside: boolean;
}

export type WindowLabel = "main" | "companion" | "visit" | "break";

const native = "__TAURI_INTERNALS__" in window;
const sim = !native && import.meta.env.DEV ? import("./sim") : null;

export async function invoke<K extends keyof Commands>(
  command: K,
  ...args: Commands[K][0] extends undefined ? [] : [Commands[K][0]]
): Promise<Commands[K][1]> {
  if (sim) return (await sim).invoke(command, args[0]) as Commands[K][1];
  return tauriInvoke<Commands[K][1]>(command, args[0]);
}

/** Fire and forget, for actions whose result arrives as an event. */
export function send<K extends keyof Commands>(
  command: K,
  ...args: Commands[K][0] extends undefined ? [] : [Commands[K][0]]
): void {
  invoke(command, ...args).catch((error) => console.error(`${command} failed:`, error));
}

/** Subscribes until the returned function is called, even if that comes first. */
export function listen<T>(event: string, handler: (payload: T) => void): () => void {
  let live = true;
  const guarded = (payload: T) => {
    if (live) handler(payload);
  };
  const ready = sim
    ? sim.then((s) => s.listen(event, guarded as (p: unknown) => void))
    : tauriListen<T>(event, (e) => guarded(e.payload));
  return () => {
    live = false;
    ready.then((off) => off()).catch(() => {});
  };
}

export function windowLabel(): WindowLabel {
  if (native) return getCurrentWindow().label as WindowLabel;
  return (new URLSearchParams(location.search).get("window") as WindowLabel | null) ?? "main";
}
