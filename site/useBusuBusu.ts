import { useEffect, useRef, useState, type RefObject } from "react";
import { useMotionValueEvent, useReducedMotion, useScroll } from "motion/react";
import type { Stage } from "../src/busu3d/stage";
import { blow, cue, footstep, primeAudio, purr, rustle, thud } from "../src/lib/sound";
import type { DaySignal } from "../src/state/store";
import { Day } from "./day";
import type { SceneId } from "./scenes";

const FONT = "'Gabarito Variable'";
const WOOL_FONT = `800 190px ${FONT}`;

export interface BusuBusu {
  canvas: RefObject<HTMLCanvasElement>;
  stage: Stage | null;
  day: Day | null;
  /** This browser cannot draw it. */
  failed: boolean;
}

/** One Busu Busu behind the whole page, that knows how far down you are. */
export function useBusuBusu(sound: boolean, onScene: (id: SceneId, paint: DaySignal) => void): BusuBusu {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [made, setMade] = useState<{ stage: Stage; day: Day } | null>(null);
  const [failed, setFailed] = useState(false);
  const calm = useReducedMotion() ?? false;
  const { scrollY } = useScroll();
  const heard = useRef(sound);
  heard.current = sound;
  const tell = useRef(onScene);
  tell.current = onScene;

  useMotionValueEvent(scrollY, "change", (y) => made?.day.update(y));

  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    let live = true;
    let stage: Stage | null = null;
    let quiet: (() => void) | null = null;
    const watch = new ResizeObserver((changed) => {
      if (changed.some((c) => c.target === el)) stage?.resize();
      day?.measure(scrollY.get());
    });
    let day: Day | null = null;
    // Phones get fewer, thicker hairs.
    const small = Math.min(window.innerWidth, window.innerHeight) < 600;
    const when = <A extends unknown[]>(play: (...args: A) => void) => (...args: A) => {
      if (heard.current) play(...args);
    };
    Promise.all([import("../src/busu3d/stage"), document.fonts.load(WOOL_FONT, "busu0123456789")])
      .then(([{ Stage }]) => {
        if (!live) return;
        stage = new Stage(el, { room: true, numeralFont: WOOL_FONT, sign: "busu busu", paperFont: FONT, density: small ? 0.5 : 0.85, calm }, {
          onCue: when(cue),
          onKnock: when(thud),
          onBlow: when(blow),
          onRustle: when(rustle),
          onStep: when(footstep),
          onPet: (petting) => {
            quiet?.();
            quiet = petting && heard.current ? purr() : null;
          },
        });
        day = new Day(stage, (id, paint) => tell.current(id, paint));
        day.measure(scrollY.get());
        stage.start();
        watch.observe(el);
        watch.observe(document.body);
        setMade({ stage, day });
        if (import.meta.env.DEV) Object.assign(window, { stage, day });
      })
      .catch((error) => {
        console.error("Busu Busu could not be drawn:", error);
        if (live) setFailed(true);
      });
    return () => {
      live = false;
      watch.disconnect();
      quiet?.();
      stage?.dispose();
      setMade(null);
    };
  }, [calm, scrollY]);

  useEffect(() => {
    if (sound) primeAudio();
  }, [sound]);

  return { canvas, stage: made?.stage ?? null, day: made?.day ?? null, failed };
}
