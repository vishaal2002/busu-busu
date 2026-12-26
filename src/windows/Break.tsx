import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { invoke, send } from "../lib/core";
import { AFTERS, remedyFor } from "../lib/feelings";
import { NAME } from "../lib/name";
import { note, startSoundscape } from "../lib/sound";
import type { Scene, Soundscape } from "../lib/soundscape";
import { firstName, spokenDuration } from "../lib/time";
import { doneLine, heavyLine } from "../lib/voice";
import { words } from "../motion/springs";
import type { Mood } from "../busu3d/brain";
import { useBusu, type After, type BreakKind, type Session } from "../state/store";
import Bubble from "../ui/Bubble";
import LetGo from "../ui/LetGo";
import { NoteList } from "../ui/Notes";
import { pomPoms, useStage } from "../ui/useStage";

/** The break. Busu Busu takes it with you: whatever you should do, it is doing. */

type Step = "choosing" | BreakKind | "done";

const INHALE_S = 4;
const EXHALE_S = 6;
/** With no answer the screen goes dark by itself, so looking away is the default. */
const CHOOSE_FOR_YOU_MS = 15_000;
/** How long the breath stays yours after letting go of the space bar. */
const FOLLOW_YOU_MS = 4_000;
/** Stillness this long means someone really did get up. */
const GONE_AFTER_MS = 20_000;
/** Backing out sooner than this is changing your mind, not a break. */
const TOO_SHORT_S = 20;
/** How long the words stay once the light is out, and after a nudge. */
const WORDS_MS = 7_000;
const TODAY = 6;
/** A worry has to be chewed before there is anything to say about it. */
const CHEW_MS = 2300;
const SPEECH_MS = 3600;

const MOODS: Record<Step, Mood> = { choosing: "asking", breathe: "breathe", lookAway: "away", move: "move", letGo: "asking", done: "proud" };

const SCENES: Record<Step, Scene> = { choosing: "arrive", breathe: "breathe", lookAway: "away", move: "move", letGo: "rest", done: "rest" };
const VOLUME = 0.9;
/** The sound fades before the window goes, instead of being cut off with it. */
const FADE_OUT_MS = 600;

const ease = (t: number) => t * t * (3 - 2 * t);

/* ─── Choosing ─────────────────────────────────────────────────────── */

interface ChoosingProps {
  onChoose: (kind: BreakKind) => void;
  /** Busu Busu shows what each one is like before you pick it. */
  onPreview: (kind: BreakKind | null) => void;
  onLeave: () => void;
}

function Choosing({ onChoose, onPreview, onLeave }: Readonly<ChoosingProps>) {
  const breakSeconds = useBusu((s) => s.settings.breakSeconds);
  // The keyboard starts here, without picking anything yet.
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus({ preventScroll: true }), []);
  const choices: [BreakKind, string, string][] = [
    ["breathe", `Breathe with ${NAME}`, `Slow breaths together for ${spokenDuration(breakSeconds)}.`],
    ["lookAway", "Rest your eyes", "The screen goes dark. A bell calls you back."],
    ["move", "Get up and move", `${NAME} waits here until you come back.`],
    ["letGo", "Let something go", `Feed ${NAME} a worry.`],
  ];
  return (
    <>
      <h1 ref={heading} tabIndex={-1} className="title-xl">Break time</h1>
      <div style={{ display: "grid", justifyItems: "start", gap: "clamp(12px, 2.4vh, 24px)", marginTop: "var(--s6)" }}>
        {choices.map(([kind, name, about]) => (
          <button
            key={kind} type="button" onClick={() => onChoose(kind)}
            onPointerEnter={() => onPreview(kind)} onPointerLeave={() => onPreview(null)} onFocus={() => onPreview(kind)} onBlur={() => onPreview(null)}
          >
            <span className="word" style={{ fontSize: "clamp(26px, 2.6vw, 38px)", fontWeight: 800, lineHeight: 1.1, padding: "2px 0 8px", display: "inline-block" }}>{name}</span>
            <span style={{ display: "block", fontWeight: 500 }}>{about}</span>
          </button>
        ))}
        <button type="button" className="word" onClick={onLeave}>Not now</button>
      </div>
    </>
  );
}

/* ─── How that left you ────────────────────────────────────────────── */

function HowNow({ session, onAnswer }: Readonly<{ session: Session; onAnswer: (after: After) => void }>) {
  const [after, setAfter] = useState<After | null>(null);
  if (!after) {
    return (
      <div role="group" aria-labelledby="how-now">
        <h2 id="how-now" className="lead">How do you feel now?</h2>
        <div style={{ display: "flex", gap: "var(--s5)" }}>
          {AFTERS.map(({ after: answer, name }) => (
            <button
              key={answer} type="button" className="word"
              onClick={() => {
                setAfter(answer);
                send("feel_after", { id: session.id, after: answer });
                note(answer === "better" ? 4 : 1);
                onAnswer(answer);
              }}
            >
              {name}
            </button>
          ))}
        </div>
      </div>
    );
  }
  return (
    <motion.div {...words} role="status" style={{ maxWidth: "36ch" }}>
      {after === "better" && <p className="lead">I'm glad. I'll remember what helped.</p>}
      {after === "same" && <p className="lead">That's all right. Go easy on yourself, and take another one soon.</p>}
      {after === "worse" && (
        <>
          <p className="lead">I'm sorry. You don't have to be alone with it. Tell someone you trust, or someone who is trained to listen.</p>
          <button type="button" className="word offer" onClick={() => send("open_helplines")}>Find a helpline</button>
        </>
      )}
    </motion.div>
  );
}

/* ─── Afterwards ───────────────────────────────────────────────────── */

function Done({ session, onNoteDone, onAnswer, onClose }: Readonly<{ session: Session | null; onNoteDone: () => void; onAnswer: (after: After) => void; onClose: () => void }>) {
  const hasNotes = useBusu((s) => s.journal.notes.length > 0);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => button.current?.focus({ preventScroll: true }), []);
  const firsts = session?.marks.map(firstName).filter((n) => n !== null) ?? [];
  return (
    <>
      <h1 className="title-xl">{session ? `${spokenDuration(session.focusSeconds)} of focus, done` : "Nicely rested"}</h1>
      {firsts.length > 0 && <p className="lead" style={{ marginTop: "var(--s4)" }}>{firsts.join(". ")}.</p>}
      {session && <div style={{ marginTop: "var(--s5)" }}><HowNow session={session} onAnswer={onAnswer} /></div>}
      {hasNotes && (
        <section style={{ marginTop: "var(--s5)" }}>
          <h2 className="lead">You wrote these down earlier</h2>
          <NoteList height="26vh" onDone={onNoteDone} />
        </section>
      )}
      <button ref={button} type="button" className="pill" style={{ marginTop: "var(--s6)" }} onClick={onClose}>Back to focus</button>
    </>
  );
}

/* ─── The window ───────────────────────────────────────────────────── */

export default function Break() {
  const breakSeconds = useBusu((s) => s.settings.breakSeconds);
  const sessions = useBusu((s) => s.journal.sessions);
  const phase = useBusu((s) => s.clock.phase);
  const feeling = useBusu((s) => s.clock.feeling);
  const [step, setStep] = useState<Step>("choosing");
  const [preview, setPreview] = useState<BreakKind | null>(null);
  const [inhaling, setInhaling] = useState(true);
  const [session, setSession] = useState<Session | null>(null);
  const [line, setLine] = useState<string | null>(null);

  const [canvas, stage] = useStage({ room: true, notes: true });
  const began = useRef(0);
  const leaving = useRef(false);
  const closing = useRef(false);
  /** Something was handed over, so this was a break however short it was. */
  const given = useRef(false);
  const [going, setGoing] = useState(false);
  const sound = useRef<Soundscape | null>(null);
  const hand = useRef({ down: false, at: -Infinity });

  useEffect(() => {
    const playing = startSoundscape("arrive", VOLUME);
    sound.current = playing;
    return () => playing.stop();
  }, []);
  useEffect(() => sound.current?.setScene(SCENES[step]), [step]);

  const close = useCallback((command: "close_break" | "cancel_break") => {
    if (closing.current) return;
    closing.current = true;
    sound.current?.stop(FADE_OUT_MS / 1000);
    setGoing(true);
    setTimeout(() => send(command), FADE_OUT_MS);
  }, []);

  const begin = useCallback((kind: BreakKind) => {
    began.current = performance.now();
    note(1);
    setPreview(null);
    setStep(kind);
  }, []);

  const finish = useCallback(async (kind: BreakKind) => {
    if (leaving.current) return;
    leaving.current = true;
    const spent = Math.round((performance.now() - began.current) / 1000);
    if (!given.current && spent < TOO_SHORT_S && spent < breakSeconds) {
      close("cancel_break");
      return;
    }
    if (kind === "lookAway" || kind === "move") sound.current?.bell();
    setSession(await invoke("finish_break", { kind, breakSeconds: spent }).catch(() => null));
    setStep("done");
  }, [breakSeconds, close]);

  // They have already said what this break is for.
  const chosen = useRef(false);
  useEffect(() => {
    if (phase !== "onBreak" || !feeling || chosen.current) return;
    chosen.current = true;
    begin(remedyFor(feeling));
  }, [phase, feeling, begin]);

  const speech = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => () => speech.current.forEach(clearTimeout), []);
  const give = useCallback((text: string, x: number, y: number) => {
    given.current = true;
    stage?.devour(text, x, y);
    speech.current.forEach(clearTimeout);
    setLine(null);
    speech.current = [setTimeout(() => setLine(heavyLine()), CHEW_MS), setTimeout(() => setLine(null), CHEW_MS + SPEECH_MS)];
  }, [stage]);

  /** This is not the moment for dancing. */
  const [quiet, setQuiet] = useState(false);
  const answer = useCallback((after: After) => {
    speech.current.forEach(clearTimeout);
    setLine(null);
    if (after === "better") stage?.play("clap", "dance");
    else {
      setQuiet(true);
      stage?.play("tilt");
    }
  }, [stage]);

  const leave = useCallback(() => {
    if (leaving.current) return;
    leaving.current = true;
    close("cancel_break");
  }, [close]);

  /* ─── The studio follows along ─── */
  const shown = step === "choosing" && preview ? preview : step;
  useEffect(() => stage?.setShot("break", true), [stage]);
  useEffect(() => stage?.setMood(quiet ? "focus" : MOODS[shown], quiet ? 0.7 : 1), [stage, shown, quiet]);
  useEffect(() => stage?.setSessions(step === "letGo" ? [] : pomPoms(sessions), TODAY), [stage, sessions, step]);
  useEffect(() => stage?.setDark(step === "lookAway" ? 1 : 0), [stage, step]);
  useEffect(() => {
    if (step !== "done" || !stage) return;
    stage.play("tada", "dance");
    speech.current.forEach(clearTimeout);
    speech.current = [setTimeout(() => setLine(doneLine()), 1600)];
  }, [stage, step]);

  /* ─── Lights out: the words go too, until the pointer moves ─── */
  const [lit, setLit] = useState(true);
  useEffect(() => {
    if (step !== "lookAway" || !stage) return;
    let timer = setTimeout(() => setLit(false), WORDS_MS);
    const nobodyLooking = setTimeout(() => stage.sleep(), WORDS_MS);
    const stir = (e: PointerEvent) => {
      if (Math.abs(e.movementX) + Math.abs(e.movementY) < 3) return;
      setLit(true);
      clearTimeout(timer);
      timer = setTimeout(() => setLit(false), WORDS_MS / 2);
    };
    window.addEventListener("pointermove", stir, { passive: true });
    return () => {
      clearTimeout(timer);
      clearTimeout(nobodyLooking);
      window.removeEventListener("pointermove", stir);
      setLit(true);
      stage.start();
    };
  }, [step, stage]);

  /* ─── Breathing: Busu Busu leads, or the space bar does ─── */
  useEffect(() => {
    if (step !== "breathe" || !stage) return;
    let breath = 0;
    let phase = 0;
    let last = performance.now();
    let inward = true;
    sound.current?.turn(true);
    let frame = requestAnimationFrame(function tick(now) {
      frame = requestAnimationFrame(tick);
      const dt = Math.min(now - last, 60) / 1000;
      last = now;
      if (hand.current.down || now - hand.current.at < FOLLOW_YOU_MS) {
        phase = hand.current.down ? 0 : INHALE_S;
      } else phase = (phase + dt) % (INHALE_S + EXHALE_S);
      const wasInward = inward;
      inward = phase < INHALE_S;
      breath = Math.min(Math.max(breath + (inward ? dt / INHALE_S : -dt / EXHALE_S), 0), 1);
      stage.setBreath(ease(breath));
      sound.current?.setBreath(ease(breath));
      if (inward !== wasInward) {
        setInhaling(inward);
        sound.current?.turn(inward);
      }
    });
    return () => {
      cancelAnimationFrame(frame);
      stage.setBreath(null);
    };
  }, [step, stage]);

  /* ─── No answer: put the light out and let them look away ─── */
  useEffect(() => {
    if (step !== "choosing" || phase !== "onBreak") return;
    let timer = setTimeout(() => begin("lookAway"), CHOOSE_FOR_YOU_MS);
    const again = () => {
      clearTimeout(timer);
      timer = setTimeout(() => begin("lookAway"), CHOOSE_FOR_YOU_MS);
    };
    window.addEventListener("pointermove", again, { passive: true });
    window.addEventListener("keydown", again);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pointermove", again);
      window.removeEventListener("keydown", again);
    };
  }, [step, phase, begin]);

  /* ─── Keys ─── */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (step === "choosing") leave();
        else if (step === "done") close("close_break");
        else finish(step);
      }
      if (step === "breathe" && e.key === " ") {
        e.preventDefault();
        if (!e.repeat) hand.current = { down: true, at: performance.now() };
      }
    };
    const onUp = (e: KeyboardEvent) => {
      if (e.key === " " && hand.current.down) hand.current = { down: false, at: performance.now() };
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onUp);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onUp);
    };
  }, [step, finish, leave, close]);

  /* ─── Noticing that someone came back ─── */
  useEffect(() => {
    if (step !== "move") return;
    let last = performance.now();
    const here = () => {
      const now = performance.now();
      const gap = now - last;
      last = now;
      if (gap > GONE_AFTER_MS) finish("move");
    };
    window.addEventListener("pointermove", here, { passive: true });
    window.addEventListener("keydown", here);
    return () => {
      window.removeEventListener("pointermove", here);
      window.removeEventListener("keydown", here);
    };
  }, [step, finish]);

  /* ─── Time's up. A timer, because frames stop when the screen sleeps ─── */
  useEffect(() => {
    if (step !== "breathe" && step !== "lookAway") return;
    const timer = setTimeout(() => finish(step), breakSeconds * 1000);
    return () => clearTimeout(timer);
  }, [step, breakSeconds, finish]);

  const during = useMemo((): [string, string] | null => {
    if (step === "breathe") return [inhaling ? "Breathe in" : "Breathe out", `Follow ${NAME}. Or hold the space bar as you breathe in, and ${NAME} follows you.`];
    if (step === "lookAway") return ["Look at something far away", "Nothing happens on the screen. Wait for the bell."];
    if (step === "move") return ["Go on, stretch your legs", `${NAME} will notice when you come back.`];
    return null;
  }, [step, inhaling]);

  return (
    <main
      className="studio"
      onPointerDown={() => step === "breathe" && (hand.current = { down: true, at: performance.now() })}
      onPointerUp={() => hand.current.down && (hand.current = { down: false, at: performance.now() })}
    >
      <canvas ref={canvas} aria-hidden />
      <motion.div
        aria-hidden className="words" initial={false} animate={{ opacity: step === "lookAway" ? 1 : 0 }} transition={{ duration: step === "lookAway" ? 6 : 1.4, ease: "easeInOut" }}
        style={{ inset: 0, background: "#05070d" }}
      />

      <section
        className="words" data-day-signal={step === "lookAway" ? "night" : undefined}
        style={{ left: "clamp(36px, 6.5vw, 130px)", top: "50%", transform: "translateY(-54%)", width: "min(680px, 41vw)", color: "var(--ink)" }}
      >
        <AnimatePresence mode="wait">
          <motion.div key={step} {...words}>
            {step === "choosing" && phase === "onBreak" && !feeling && <Choosing onChoose={begin} onPreview={setPreview} onLeave={leave} />}
            {step === "letGo" && <LetGo onGive={give} onFinish={() => finish("letGo")} />}
            {during && step !== "choosing" && step !== "done" && (
              <motion.div animate={{ opacity: lit ? 1 : 0 }} transition={{ duration: lit ? 0.4 : 2.5 }}>
                <h1 className="title-xl" aria-live="polite">{during[0]}</h1>
                <p className="lead" style={{ marginTop: "var(--s4)", maxWidth: "32ch" }}>{during[1]}</p>
                <button type="button" className="word" style={{ marginTop: "var(--s5)" }} onPointerDown={(e) => e.stopPropagation()} onClick={() => finish(step)}>
                  {step === "move" ? "I'm back" : "Finish early"}
                </button>
              </motion.div>
            )}
            {step === "done" && <Done session={session} onNoteDone={() => stage?.nibble()} onAnswer={answer} onClose={() => close("close_break")} />}
          </motion.div>
        </AnimatePresence>
      </section>

      <motion.div
        aria-hidden className="words" initial={false} animate={{ opacity: going ? 1 : 0 }} transition={{ duration: FADE_OUT_MS / 1000, ease: "easeInOut" }}
        style={{ inset: 0, background: "var(--paint)" }}
      />

      <AnimatePresence>
        {line && stage && <Bubble key={line} on={{ stage, where: () => stage.topOfBusu() }}><p>{line}</p></Bubble>}
      </AnimatePresence>
    </main>
  );
}
