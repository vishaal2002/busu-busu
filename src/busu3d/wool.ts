import type { DaySignal } from "../state/store";

/** Wool for finished sessions and for pegs, by the light they were made in. */
export const WOOL: Record<DaySignal, string> = { dawn: "#ff8fa0", day: "#ffd23f", dusk: "#ff7a3d", night: "#8b7bf0" };
