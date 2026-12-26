// One physics vocabulary for the whole app. Import these, never inline spring configs.
import type { Transition } from "motion/react";

export const gentle: Transition = { type: "spring", stiffness: 170, damping: 26 };

/** Words taking their place in the studio. */
export const words = {
  initial: { opacity: 0, y: 14 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -8, transition: { duration: 0.14 } },
  transition: gentle,
};

/** Something Busu Busu says: pops out from the mouth end, leaves quicker. */
export const bubble = {
  initial: { opacity: 0, y: 14, scale: 0.8 },
  animate: { opacity: 1, y: 0, scale: 1 },
  exit: { opacity: 0, y: 6, scale: 0.92, transition: { duration: 0.12 } },
  transition: { type: "spring", stiffness: 460, damping: 24 } as Transition,
};
