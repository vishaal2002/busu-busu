import type { MouseEvent } from "react";
import { motion } from "motion/react";
import { gentle } from "../motion/springs";
import { useBusu } from "../state/store";
import { NAME } from "../lib/name";

/** Places with a name, for keyboards and quick aim. */
const NAMED: [string, number, number][] = [
  ["Top left", 0, 0], ["Top", 0.5, 0], ["Top right", 1, 0],
  ["Left side", 0, 0.5], ["Right side", 1, 0.5],
  ["Bottom left", 0, 1], ["Bottom", 0.5, 1], ["Bottom right", 1, 1],
];
/** Room round the edge of the picture, so a dot in the corner is all there. In percent. */
const INSET = { x: 9, y: 14 };
const place = (x: number, y: number) => ({ left: `${INSET.x + x * (100 - 2 * INSET.x)}%`, top: `${INSET.y + y * (100 - 2 * INSET.y)}%` });
const share = (at: number, inset: number) => Math.min(Math.max((at * 100 - inset) / (100 - 2 * inset), 0), 1);

interface PlacesProps {
  /** Shares of the screen: 0, 0 is the top left. */
  onChoose: (x: number, y: number) => void;
}

/** The screen, small, with Busu Busu on it. Press anywhere. */
export default function Places({ onChoose }: Readonly<PlacesProps>) {
  const perch = useBusu((s) => s.perch);
  const press = (e: MouseEvent<HTMLDivElement>) => {
    // Named places answer for themselves, and exactly.
    if (e.target !== e.currentTarget) return;
    const box = e.currentTarget.getBoundingClientRect();
    onChoose(share((e.clientX - box.left) / box.width, INSET.x), share((e.clientY - box.top) / box.height, INSET.y));
  };
  const here = (x: number, y: number) => Math.abs(perch.x - x) < 0.02 && Math.abs(perch.y - y) < 0.02;
  return (
    <div className="places" role="group" aria-label={`Where ${NAME} sits`} style={{ aspectRatio: screen.width / screen.height }} onClick={press}>
      {NAMED.filter(([, x, y]) => !here(x, y)).map(([name, x, y]) => (
        <button key={name} type="button" aria-label={name} style={place(x, y)} onClick={() => onChoose(x, y)} />
      ))}
      <motion.span aria-hidden className="here" initial={false} animate={place(perch.x, perch.y)} transition={gentle} />
    </div>
  );
}
