import { useId, useRef, useState } from "react";
import { motion } from "motion/react";
import { send } from "../lib/core";
import { note as chime } from "../lib/sound";
import { NAME } from "../lib/name";
import { gentle } from "../motion/springs";

const LONGEST = 400;

interface LetGoProps {
  /** Hands over what was written, from where on the screen it was. */
  onGive: (text: string, x: number, y: number) => void;
  onFinish: () => void;
}

/**
 * A worry, written down and given away. It is never sent to the core, so it is
 * never saved: when it has been eaten, it really is gone.
 */
export default function LetGo({ onGive, onFinish }: Readonly<LetGoProps>) {
  const id = useId();
  const field = useRef<HTMLTextAreaElement>(null);
  const [empty, setEmpty] = useState(true);
  const [given, setGiven] = useState(0);
  const give = () => {
    const el = field.current;
    const text = el?.value.trim();
    if (!el || !text) return;
    const box = el.getBoundingClientRect();
    onGive(text, box.left + Math.min(box.width / 2, 200), box.top);
    chime(4);
    el.value = "";
    el.focus({ preventScroll: true });
    setEmpty(true);
    setGiven((n) => n + 1);
  };
  return (
    <form onSubmit={(e) => { e.preventDefault(); give(); }}>
      <h1 className="title-xl" aria-live="polite">{given ? "That's gone now" : "Let it go"}</h1>
      <label htmlFor={id} className="lead" style={{ display: "block", marginTop: "var(--s4)", maxWidth: "34ch" }}>
        {given ? "Is there anything else?" : `Write down what's bothering you and ${NAME} eats it. Nothing you write here is saved.`}
      </label>
      <textarea
        ref={field} id={id} className="line-input ruled lead" rows={2} maxLength={LONGEST} autoFocus autoComplete="off"
        style={{ marginTop: "var(--s5)", resize: "none", display: "block" }}
        onInput={(e) => setEmpty(e.currentTarget.value.trim() === "")}
        onKeyDown={(e) => {
          if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
          e.preventDefault();
          give();
        }}
      />
      <motion.div layout transition={gentle} style={{ display: "flex", alignItems: "center", gap: "var(--s5)", marginTop: "var(--s5)" }}>
        {(!given || !empty) && <button type="submit" className="pill" disabled={empty}>Give it to {NAME}</button>}
        <button type="button" className={given && empty ? "pill" : "word"} onClick={onFinish}>{given ? "I'm done" : "Finish early"}</button>
      </motion.div>
      <p style={{ marginTop: "var(--s6)", maxWidth: "40ch" }}>
        Too much to carry alone? There are people trained to listen.{" "}
        <button type="button" className="word offer" style={{ padding: "0 0 5px" }} onClick={() => send("open_helplines")}>Find a helpline</button>
      </p>
    </form>
  );
}
