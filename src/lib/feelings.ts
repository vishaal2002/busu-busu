import type { After, BreakKind, Feeling, Session } from "../state/store";

/** What people answer when they are asked how they are, and what might help. */
export const FEELINGS: { feeling: Feeling; name: string; remedy: string; kind: BreakKind }[] = [
  { feeling: "woundUp", name: "Wound up", remedy: "Breathe together", kind: "breathe" },
  { feeling: "wornOut", name: "Worn out", remedy: "Rest your eyes", kind: "lookAway" },
  { feeling: "stiff", name: "Stiff", remedy: "Get up and move", kind: "move" },
  { feeling: "onMyMind", name: "Something's on my mind", remedy: "Let it go", kind: "letGo" },
];

export const remedyFor = (feeling: Feeling): BreakKind => FEELINGS.find((f) => f.feeling === feeling)?.kind ?? "breathe";

export const AFTERS: { after: After; name: string }[] = [
  { after: "better", name: "Better" },
  { after: "same", name: "About the same" },
  { after: "worse", name: "Worse" },
];

const KINDS: Record<BreakKind, string> = {
  breathe: "Breathing together",
  lookAway: "Resting your eyes",
  move: "Getting up to move",
  letGo: "Letting something go",
};

/** Fewer answers than this say nothing about anyone. */
const ENOUGH_ANSWERS = 4;
const MOSTLY = 0.6;

/** The kind of break that most often leaves this person better, once that is really known. */
export function whatHelps(sessions: Session[]): { name: string; better: number; of: number } | null {
  let best: { name: string; better: number; of: number } | null = null;
  for (const kind of Object.keys(KINDS) as BreakKind[]) {
    const answered = sessions.filter((s) => s.breakKind === kind && s.after);
    const better = answered.filter((s) => s.after === "better").length;
    if (answered.length < ENOUGH_ANSWERS || better / answered.length < MOSTLY) continue;
    if (!best || better / answered.length > best.better / best.of) best = { name: KINDS[kind], better, of: answered.length };
  }
  return best;
}
