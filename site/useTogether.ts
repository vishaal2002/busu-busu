import { useCallback, useEffect, useRef, useState } from "react";
import { animate, useReducedMotion } from "motion/react";
import type { Stage } from "../src/busu3d/stage";
import type { Day } from "./day";

export type Answer = "woundUp" | "wornOut" | "stiff";

export interface Together {
  doing: Answer | null;
  /** What Busu Busu is asking you to do right now. */
  line: string;
  answer: (feeling: Answer) => void;
  stop: () => void;
}

const BREATHS = 3;

/** A taste of what the app does with each answer. */
export function useTogether(stage: Stage | null, day: Day | null): Together {
  const [doing, setDoing] = useState<Answer | null>(null);
  const [line, setLine] = useState("");
  const calm = useReducedMotion() ?? false;
  const cancel = useRef<AbortController | null>(null);

  const stop = useCallback(() => {
    if (!cancel.current) return;
    cancel.current.abort();
    cancel.current = null;
    setDoing(null);
    day?.resume();
    stage?.play("nod");
  }, [stage, day]);

  const answer = useCallback((feeling: Answer) => {
    cancel.current?.abort();
    const mine = (cancel.current = new AbortController());
    const { signal } = mine;
    setDoing(feeling);
    const wait = (seconds: number) => new Promise<void>((done, gone) => {
      const timer = setTimeout(done, seconds * 1000);
      signal.addEventListener("abort", () => {
        clearTimeout(timer);
        gone(signal.reason);
      }, { once: true });
    });
    const breathe = (from: number, to: number, seconds: number) => {
      if (!stage) return wait(seconds);
      const move = animate(from, to, { duration: seconds, ease: "easeInOut", onUpdate: (v) => stage.setBreath(v) });
      signal.addEventListener("abort", () => move.stop(), { once: true });
      return wait(seconds);
    };
    const acts: Record<Answer, () => Promise<void>> = {
      async woundUp() {
        stage?.setMood("breathe", 0.8);
        for (let i = 0; i < BREATHS; i++) {
          setLine("Breathe in with me");
          await breathe(0, 1, 4);
          setLine("And slowly out");
          await breathe(1, 0, 6);
        }
      },
      async wornOut() {
        stage?.setMood("away", 0.4);
        stage?.setDark(1);
        setLine("Look at something far away. I'll wait.");
        await wait(12);
      },
      async stiff() {
        stage?.setMood("move", 0.9);
        setLine("Up you get. Shoulders first.");
        if (!calm) stage?.play("stretch", "dance");
        await wait(5);
        setLine("Now shake it out!");
        if (!calm) stage?.play("shake", "twirl", "clap");
        await wait(6);
      },
    };
    acts[feeling]().then(stop).catch(() => {});
  }, [stage, calm, stop]);

  // Walking off down the page is an answer too.
  useEffect(() => {
    const section = document.getElementById("visit");
    if (!doing || !section) return;
    const watch = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) stop();
    }, { rootMargin: "-50% 0px -49% 0px" });
    watch.observe(section);
    return () => watch.disconnect();
  }, [doing, stop]);

  useEffect(() => () => cancel.current?.abort(), []);

  return { doing, line, answer, stop };
}
