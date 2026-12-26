import type { Moment } from "../busu3d/stage";
import type { Clock, DaySignal } from "../state/store";
import { NAME } from "./name";
import { breakTime, energy, minutesLeft, plural } from "./time";

/**
 * What Busu Busu says. It is earnest, a little dramatic, very fond of pom-poms, and
 * it never tells anyone off, or how they ought to feel. Lines rotate so none lands twice in a row.
 */

const recent: string[] = [];
const RECENT_CAP = 8;

function pick(pool: readonly string[]): string {
  const fresh = pool.filter((l) => !recent.includes(l));
  const choices = fresh.length > 0 ? fresh : pool;
  const line = choices[Math.floor(Math.random() * choices.length)];
  recent.unshift(line);
  if (recent.length > RECENT_CAP) recent.length = RECENT_CAP;
  return line;
}

const AWAKE = [
  "I'm very awake. Look how awake I am.",
  "You work. I'll guard the pom-poms.",
  "I'm helping. This is me helping.",
  "My ears are up, so you know it's going well.",
  "Hi! Okay. Back to work, both of us.",
];
const FADING = [
  "My ears are getting heavy.",
  "I'm not sleepy. You're sleepy.",
  "Is the floor getting softer, or is it me?",
  "Still here. Slightly flatter.",
];
const SPENT = ["I could nap on this very rug.", "My eyes keep closing by themselves.", "Break soon? Break soon.", "I have gone completely floppy."];

/** Things to try, for people who like being told. */
const TRICKS = [
  "Hold my belly. Keep holding. You'll see.",
  "Click me twice and I'll come over.",
  "Put a pom-pom on my head. I can balance.",
  "Don't press my nose three times. Really, don't.",
  "Pull my ears. They're very springy.",
  "You can pick me up. Put me anywhere you like.",
];

const BY_LIGHT: Record<DaySignal, readonly string[]> = {
  dawn: ["Good morning! I slept on my ears funny.", "Early! I like early."],
  day: ["Good light today. My fur looks excellent."],
  dusk: ["Golden hour. This is my best angle.", "Good evening. I saved you a spot."],
  night: ["It's late. I won't tell anyone.", "Night shift. Very mysterious."],
};

const BOOP = ["That's my nose!", "Boop received.", "Again. No, wait. Yes, again.", "It's a very pressable nose."];
const BELLY = ["Ha! That's the ticklish bit.", "Not the belly! Okay, the belly.", "Hehehe."];
const PURR = ["Mmm. A little to the left.", "Don't stop.", "This is why I have fur."];
const WAKE = ["You're back! I wasn't asleep.", "Oh! Hello again.", "I kept everything exactly where it was."];
const WANDERED = ["You took a break by yourself. I'm so proud. New pom-pom!"];
const DONE = ["Look at us. So rested.", "New pom-pom! That one's yours.", "I feel fluffier. Do you feel fluffier?"];
const SKIPPED = ["Okay. I'll hold my yawn.", "Next time, then.", "All right. I'm fine. This is fine."];
const SNOOZED = ["Ten more minutes. I can do ten.", "Okay. I'll stretch in the meantime."];
const NOTED = ["Got it. You can forget it now.", "Up on the line it goes.", "Safe with me."];
const PUT_DOWN = ["Ooh. Good view from here.", "I live here now.", "Again! Again!", "This spot. Yes. This one.", "I can see everything you're doing."];
const EATEN = ["Delicious. Tastes finished.", "Mmm. Crunchy.", "Done and eaten.", "That one was a bit dry."];
/** Things that were on your mind, eaten. */
const HEAVY = ["That one was heavy. I've got it.", "Gone. I ate all of it.", "You don't have to hold that one now.", "Thank you for giving me that."];
const STUFFED = ["I'm so round. Look at me.", "I regret nothing.", "You get so much done. I'm enormous."];
const MOMENTS: Record<Moment, readonly string[]> = {
  blast: ["Sorry. It got everywhere.", "Oh. That was a big one.", "Is everything still standing?"],
  dizzy: ["There are two of you now.", "Whoa. The room is going round.", "Stop. No, keep going. No, stop."],
  popped: ["Again! Again!", "I saw the whole room from up there.", "I'm much smaller than I remember."],
  balanced: ["Nobody move.", "Don't look at me. Okay, look at me.", "I trained my whole life for this."],
  near: ["Hello in there!", "I can see you working.", "Oh, you have a nice face.", "Is this thing on?"],
};

const ASKS = ["How are you feeling?", "How are you, really?", "Hey. How's it going in there?", "Can we stop for a moment?"];

/** A tap says hello and, about half the time, answers the obvious question. */
export function tapLine(daySignal: DaySignal, clock: Clock): string {
  if (clock.phase === "paused") return "We're paused. Take your time.";
  const minutes = minutesLeft(clock);
  if (minutes < 1) return "It's break time. Whenever you're ready.";
  if (Math.random() < 0.3) return pick(TRICKS);
  if (Math.random() < 0.4) return `${plural(minutes, "minute")} to go. Break at ${breakTime(clock)}.`;
  const e = energy(clock);
  if (Math.random() < 0.25) return pick(BY_LIGHT[daySignal]);
  return pick(e > 0.55 ? AWAKE : e > 0.22 ? FADING : SPENT);
}

export const boopLine = () => pick(BOOP);
export const bellyLine = () => pick(BELLY);
export const purrLine = () => pick(PURR);
export const wakeLine = () => pick(WAKE);
export const wanderedLine = () => pick(WANDERED);
export const doneLine = () => pick(DONE);
export const skippedLine = () => pick(SKIPPED);
export const snoozedLine = () => pick(SNOOZED);
export const notedLine = () => pick(NOTED);
export const putDownLine = () => pick(PUT_DOWN);
export const eatenLine = (stuffed: boolean) => pick(stuffed ? STUFFED : EATEN);
export const momentLine = (moment: Moment) => pick(MOMENTS[moment]);
export const askLine = () => pick(ASKS);
export const heavyLine = () => pick(HEAVY);
export const HELLO = `Hi! I'm ${NAME}. I keep you company while you work, and I come over to ask how you are.`;
