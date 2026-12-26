import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { invoke, listen, send, type Stance } from "../lib/core";
import { NAME } from "../lib/name";
import { appear, arrival, disappear } from "../lib/sound";
import { energy, firstName, minutesLeft, plural } from "../lib/time";
import {
  bellyLine, boopLine, doneLine, momentLine, notedLine, purrLine, putDownLine, skippedLine, snoozedLine, tapLine, wakeLine, wanderedLine,
} from "../lib/voice";
import { gentle } from "../motion/springs";
import type { Gesture, Mood } from "../busu3d/brain";
import { useBusu } from "../state/store";
import AskCard from "../ui/AskCard";
import Bubble from "../ui/Bubble";
import { NoteField } from "../ui/Notes";
import Places from "../ui/Places";
import { useSolid } from "../ui/useSolid";
import { useStage } from "../ui/useStage";

/**
 * Busu Busu on your desktop. The window is see-through and Rust moves it; this is
 * the creature itself. Only Busu Busu and what it is saying take the pointer,
 * everything around it clicks straight through.
 */

/** Passing over Busu Busu on the way to somewhere else is not a question. */
const NOTICE_MS = 220;
const LINGER_MS = 450;
/** The body, at the spot in the window where Rust expects it (companion.rs). */
const BODY = { left: 205, top: 330, width: 150, height: 218 };
/** The canvas is larger, for ears and hops. */
const AIR = { width: 320, height: 400 };
const WINDOW = { width: 560, height: 880 };
/** Room the tallest bubble needs over Busu Busu's head. */
const HEADROOM = 318;
const TAIL = 12;
/** Busu Busu stands taller while it asks from here, which is only when it could not come over. */
const ASKING = { scale: 1.18, tail: 50 };

export default function Companion() {
  const clock = useBusu((s) => s.clock);
  const daySignal = useBusu((s) => s.daySignal);
  const [walking, setWalking] = useState(false);
  const [arrived, setArrived] = useState(false);
  const [asleep, setAsleep] = useState(false);
  const [line, setLine] = useState<string | null>(null);
  const [near, setNear] = useState(false);
  const [writing, setWriting] = useState(false);
  const [moving, setMoving] = useState(false);
  const [carried, setCarried] = useState(false);
  const [[left, top, right, bottom], setStance] = useState<Stance>([0, 0, WINDOW.width, WINDOW.height]);
  /** It is on its way to a place you chose. */
  const sent = useRef(false);
  const attention = useRef<ReturnType<typeof setTimeout>>();
  const quiet = useRef<ReturnType<typeof setTimeout>>();

  const say = useCallback((text: string, ms = 3200) => {
    clearTimeout(quiet.current);
    setNear(false);
    setLine(text);
    quiet.current = setTimeout(() => setLine(null), ms);
  }, []);

  const asking = arrived && clock.phase === "asking";
  /** The answer is for this window, not for the one covering the screen. */
  const here = useRef(asking);
  here.current ||= asking;
  const [canvas, stage] = useStage({ room: false }, {
    onTap: (spot) => {
      if (asking || walking) return;
      if (spot === "nose") say(boopLine(), 2200);
      else if (spot === "belly") say(bellyLine(), 2400);
      else if (spot) say(tapLine(daySignal, clock));
    },
    onPickUp: () => {
      if (asking || walking || writing) return false;
      clearTimeout(quiet.current);
      setLine(null);
      setNear(false);
      setCarried(true);
      send("pick_up_companion");
      return true;
    },
    onPutDown: () => {
      setCarried(false);
      send("put_down_companion");
      say(putDownLine(), 2600);
    },
    onPet: (petting) => petting && !asking && say(purrLine(), 2400),
    onMoment: (moment) => !asking && !walking && say(momentLine(moment), 2600),
  });
  useSolid();

  /* ─── How Busu Busu feels ─── */
  const vigour = energy(clock);
  let mood: Mood = "focus";
  if (asking) mood = "asking";
  else if (asleep) mood = "asleep";
  else if (clock.phase === "paused") mood = "paused";
  useEffect(() => stage?.setMood(mood, vigour), [stage, mood, vigour]);

  /* ─── What the native core has to say ─── */
  useEffect(() => {
    if (!stage) return;
    const settle = () => invoke("settle_companion").then((seen) => seen && setStance(seen)).catch(() => {});
    const answer = (text: string, gesture: Gesture) => {
      if (!here.current) return;
      here.current = false;
      react(text, 2600, gesture);
    };
    const react = (text: string, ms: number, ...gestures: Gesture[]) => {
      setArrived(false);
      setAsleep(false);
      stage.play(...gestures);
      say(text, ms);
    };
    settle();
    const offs = [
      listen<Stance>("busu://stance", setStance),
      listen<number>("busu://walk", (dir) => {
        setWalking(true);
        setNear(false);
        setLine(null);
        stage.setWalking(dir >= 0 ? 1 : -1);
      }),
      listen("busu://walk-finished", () => {
        setWalking(false);
        stage.setWalking(0);
        arrival();
        settle();
        if (sent.current) say(putDownLine(), 2600);
        sent.current = false;
      }),
      listen("busu://ask-here", () => {
        setArrived(true);
        stage.play("wave");
      }),
      listen("busu://system-idle", () => setAsleep(true)),
      listen<boolean>("busu://system-active", (tookBreak) =>
        tookBreak ? react(wanderedLine(), 5200, "startle", "tada", "dance") : react(wakeLine(), 2800, "startle", "stretch")
      ),
      // Nobody answered. Busu Busu takes the hint, and goes home without a word.
      listen("busu://ask-retired", () => setArrived(false)),
      listen("busu://snoozed", () => answer(snoozedLine(), "nod")),
      listen("busu://break-done", () => react(doneLine(), 3500, "tada", "twirl")),
      listen("busu://break-skipped", () => answer(skippedLine(), "sulk")),
      listen<string>("busu://achievement", (slug) => react(`${firstName(slug) ?? "Something new"}! Look at you.`, 4600, "tada", "dance")),
      listen("busu://capture/companion", () => {
        setLine(null);
        setWriting(true);
        stage.play("tilt");
      }),
      // Rust knows where the pointer is on the whole screen, not just in here.
      listen<[number, number]>("busu://gaze/companion", ([x, y]) => stage.lookTowards(x, y)),
    ];
    return () => offs.forEach((off) => off());
  }, [stage, say]);

  // The webview hears nothing of the pointer while another app is in front, so
  // strokes arrive through Rust as well.
  const touched = useRef(false);
  useEffect(() => listen<[number, number] | null>("busu://pointer/companion", (at) => {
    const box = canvas.current?.getBoundingClientRect();
    if (at && box) stage?.point(at[0] - box.left, at[1] - box.top);
    else stage?.point(null);
    if (touched.current === (at !== null)) return;
    touched.current = at !== null;
    clearTimeout(attention.current);
    attention.current = setTimeout(() => setNear(at !== null), at ? NOTICE_MS : LINGER_MS);
  }), [stage, canvas]);

  useEffect(() => () => {
    clearTimeout(attention.current);
    clearTimeout(quiet.current);
  }, []);

  const wasAsking = useRef(asking);
  useEffect(() => {
    if (asking !== wasAsking.current) (asking ? appear : disappear)();
    wasAsking.current = asking;
  }, [asking]);

  useEffect(() => {
    if (!near) setMoving(false);
  }, [near]);

  const stopWriting = (kept: boolean) => {
    setWriting(false);
    send("finish_capture");
    if (!kept) return;
    stage?.play("nod");
    say(notedLine(), 2400);
  };

  const minutes = minutesLeft(clock);
  let status = `${plural(minutes, "minute")} left`;
  if (clock.phase === "paused") status = "Paused";
  else if (minutes === 0) status = "Time for a break";

  // Over its head if there is room up there, under its feet if not.
  const above = BODY.top - top;
  const below = above < HEADROOM && above < bottom - BODY.top - BODY.height;
  const at = {
    x: BODY.left + BODY.width / 2, from: left, to: right, below,
    y: below ? BODY.top + BODY.height + TAIL : BODY.top - TAIL - (asking ? ASKING.tail : 0),
  };

  let words: React.ReactNode = null;
  if (carried) words = null;
  else if (writing) {
    words = (
      <Bubble key="writing" at={at} width={300} live={false}>
        <div style={{ width: 256 }}><NoteField label="What's on your mind?" autoFocus onAdded={() => stopWriting(true)} onCancel={() => stopWriting(false)} /></div>
      </Bubble>
    );
  } else if (asking) words = <Bubble key="ask" at={at} width={480} live={false}><AskCard brief /></Bubble>;
  else if (line) words = <Bubble key={line} at={at}><p>{line}</p></Bubble>;
  else if (near && moving && !walking) {
    words = (
      <Bubble key="moving" at={at} live={false}>
        <p style={{ fontWeight: 800 }}>Where should I sit?</p>
        <Places onChoose={(x, y) => {
          sent.current = true;
          setNear(false);
          send("move_companion", { x, y });
        }} />
        <p style={{ width: 208, fontWeight: 500 }}>Or pick me up and carry me.</p>
        <div className="menu" style={{ marginTop: 6 }}>
          <button type="button" className="word" onClick={() => send("hide_companion", { hidden: true })}>Hide until break time</button>
        </div>
      </Bubble>
    );
  } else if (near && !walking) {
    words = (
      <Bubble key="near" at={at} live={false}>
        <p className="nums" style={{ fontWeight: 800 }}>{status}</p>
        <div className="menu">
          <button type="button" className="word" onClick={() => send("begin_break", { feeling: null })}>Take a break</button>
          <button type="button" className="word" onClick={() => setWriting(true)}>Write a note</button>
          <button type="button" className="word" onClick={() => setMoving(true)}>Move {NAME}</button>
          <button type="button" className="word" onClick={() => send("open_home")}>Open {NAME}</button>
        </div>
      </Bubble>
    );
  }

  return (
    <main style={{ position: "relative", ...WINDOW, overflow: "hidden" }}>
      <AnimatePresence mode="popLayout">{words}</AnimatePresence>
      <motion.div
        initial={false} animate={{ scale: asking ? ASKING.scale : 1 }} transition={gentle}
        style={{ position: "absolute", ...BODY, originY: 1 }}
      >
        <canvas ref={canvas} role="img" aria-label={`${NAME}. ${status}`} style={{ ...AIR, position: "absolute", bottom: 0, left: (BODY.width - AIR.width) / 2, touchAction: "none" }} />
        <span data-solid aria-hidden style={{ position: "absolute", inset: 0, pointerEvents: "none" }} />
      </motion.div>
    </main>
  );
}
