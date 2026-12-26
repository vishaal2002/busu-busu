import { useEffect, useRef, useState, type RefObject } from "react";
import { useReducedMotion } from "motion/react";
import { WOOL } from "../busu3d/wool";
import type { PinnedNote } from "../busu3d/notes";
import type { Session as StageSession, Stage, StageEvents } from "../busu3d/stage";
import { blow, cue, footstep, primeAudio, purr, rustle, thud } from "../lib/sound";
import { lastSevenDays } from "../lib/time";
import { computeDaySignal, useBusu, type Note, type Session } from "../state/store";

const FONT = "'Gabarito Variable'";
const NUMERAL_FONT = `900 200px ${FONT}`;

interface Options {
  /** The painted studio, or just Busu Busu on nothing. */
  room: boolean;
  numeral?: boolean;
  /** Paper, to hang up or to eat. */
  notes?: boolean;
  /** Busu Busu on nothing, with the whole screen to walk across. */
  screen?: boolean;
}

/**
 * Puts Busu Busu on a canvas. The stage arrives a moment after the words do, and if
 * the machine cannot draw it at all the words still work.
 */
export function useStage({ room, numeral = false, notes = false, screen = false }: Options, events: StageEvents & { onFailed?: () => void } = {}): [RefObject<HTMLCanvasElement>, Stage | null] {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [stage, setStage] = useState<Stage | null>(null);
  const latest = useRef(events);
  latest.current = events;
  const calm = useReducedMotion() ?? false;
  const daySignal = useBusu((s) => s.daySignal);

  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    let live = true;
    let made: Stage | null = null;
    let quiet: (() => void) | null = null;
    const ready = Promise.all([import("../busu3d/stage"), numeral ? document.fonts.load(NUMERAL_FONT, "0123456789") : null]);
    ready
      .then(([{ Stage }]) => {
        if (!live) return;
        made = new Stage(el, { room, screen, numeralFont: numeral ? NUMERAL_FONT : undefined, paperFont: notes ? FONT : undefined, calm }, {
          onCue: (name) => {
            cue(name);
            latest.current.onCue?.(name);
          },
          onKnock: thud,
          onPet: (petting) => {
            quiet?.();
            quiet = petting ? purr() : null;
            latest.current.onPet?.(petting);
          },
          onTap: (spot) => latest.current.onTap?.(spot),
          onPickUp: () => latest.current.onPickUp?.() ?? false,
          onPutDown: () => latest.current.onPutDown?.(),
          onWind: (minutes, done) => latest.current.onWind?.(minutes, done),
          onHover: (id) => latest.current.onHover?.(id),
          onBlow: blow,
          onRustle: rustle,
          onMoment: (moment) => latest.current.onMoment?.(moment),
          onNear: (near) => latest.current.onNear?.(near),
          onNoteOpen: (id) => latest.current.onNoteOpen?.(id),
          onNoteEaten: (id) => latest.current.onNoteEaten?.(id),
          onStep: footstep,
          onHere: () => latest.current.onHere?.(),
          onGone: () => latest.current.onGone?.(),
        });
        if (screen) made.warm();
        made.start();
        setStage(made);
        if (import.meta.env.DEV) Object.assign(window, { stage: made });
      })
      .catch((error) => {
        console.error("Busu Busu could not be drawn:", error);
        latest.current.onFailed?.();
      });
    const watch = new ResizeObserver(() => made?.resize());
    watch.observe(el);
    el.addEventListener("pointerdown", primeAudio);
    return () => {
      live = false;
      watch.disconnect();
      el.removeEventListener("pointerdown", primeAudio);
      quiet?.();
      made?.dispose();
      setStage(null);
    };
  }, [room, numeral, notes, screen, calm]);

  useEffect(() => stage?.setPaint(daySignal), [stage, daySignal]);
  return [canvas, stage];
}

/** The last seven days of sessions, as pom-poms. Today is column six. */
export function pomPoms(sessions: Session[]): StageSession[] {
  return lastSevenDays(sessions).flatMap((day, i) =>
    day.sessions.map((s) => ({ id: s.id, minutes: s.focusSeconds / 60, light: computeDaySignal(new Date(s.startedAt)), day: i }))
  );
}

/** Notes for the line, newest first, pegged in the colour of the hour they were written. */
export function pinnedNotes(notes: Note[]): PinnedNote[] {
  return notes.map((n) => ({ id: n.id, text: n.text, peg: WOOL[computeDaySignal(new Date(n.at))] })).reverse();
}
