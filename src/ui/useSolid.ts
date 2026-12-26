import { useEffect, useRef } from "react";
import { send } from "../lib/core";

const CHECK_MS = 300;

/** Tells Rust which parts of a see-through window take the pointer. The body goes last. */
export function useSolid(): void {
  const last = useRef("");
  useEffect(() => {
    const report = () => {
      const areas = [...document.querySelectorAll("[data-solid]")].map((el): [number, number, number, number] => {
        const r = el.getBoundingClientRect();
        return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)];
      });
      const key = JSON.stringify(areas);
      if (key === last.current) return;
      last.current = key;
      send("set_hit_areas", { areas });
    };
    report();
    const timer = setInterval(report, CHECK_MS);
    return () => clearInterval(timer);
  }, []);
}
