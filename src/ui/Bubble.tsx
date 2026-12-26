import { forwardRef, useLayoutEffect, useRef, type ReactNode } from "react";
import { motion } from "motion/react";
import type { Stage } from "../busu3d/stage";
import { bubble } from "../motion/springs";

type Point = { x: number; y: number };

/** Keeps an element on something in the room, frame by frame, without React. */
export function useFollow(stage: Stage | null, where: () => Point | null, place: (at: Point, el: HTMLElement) => string) {
  const el = useRef<HTMLDivElement>(null);
  const latest = useRef({ where, place });
  latest.current = { where, place };
  useLayoutEffect(() => {
    if (!stage) return;
    const follow = () => {
      const at = latest.current.where();
      if (at && el.current) el.current.style.transform = latest.current.place(at, el.current);
    };
    follow();
    stage.followers.add(follow);
    return () => {
      stage.followers.delete(follow);
    };
  }, [stage]);
  return el;
}

/** Tail on the point, but never off the edge of the window. */
function above({ x, y }: Point, el: HTMLElement): string {
  const half = el.offsetWidth / 2 + 12;
  const wide = el.parentElement?.clientWidth ?? window.innerWidth;
  const left = Math.min(Math.max(x, half), Math.max(wide - half, half));
  pointTail(el, x - left);
  return `translate(${left.toFixed(1)}px, ${Math.max(y, el.offsetHeight + 8).toFixed(1)}px) translate(-50%, -100%)`;
}

/** To the right of the point, a third of the way down, and all of it in view. */
function beside({ x, y }: Point, el: HTMLElement): string {
  const { innerWidth, innerHeight } = window;
  const left = Math.min(x, innerWidth - el.offsetWidth - 16);
  const tall = el.offsetHeight;
  const top = Math.min(Math.max(y - tall * 0.36, 16), innerHeight - tall - 16);
  el.style.setProperty("--tail", `${Math.min(Math.max(y - top, 36), Math.max(tall - 36, 36)).toFixed(1)}px`);
  return `translate(${left.toFixed(1)}px, ${top.toFixed(1)}px)`;
}

/** The bubble moves over to fit; its tail keeps pointing at who is talking. */
function pointTail(el: HTMLElement, off: number): void {
  const most = Math.max(el.offsetWidth / 2 - 36, 0);
  el.style.setProperty("--tail", `${Math.min(Math.max(off, -most), most).toFixed(1)}px`);
}

export interface Spoken {
  /** Where the tail points, in px from the top left. */
  x: number;
  y: number;
  /** The bubble stays between these. */
  from: number;
  to: number;
  /** Under the point instead of over it. */
  below: boolean;
}

/** Holds a bubble to a point that stays put. */
function usePlace(at: Spoken | undefined) {
  const el = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const holder = el.current;
    if (!at || !holder) return;
    const place = () => {
      const half = holder.offsetWidth / 2 + 8;
      const x = Math.min(Math.max(at.x, at.from + half), Math.max(at.to - half, at.from + half));
      holder.style.transform = `translate(${Math.round(x - holder.offsetWidth / 2)}px, ${Math.round(at.below ? at.y : at.y - holder.offsetHeight)}px)`;
      pointTail(holder, at.x - x);
    };
    place();
    const watch = new ResizeObserver(place);
    watch.observe(holder);
    return () => watch.disconnect();
  }, [at?.x, at?.y, at?.from, at?.to, at?.below]); // eslint-disable-line react-hooks/exhaustive-deps
  return el;
}

interface BubbleProps {
  /** What its tail points at, in px from the top left. Left out, it sits in the flow. */
  on?: { stage: Stage; where: () => Point | null; /** To the right of it, not over it. */ beside?: boolean };
  /** The same, for a point that does not move. */
  at?: Spoken;
  width?: number;
  /** Read out when it appears. Turn off for bubbles holding controls. */
  live?: boolean;
  children: ReactNode;
}

/** Everything Busu Busu says, in every window. */
const Bubble = forwardRef<HTMLDivElement, Readonly<BubbleProps>>(function Bubble({ on, at, width = 260, live = true, children }, ref) {
  const holder = useFollow(on?.stage ?? null, on?.where ?? (() => null), on?.beside ? beside : above);
  const placed = usePlace(at);
  let origin = `calc(50% + var(--tail, 0px)) ${at?.below ? "0%" : "100%"}`;
  let side = at?.below ? " below" : "";
  if (on?.beside) {
    origin = "0% var(--tail, 50%)";
    side = " beside";
  }
  const spoken = (
    <motion.div
      ref={on || at ? undefined : ref}
      {...bubble} className={`bubble${side}`} data-solid role={live ? "status" : undefined}
      style={{ width: "max-content", maxWidth: width, textAlign: live ? "center" : undefined, textWrap: live ? "balance" : undefined, transformOrigin: origin }}
    >
      {children}
    </motion.div>
  );
  if (at) return <div ref={ref} style={{ position: "absolute", inset: 0, zIndex: "var(--z-speech)", pointerEvents: "none" }}><div ref={placed} style={{ position: "absolute", left: 0, top: 0, pointerEvents: "auto" }}>{spoken}</div></div>;
  if (!on) return spoken;
  return (
    <div ref={ref} style={{ position: "absolute", inset: 0, zIndex: "var(--z-speech)", pointerEvents: "none" }}>
      <div ref={holder} style={{ position: "absolute", left: 0, top: 0, [on.beside ? "paddingLeft" : "paddingBottom"]: 14, pointerEvents: "auto" }}>{spoken}</div>
    </div>
  );
});

export default Bubble;
