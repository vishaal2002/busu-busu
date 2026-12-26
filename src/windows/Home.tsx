import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { send } from "../lib/core";
import { whatHelps } from "../lib/feelings";
import { NAME } from "../lib/name";
import { note, primeAudio, startSoundscape, wavesVolume } from "../lib/sound";
import type { Soundscape } from "../lib/soundscape";
import { breakTime, clockTime, energy, lastSevenDays, minutesLeft, plural, shortDuration, spokenDuration, suggestLength, tinyDuration, type WeekDay } from "../lib/time";
import { bellyLine, boopLine, eatenLine, HELLO, momentLine, notedLine, purrLine, tapLine } from "../lib/voice";
import { gentle, words } from "../motion/springs";
import type { Mood } from "../busu3d/brain";
import type { Shot, Stage } from "../busu3d/stage";
import { useBusu, type Phase, type Session } from "../state/store";
import Bubble from "../ui/Bubble";
import { NoteField, NoteList } from "../ui/Notes";
import NoteShelf from "../ui/NoteShelf";
import SettingsView from "../ui/SettingsView";
import { pomPoms, useStage } from "../ui/useStage";

/**
 * Busu Busu's studio. The big woolly number is the time you have left, and Busu Busu
 * gets sleepier as it runs out. Every other view is the same room, with the
 * camera and Busu Busu somewhere else in it.
 */

type View = "home" | "week" | "notes" | "settings";

const SHOTS: Record<View, Shot> = { home: "home", week: "week", notes: "notes", settings: "aside" };
const MOODS: Record<Phase, Mood> = { focusing: "focus", waiting: "asking", asking: "asking", onBreak: "paused", paused: "paused", away: "asleep" };

const WIDTHS: Record<View, string> = { home: "50vw", week: "62vw", notes: "min(620px, 50vw)", settings: "min(620px, 50vw)" };

const LONGEST = 90;
const SPEECH_MS = 4200;
const CHEW_MS = 1500;
/** From the start of a sneeze to the part where things come out. */
const SNEEZE_MS = 700;
const TODAY = 6;

interface Said {
  line: string;
  /** Something you can still do about it. */
  offer?: { label: string; take: () => void };
}

/** Something Busu Busu says for a moment, over its own head. */
function useSpeech(stage: Stage | null) {
  const [said, setSaid] = useState<Said | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const hush = useCallback(() => {
    clearTimeout(timer.current);
    setSaid(null);
  }, []);
  const say = useCallback((line: string, ms = SPEECH_MS, offer?: Said["offer"]) => {
    if (!stage) return;
    clearTimeout(timer.current);
    setSaid({ line, offer });
    timer.current = setTimeout(() => setSaid(null), ms);
  }, [stage]);
  useEffect(() => () => clearTimeout(timer.current), []);
  return { said, say, hush };
}

/** Soft waves while you work, for those who asked for them. */
function useWaves(on: boolean) {
  const [volume, setVolume] = useState(wavesVolume);
  const waves = useRef<Soundscape | null>(null);
  const [touched, setTouched] = useState(false);
  useEffect(() => {
    const first = () => {
      primeAudio();
      setTouched(true);
    };
    window.addEventListener("pointerdown", first, { once: true });
    return () => window.removeEventListener("pointerdown", first);
  }, []);
  const audible = on && touched && volume > 0;
  useEffect(() => {
    if (!audible) return;
    const playing = startSoundscape("waves", wavesVolume());
    waves.current = playing;
    return () => {
      playing.stop();
      waves.current = null;
    };
  }, [audible]);
  useEffect(() => waves.current?.setVolume(volume), [volume]);
  return setVolume;
}

/* ─── What you are doing ───────────────────────────────────────────── */

function TaskField() {
  const task = useBusu((s) => s.clock.task) ?? "";
  const id = useId();
  const [draft, setDraft] = useState<string | null>(null);
  const save = () => {
    if (draft !== null && draft.trim() !== task) send("set_task", { text: draft });
    setDraft(null);
  };
  return (
    <div>
      <label htmlFor={id}>{task && draft === null ? "Working on" : "What are you working on?"}</label>
      <input
        id={id} className={`line-input title${task ? "" : " ruled"}`} style={{ lineHeight: 1.15 }} autoComplete="off" maxLength={120}
        value={draft ?? task}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
          if (e.key !== "Escape") return;
          e.stopPropagation();
          setDraft(null);
          e.currentTarget.blur();
        }}
      />
    </div>
  );
}

function status(phase: Phase, minutes: number, at: string): string {
  if (phase === "paused") return `Paused with ${plural(minutes, "minute")} left.`;
  if (phase === "away") return `You were away, so ${NAME} took a nap.`;
  if (minutes === 0) return "Time for a break.";
  return `${plural(minutes, "minute")} left. Break at ${at}.`;
}

/* ─── The week ─────────────────────────────────────────────────────── */

const tell = (s: Session) => `${s.task ?? "Focus"}, ${spokenDuration(s.focusSeconds)}, ${clockTime(new Date(s.startedAt))}`;

function DayLabels({ stage, days, chosen, onChoose }: Readonly<{
  stage: Stage; days: WeekDay[]; chosen: number | null; onChoose: (day: number | null) => void;
}>) {
  // The camera takes a moment to pull back; the labels wait for it.
  const [at, setAt] = useState<{ x: number; y: number }[] | null>(null);
  useEffect(() => {
    const place = () => setAt(days.map((_, i) => stage.columnAt(i)));
    const timer = setTimeout(place, 900);
    const later = () => requestAnimationFrame(place);
    window.addEventListener("resize", later);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("resize", later);
    };
  }, [stage, days]);
  if (!at) return null;
  return days.map((day, i) => (
    <motion.div
      key={day.key} className="words" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ ...gentle, delay: i * 0.04 }}
      style={{ left: at[i].x, top: at[i].y + 8, x: "-50%", textAlign: "center" }}
    >
      <button
        type="button" className="word" disabled={day.sessions.length === 0} aria-pressed={chosen === i} style={{ textAlign: "center", lineHeight: 1.2 }}
        onClick={() => onChoose(chosen === i ? null : i)}
      >
        {day.name}
        <span className="nums" style={{ display: "block", fontWeight: 500 }}>{tinyDuration(day.focusSeconds)}</span>
      </button>
    </motion.div>
  ));
}

function WeekWords({ days }: Readonly<{ days: WeekDay[] }>) {
  const sessions = useBusu((s) => s.journal.sessions);
  const settings = useBusu((s) => s.settings);
  const total = days.reduce((sum, d) => sum + d.focusSeconds, 0);
  const count = days.reduce((sum, d) => sum + d.sessions.length, 0);
  const tip = useMemo(() => suggestLength(sessions, settings), [sessions, settings]);
  const helps = useMemo(() => whatHelps(sessions), [sessions]);
  if (count === 0) {
    return (
      <>
        <h1 className="title">No pom-poms yet</h1>
        <p style={{ marginTop: "var(--s3)", maxWidth: "36ch" }}>Finish your first focus session and one lands here. The longer you focus, the bigger it is.</p>
      </>
    );
  }
  return (
    <>
      <h1 className="title nums">{shortDuration(total)} this week</h1>
      <p style={{ marginTop: "var(--s2)" }}>{plural(count, "session")}, one pom-pom each. Bigger ones took longer.</p>
      {helps && <p style={{ marginTop: "var(--s2)" }}>{helps.name} left you feeling better {helps.better} times out of {helps.of}.</p>}
      {tip && (
        <p style={{ marginTop: "var(--s2)" }}>
          You usually look up after about {tip.minutes} minutes.{" "}
          <button
            type="button" className="word" style={{ padding: 0 }}
            onClick={() => {
              send("update_settings", { settings: { ...settings, focusMinutes: tip.minutes } });
              note(4);
            }}
          >
            Focus for {tip.minutes} instead
          </button>
        </p>
      )}
    </>
  );
}

/* ─── Turning the number, for those without a mouse ────────────────── */

function DialForKeys({ stage, minutes, onTurn }: Readonly<{ stage: Stage | null; minutes: number; onTurn: (minutes: number) => void }>) {
  const [box, setBox] = useState<ReturnType<Stage["numeralBox"]> | null>(null);
  return (
    <>
      <input
        type="range" className="sr-only" aria-label="Minutes until your break" min={1} max={LONGEST} value={Math.max(minutes, 1)}
        onChange={(e) => onTurn(Number(e.target.value))}
        onFocus={(e) => stage && e.currentTarget.matches(":focus-visible") && setBox(stage.numeralBox())}
        onBlur={() => setBox(null)}
      />
      {box && (
        <div aria-hidden className="words" style={{ left: box.x, top: box.y, width: box.width, height: box.height, border: "3px solid var(--ink)", borderRadius: "var(--radius-bubble)" }} />
      )}
    </>
  );
}

/* ─── The window ───────────────────────────────────────────────────── */

export default function Home() {
  const clock = useBusu((s) => s.clock);
  const journal = useBusu((s) => s.journal);
  const stats = useBusu((s) => s.stats);
  const daySignal = useBusu((s) => s.daySignal);
  const [view, setView] = useState<View>("home");
  const [day, setDay] = useState<number | null>(null);
  const [wound, setWound] = useState<number | null>(null);
  const [hover, setHover] = useState<Session | null>(null);
  const [reading, setReading] = useState<string | null>(null);
  const [near, setNear] = useState(false);
  const [heading, setHeading] = useState<HTMLElement | null>(null);
  const [footer, setFooter] = useState<HTMLElement | null>(null);
  const windFrom = useRef<number | null>(null);

  const left = minutesLeft(clock);
  const minutes = wound ?? left;
  const { sessions } = journal;
  const days = useMemo(() => lastSevenDays(sessions), [sessions]);

  const turnTo = (to: number) => {
    send("set_remaining", { seconds: to * 60 });
    setWound(null);
  };

  const [canvas, stage] = useStage({ room: true, numeral: true, notes: true }, {
    onTap: (spot) => {
      if (spot === "nose") say(boopLine(), 2200);
      else if (spot === "belly") say(bellyLine(), 2400);
      else if (spot === "head" || spot === "foot" || spot === "ear") say(tapLine(daySignal, clock));
    },
    onPet: (petting) => petting && say(purrLine(), 2600),
    onWind: (by, done) => {
      windFrom.current ??= left;
      const to = Math.min(Math.max(windFrom.current + by, 1), LONGEST);
      if (to !== wound) note(to % 5);
      setWound(to);
      if (!done) return;
      windFrom.current = null;
      turnTo(to);
    },
    onHover: (id) => {
      setHover(sessions.find((s) => s.id === id) ?? null);
    },
    onMoment: (moment) => say(momentLine(moment), 3000),
    onNear: setNear,
    onNoteOpen: (id) => {
      setReading(id);
      if (id) hush();
    },
    onNoteEaten: (id) => {
      const text = journal.notes.find((n) => n.id === id)?.text;
      setReading(null);
      send("remove_note", { id });
      if (!text) return;
      // Busu Busu always chews first.
      setTimeout(() => say(eatenLine((stage?.brain.meal ?? 0) > 0.8), 6000, {
        label: "Bring it back",
        take: () => {
          hush();
          stage?.spitOut();
          setTimeout(() => send("add_note", { text }), SNEEZE_MS);
        },
      }), CHEW_MS);
    },
  });
  const { said, say, hush } = useSpeech(stage);
  const setVolume = useWaves(clock.phase === "focusing" || clock.phase === "waiting");

  /* ─── The studio follows the clock ─── */
  const vigour = energy(clock);
  const mood = MOODS[clock.phase];
  useEffect(() => stage?.setMood(mood, vigour), [stage, mood, vigour]);
  useEffect(() => {
    if (stage) stage.upstaged = clock.phase === "asking";
  }, [stage, clock.phase]);
  useEffect(() => stage?.setMinutes(Math.min(minutes, 99)), [stage, minutes]);
  useEffect(() => stage?.setResting(clock.phase === "paused" || clock.phase === "away"), [stage, clock.phase]);
  useEffect(() => stage?.setSessions(pomPoms(sessions), TODAY), [stage, sessions, days]);
  useEffect(() => stage?.setShot(SHOTS[view]), [stage, view]);

  // Busu Busu says hello, and the very first time, what it is for.
  const isNew = stats !== null && stats.achievements.length === 0 && sessions.length === 0;
  const greeted = useRef(false);
  useEffect(() => {
    if (!stage || stats === null || greeted.current) return;
    greeted.current = true;
    stage.play("wave");
    if (isNew) say(HELLO, 9000);
  }, [stage, stats, isNew, say]);

  const go = (to: View) => {
    setView((from) => (from === to ? "home" : to));
    setDay(null);
    setHover(null);
    setReading(null);
    hush();
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      if (reading) {
        stage?.openNote(null);
        return;
      }
      setView("home");
      setDay(null);
      hush();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [hush, reading, stage]);

  const paused = clock.phase === "paused";
  const readOut = day !== null ? days[day] : null;
  const nav: [View, string][] = [
    ["notes", journal.notes.length > 0 ? `Notes (${journal.notes.length})` : "Notes"],
    ["week", "This week"],
    ["settings", "Settings"],
  ];

  return (
    <main className="studio">
      <canvas ref={canvas} role="img" aria-label={`${NAME}, ${paused ? "resting" : "keeping you company"}. ${status(clock.phase, minutes, breakTime(clock))}`} />

      <AnimatePresence mode="wait">
        <motion.section
          key={view} {...words} className="words"
          style={{ left: "var(--edge)", top: "calc(var(--edge) * 0.85)", width: WIDTHS[view] }}
        >
          {view === "home" && (
            <>
              <TaskField />
              <p className="lead nums" style={{ marginTop: "var(--s2)" }}>{status(clock.phase, minutes, breakTime({ ...clock, target: clock.elapsed + minutes * 60 }))}</p>
            </>
          )}
          {view === "week" && <WeekWords days={days} />}
          {view === "settings" && <SettingsView onVolume={setVolume} />}
          {view === "notes" && (
            <>
              <motion.div ref={setHeading} initial={false} animate={{ opacity: reading ? 0 : 1 }} style={{ visibility: reading ? "hidden" : "visible" }}>
                <h1 className="title">Notes</h1>
                <div style={{ marginTop: "var(--s3)" }}>
                  <NoteField label="What do you want off your mind?" autoFocus onType={() => stage?.hark()} onAdded={() => { stage?.play("clap"); say(notedLine(), 2600); }} />
                </div>
              </motion.div>
              {!stage && journal.notes.length > 0 && <NoteList height="calc(100vh - 340px)" />}
              {journal.notes.length === 0 && <p style={{ marginTop: "var(--s5)", maxWidth: "34ch" }}>Your notes hang here until your break. When you're done with one, {NAME} eats it.</p>}
            </>
          )}
        </motion.section>
      </AnimatePresence>

      {view === "week" && stage && <DayLabels stage={stage} days={days} chosen={day} onChoose={(d) => { hush(); setDay(d); }} />}
      {view === "notes" && stage && <NoteShelf stage={stage} open={reading} below={heading} above={footer} />}
      {view === "home" && <DialForKeys stage={stage} minutes={minutes} onTurn={turnTo} />}

      <div ref={setFooter} className="words" style={{ left: "var(--edge)", right: "var(--edge)", bottom: "calc(var(--edge) * 0.7)", display: "flex", alignItems: "center", justifyContent: "space-between", gap: "var(--s5)" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "var(--s5)" }}>
          {view === "home" ? (
            <>
              <button type="button" className="pill" onClick={() => send("begin_break", { feeling: null })}>Take a break</button>
              <button type="button" className="word" onClick={() => { stage?.play(paused ? "stretch" : "yawn"); send("pause", { paused: !paused }); }}>{paused ? "Resume" : "Pause"}</button>
              {!paused && <button type="button" className="word" onClick={() => { stage?.play("puff"); turnTo(Math.min(left + 5, LONGEST)); }}>Add 5 minutes</button>}
            </>
          ) : (
            <button type="button" className="pill" onClick={() => go("home")}>Back to focus</button>
          )}
        </div>
        <nav aria-label="Views" className={near ? "nav solid" : "nav"}>
          {nav.map(([to, label]) => (
            <button key={to} type="button" className="word nums" aria-current={view === to ? "page" : undefined} onClick={() => go(to)}>{label}</button>
          ))}
        </nav>
      </div>

      <AnimatePresence>
        {said && !readOut && stage && (
          <Bubble key={said.line} on={{ stage, where: () => stage.topOfBusu() }} live={!said.offer}>
            <p role={said.offer ? "status" : undefined}>{said.line}</p>
            {said.offer && <button type="button" className="word offer" onClick={said.offer.take}>{said.offer.label}</button>}
          </Bubble>
        )}
        {readOut && stage && (
          <Bubble key={readOut.key} on={{ stage, where: () => stage.topOfBusu() }} width={290} live={false}>
            <h2 style={{ fontWeight: 800 }}>{readOut.name === "Today" ? "Today" : new Date(readOut.sessions[0].startedAt).toLocaleDateString(undefined, { weekday: "long" })}</h2>
            <ul className="scroll" tabIndex={readOut.sessions.length > 4 ? 0 : undefined} style={{ maxHeight: "22vh", marginTop: 2 }}>
              {readOut.sessions.map((s) => (
                <li key={s.id} className="nums breaks" style={{ padding: "3px 0", fontWeight: 500 }}>{s.task ?? "Focus"}, {shortDuration(s.focusSeconds)}</li>
              ))}
            </ul>
          </Bubble>
        )}
        {hover && !readOut && stage && (
          <Bubble key={hover.id} on={{ stage, where: () => stage.topOf(hover.id) }} live={false}><p className="nums breaks">{tell(hover)}</p></Bubble>
        )}
      </AnimatePresence>

      <ul className="sr-only" aria-label="Sessions finished today">
        {days[TODAY].sessions.map((s) => <li key={s.id}>{tell(s)}</li>)}
      </ul>
    </main>
  );
}
