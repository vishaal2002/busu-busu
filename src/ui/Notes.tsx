import { useId, useRef } from "react";
import { AnimatePresence, motion } from "motion/react";
import { send } from "../lib/core";
import { note as chime } from "../lib/sound";
import { gentle } from "../motion/springs";
import { useBusu } from "../state/store";

interface NoteFieldProps {
  label: string;
  autoFocus?: boolean;
  onAdded?: () => void;
  onCancel?: () => void;
  /** Every keystroke, for anyone listening. */
  onType?: () => void;
}

/** One line to get something out of your head. Return keeps it. */
export function NoteField({ label, autoFocus = false, onAdded, onCancel, onType }: Readonly<NoteFieldProps>) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  return (
    <form
      style={{ display: "grid", gap: 6 }}
      onSubmit={(e) => {
        e.preventDefault();
        const el = input.current;
        const text = el?.value.trim();
        if (!el || !text) return onCancel?.();
        send("add_note", { text });
        chime(2);
        el.value = "";
        onAdded?.();
      }}
    >
      <label htmlFor={id}>{label}</label>
      <input
        ref={input} id={id} className="line-input ruled lead" autoComplete="off" maxLength={240} autoFocus={autoFocus} onInput={onType}
        onKeyDown={(e) => {
          if (e.key !== "Escape" || !onCancel) return;
          e.stopPropagation();
          onCancel();
        }}
      />
    </form>
  );
}

/** What is written down so far, oldest first. */
export function NoteList({ height, onDone }: Readonly<{ height: string; onDone?: () => void }>) {
  const notes = useBusu((s) => s.journal.notes);
  return (
    <ul className="scroll" tabIndex={notes.length > 5 ? 0 : undefined} aria-label="Your notes" style={{ maxHeight: height, paddingRight: 8 }}>
      <AnimatePresence initial={false}>
        {notes.map((n) => (
          <motion.li
            key={n.id} layout initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: 24 }} transition={gentle}
            style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: "var(--s5)" }}
          >
            <span className="breaks" style={{ padding: "9px 0", userSelect: "text", WebkitUserSelect: "text" }}>{n.text}</span>
            <button
              type="button" className="word" aria-label={`Done with: ${n.text}`}
              onClick={() => {
                send("remove_note", { id: n.id });
                chime(4);
                onDone?.();
              }}
            >
              Done
            </button>
          </motion.li>
        ))}
      </AnimatePresence>
    </ul>
  );
}
