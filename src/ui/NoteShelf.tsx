import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import { gentle } from "../motion/springs";
import type { Stage } from "../busu3d/stage";
import { useBusu } from "../state/store";
import { useFollow } from "./Bubble";
import { pinnedNotes } from "./useStage";
import { NAME } from "../lib/name";

interface NoteShelfProps {
  stage: Stage;
  /** The note held up to read, if any. */
  open: string | null;
  /** The words the notes hang below, and the ones they stop above. */
  below: HTMLElement | null;
  above: HTMLElement | null;
}

const COPIED_MS = 1600;

/** What you can do with the note you are reading. */
function OpenNote({ stage, id, text }: Readonly<{ stage: Stage; id: string; text: string }>) {
  const bar = useFollow(stage, () => stage.footOfNote(id), ({ x, y }) => `translate(${x.toFixed(1)}px, ${(y + 14).toFixed(1)}px) translateX(-50%)`);
  const [copied, setCopied] = useState(false);
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => first.current?.focus({ preventScroll: true }), [id]);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), COPIED_MS);
    return () => clearTimeout(timer);
  }, [copied]);
  return (
    <div ref={bar} className="words" style={{ left: 0, top: 0 }}>
      <motion.div
        initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ ...gentle, delay: 0.12 }}
        role="group" aria-label={`Note: ${text}`} style={{ display: "flex", alignItems: "center", gap: "var(--s5)" }}
      >
        <button ref={first} type="button" className="pill" onClick={() => stage.feedNote(id)}>Done, feed it to {NAME}</button>
        <button type="button" className="word" onClick={() => navigator.clipboard.writeText(text).then(() => setCopied(true)).catch(() => {})}>
          <span aria-live="polite">{copied ? "Copied" : "Copy"}</span>
        </button>
        <button type="button" className="word" onClick={() => stage.openNote(null)}>Put back</button>
      </motion.div>
    </div>
  );
}

/** The notes themselves are in the studio. This is the part made of words. */
export default function NoteShelf({ stage, open, below, above }: Readonly<NoteShelfProps>) {
  const notes = useBusu((s) => s.journal.notes);
  const reading = notes.find((n) => n.id === open);

  useLayoutEffect(() => {
    if (!below || !above) return;
    // Offsets, not the box on screen: the heading may still be sliding in.
    const measure = () => {
      const top = (below.offsetParent as HTMLElement | null)?.offsetTop ?? 0;
      stage.setNotesRoom(above.offsetLeft, top + below.offsetTop + below.offsetHeight + 16, above.offsetTop - 8);
    };
    measure();
    const watch = new ResizeObserver(() => requestAnimationFrame(measure));
    watch.observe(document.body);
    watch.observe(below);
    return () => watch.disconnect();
  }, [stage, below, above]);

  useEffect(() => stage.setNotes(pinnedNotes(notes)), [stage, notes]);
  useEffect(() => () => stage.pointAtNote(null), [stage]);

  return (
    <>
      {reading ? <OpenNote key={reading.id} stage={stage} id={reading.id} text={reading.text} /> : (
        <ul className="sr-only" aria-label="Your notes">
          {[...notes].reverse().map((n) => (
            <li key={n.id}>
              <button type="button" onFocus={() => stage.pointAtNote(n.id)} onBlur={() => stage.pointAtNote(null)} onClick={() => stage.openNote(n.id)}>{n.text}</button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
