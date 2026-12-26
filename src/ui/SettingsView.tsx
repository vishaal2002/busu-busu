import { useEffect, useRef, useState, type ReactNode } from "react";
import { send } from "../lib/core";
import { NAME } from "../lib/name";
import { isMuted, note, saveWavesVolume, setMuted, wavesVolume } from "../lib/sound";
import { plural } from "../lib/time";
import { useBusu, type Settings } from "../state/store";

const FOCUS = [10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60, 70, 80, 90];
const BREAK = [30, 60, 120, 180, 300, 600];
const AWAY = [120, 180, 300, 600, 900];
const VOLUME = [0, 0.25, 0.5, 0.85];
const VOLUME_NAMES = ["Off", "Quiet", "Medium", "Loud"];

const SAVE_AFTER_MS = 350;

const minutes = (seconds: number) => (seconds < 60 ? plural(seconds, "second") : plural(seconds / 60, "minute"));

/** The step closest to a value, which may have been saved by an older version. */
const nearest = (steps: number[], value: number) =>
  steps.reduce((best, step, i) => (Math.abs(step - value) < Math.abs(steps[best] - value) ? i : best), 0);

interface StepperProps {
  label: string;
  steps: number[];
  value: number;
  say: (value: number) => string;
  onChange: (value: number) => void;
}

function Stepper({ label, steps, value, say, onChange }: Readonly<StepperProps>) {
  const at = nearest(steps, value);
  const go = (to: number) => {
    onChange(steps[to]);
    note(to % 5);
  };
  return (
    <div className="stepper" role="group" aria-label={label}>
      <button type="button" aria-label="Less" disabled={at === 0} onClick={() => go(at - 1)}>−</button>
      <output className="nums">{say(value)}</output>
      <button type="button" aria-label="More" disabled={at === steps.length - 1} onClick={() => go(at + 1)}>+</button>
    </div>
  );
}

function Row({ label, children }: Readonly<{ label: string; children: ReactNode }>) {
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "var(--s4)", minHeight: "min(44px, 6.5vh)" }}>
      <span aria-hidden>{label}</span>
      {children}
    </div>
  );
}

function Switch({ label, on, onChange }: Readonly<{ label: string; on: boolean; onChange: (on: boolean) => void }>) {
  return (
    <Row label={label}>
      <button type="button" role="switch" aria-checked={on} aria-label={label} className="switch" onClick={() => onChange(!on)} />
    </Row>
  );
}

interface SettingsViewProps {
  /** Heard at once, so the choice can be made by ear. */
  onVolume: (volume: number) => void;
}

export default function SettingsView({ onVolume }: Readonly<SettingsViewProps>) {
  const saved = useBusu((s) => s.settings);
  const [draft, setDraft] = useState<Settings>(saved);
  const hidden = useBusu((s) => s.perch.hidden);
  const [volume, setVolume] = useState(wavesVolume);
  const [muted, setMute] = useState(isMuted);
  const pending = useRef<Settings | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>();

  const save = () => {
    clearTimeout(timer.current);
    if (pending.current) send("update_settings", { settings: pending.current });
    pending.current = null;
  };
  const flush = useRef(save);
  flush.current = save;
  // Leaving quickly must not lose the last change.
  useEffect(() => () => flush.current(), []);

  const change = (next: Partial<Settings>) => {
    const settings = { ...draft, ...next };
    setDraft(settings);
    pending.current = settings;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => flush.current(), SAVE_AFTER_MS);
  };

  return (
    <>
      <h1 className="title">Settings</h1>
      <div style={{ marginTop: "var(--s4)" }}>
        <Row label="Focus for">
          <Stepper label="Focus for" steps={FOCUS} value={draft.focusMinutes} say={(v) => plural(v, "minute")} onChange={(focusMinutes) => change({ focusMinutes })} />
        </Row>
        <Row label="Then take a break of">
          <Stepper label="Break length" steps={BREAK} value={draft.breakSeconds} say={minutes} onChange={(breakSeconds) => change({ breakSeconds })} />
        </Row>
        <Row label="Count me as away after">
          <Stepper label="Count me as away after" steps={AWAY} value={draft.idleSeconds} say={minutes} onChange={(idleSeconds) => change({ idleSeconds })} />
        </Row>
        <Switch label="Wait until I stop typing to ask" on={draft.waitForLull} onChange={(waitForLull) => change({ waitForLull })} />
        <Switch label="Start the break if I don't answer" on={draft.insist} onChange={(insist) => change({ insist })} />
        <Switch label={`Keep ${NAME} on my desktop`} on={!hidden} onChange={(on) => send("hide_companion", { hidden: !on })} />
        <Row label={`See how ${NAME} comes over`}>
          <button type="button" className="word offer" onClick={() => send("ask_now")}>Ask me now</button>
        </Row>
        <Switch
          label={`${NAME} makes sounds`} on={!muted}
          onChange={(on) => {
            setMuted(!on);
            setMute(!on);
            if (on) note(3);
          }}
        />
        <Row label="Waves while I work">
          <Stepper
            label="Waves while I work" steps={VOLUME} value={volume} say={(v) => VOLUME_NAMES[nearest(VOLUME, v)]}
            onChange={(v) => {
              setVolume(v);
              saveWavesVolume(v);
              onVolume(v);
            }}
          />
        </Row>
        <Row label={`${NAME} is not medical care`}>
          <button type="button" className="word offer" onClick={() => send("open_helplines")}>Find a helpline</button>
        </Row>
      </div>
    </>
  );
}
