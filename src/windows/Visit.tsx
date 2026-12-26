import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { invoke, listen, send } from "../lib/core";
import { appear, arrival, disappear } from "../lib/sound";
import { energy } from "../lib/time";
import { notedLine, purrLine, skippedLine, snoozedLine } from "../lib/voice";
import { useBusu } from "../state/store";
import AskCard from "../ui/AskCard";
import Bubble from "../ui/Bubble";
import { NoteField } from "../ui/Notes";
import { useSolid } from "../ui/useSolid";
import { useStage } from "../ui/useStage";

/**
 * Coming over to ask how you are. The window covers the screen and is empty but
 * for a creature walking towards you, until it stands in the middle, as large
 * as life. Rust opens this a little early and closes it once it is over.
 */

type Part = "waiting" | "coming" | "here" | "leaving" | "over";

/** With no creature to look at by then, the words come alone. */
const WORDS_ANYWAY_MS = 2600;
/** Long enough to read what it says before it turns round. */
const LAST_WORDS_MS = 1700;
/** How long the break takes to come up over all this. */
const UNTIL_BREAK_S = 0.7;

export default function Visit() {
  const clock = useBusu((s) => s.clock);
  const calm = useReducedMotion() ?? false;
  const [part, show] = useState<Part>("waiting");
  const [alone, setAlone] = useState(false);
  const [line, setLine] = useState<string | null>(null);
  const [writing, setWriting] = useState(false);
  const [body, setBody] = useState<{ left: number; top: number; width: number; height: number } | null>(null);
  const now = useRef(part);
  // Known at once, because the next thing may happen before React has drawn this one.
  const setPart = useCallback((next: Part) => {
    now.current = next;
    show(next);
  }, []);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const later = useCallback((what: () => void, ms: number) => {
    timers.current = [...timers.current, setTimeout(what, ms)];
  }, []);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const over = useCallback(() => {
    if (now.current === "over") return;
    setPart("over");
    send("end_visit");
  }, [setPart]);

  const asking = clock.phase === "asking";
  const [canvas, stage] = useStage({ room: false, screen: true }, {
    onHere: () => {
      if (now.current !== "coming") return;
      setPart("here");
      arrival();
    },
    onGone: over,
    onPet: (petting) => petting && !asking && setLine(purrLine()),
    onFailed: () => setAlone(true),
  });
  useSolid();

  /* ─── There ─── */
  useEffect(() => {
    if (!asking || part !== "waiting") return;
    if (!stage && !alone) {
      const timer = setTimeout(() => setAlone(true), WORDS_ANYWAY_MS);
      return () => clearTimeout(timer);
    }
    let live = true;
    invoke("start_visit").then((from) => {
      if (!live || !from) return;
      if (!stage) {
        setPart("here");
        return;
      }
      setPart("coming");
      stage.come(from);
      // The small one stays until this one has really been drawn over it.
      requestAnimationFrame(() => requestAnimationFrame(() => send("visit_began")));
    }).catch((error) => console.error("Could not set off:", error));
    return () => {
      live = false;
    };
  }, [asking, part, stage, alone, setPart]);

  const vigour = energy(clock);
  useEffect(() => stage?.setMood(part === "waiting" || part === "leaving" ? "focus" : "asking", vigour), [stage, part, vigour]);

  const here = part === "here";
  useEffect(() => {
    if (!here) return;
    appear();
    stage?.play("shake", "wave");
    const measure = () => {
      if (!stage) return;
      const head = stage.topOfBusu();
      const height = window.innerHeight - head.y;
      setBody({ left: head.x - height * 0.33, top: head.y, width: height * 0.66, height });
    };
    measure();
    window.addEventListener("resize", measure);
    return () => {
      window.removeEventListener("resize", measure);
      disappear();
    };
  }, [here, stage]);

  /* ─── And back ─── */
  const going = useRef(false);
  const leave = useCallback((last: string | null) => {
    if (going.current || (now.current !== "here" && now.current !== "coming")) return;
    going.current = true;
    setLine(last);
    setWriting(false);
    later(() => {
      setLine(null);
      setPart("leaving");
      if (stage) stage.leave();
      else over();
    }, last ? LAST_WORDS_MS : 0);
  }, [stage, later, over, setPart]);

  useEffect(() => {
    const offs = [
      listen("busu://snoozed", () => {
        stage?.play("nod");
        leave(snoozedLine());
      }),
      listen("busu://break-skipped", () => {
        stage?.play("sulk");
        leave(skippedLine());
      }),
      // Nobody answered. It takes the hint, and goes home without a word.
      listen("busu://ask-retired", () => leave(null)),
      listen("busu://system-idle", () => leave(null)),
      listen("busu://capture/visit", () => {
        if (now.current === "here") setWriting(true);
      }),
      listen<[number, number]>("busu://gaze/visit", ([x, y]) => now.current === "here" && stage?.lookTowards(x, y)),
      listen<[number, number] | null>("busu://pointer/visit", (at) => {
        if (at && now.current === "here") stage?.point(at[0], at[1]);
        else stage?.point(null);
      }),
    ];
    return () => offs.forEach((off) => off());
  }, [stage, leave]);

  const onBreak = clock.phase === "onBreak";
  useEffect(() => {
    if (onBreak) stage?.play("nod");
  }, [onBreak, stage]);

  const stopWriting = (kept: boolean) => {
    setWriting(false);
    send("finish_capture");
    if (!kept) return;
    stage?.play("nod");
    setLine(notedLine());
    later(() => setLine(null), 2200);
  };

  let words: { key: string; what: React.ReactNode; live: boolean } | null = null;
  if (here && writing) {
    words = { key: "writing", live: false, what: <div style={{ width: 280 }}><NoteField label="What's on your mind?" autoFocus onAdded={() => stopWriting(true)} onCancel={() => stopWriting(false)} /></div> };
  } else if (here && line) words = { key: line, live: true, what: <p>{line}</p> };
  else if (here && asking) words = { key: "ask", live: false, what: <AskCard /> };

  return (
    <motion.main
      initial={false} animate={{ opacity: onBreak || part === "over" && !stage ? 0 : 1 }} transition={{ delay: onBreak ? UNTIL_BREAK_S : 0, duration: 0.35 }}
      style={{ position: "relative", height: "100%", overflow: "hidden" }}
    >
      <motion.canvas
        ref={canvas} role="img" aria-label="Your companion, come over to see how you are"
        initial={false} animate={{ opacity: part === "waiting" || (calm && part === "leaving") ? 0 : 1 }} transition={{ duration: calm ? 0.4 : 0 }}
        style={{ position: "absolute", inset: 0, width: "100%", height: "100%", display: "block", touchAction: "none" }}
      />
      <AnimatePresence mode="popLayout">
        {words && !onBreak && (stage
          ? <Bubble key={words.key} on={{ stage, where: () => stage.besideBusu(), beside: true }} width={430} live={words.live}>{words.what}</Bubble>
          : <Bubble key={words.key} at={{ x: window.innerWidth / 2, y: window.innerHeight * 0.68, from: 0, to: window.innerWidth, below: false }} width={430} live={words.live}>{words.what}</Bubble>)}
      </AnimatePresence>
      {/* Pressing Busu Busu is not pressing the page behind it. */}
      {here && body && <span data-solid aria-hidden style={{ position: "absolute", ...body, pointerEvents: "none" }} />}
    </motion.main>
  );
}
