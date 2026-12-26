import assert from "node:assert/strict";
import { test } from "node:test";
import { energy, firstName, lastSevenDays, minutesLeft, shortDuration, spokenDuration, suggestLength, tinyDuration } from "../src/lib/time";
import { FEELINGS, remedyFor, whatHelps } from "../src/lib/feelings";
import { computeDaySignal, DEFAULT_SETTINGS, type Clock, type Session } from "../src/state/store";

const session = (over: Partial<Session> = {}): Session => ({
  id: "a", startedAt: "2026-03-04T10:00:00", endedAt: "2026-03-04T10:52:00", focusSeconds: 50 * 60,
  task: null, breakKind: "breathe", breakSeconds: 120, lookUps: [], marks: [], ...over,
});
const clock = (over: Partial<Clock> = {}): Clock => ({ phase: "focusing", elapsed: 0, target: 3000, task: null, ...over });

test("the week is seven days ending today, across a month's edge", () => {
  const days = lastSevenDays([
    session(), session({ startedAt: "2026-02-26T09:00:00" }), session({ startedAt: "2026-02-20T09:00:00" }),
  ], new Date(2026, 2, 4, 23, 30));
  assert.equal(days.length, 7);
  assert.deepEqual([days[0].key, days[6].key, days[6].name], ["2026-02-26", "2026-03-04", "Today"]);
  assert.deepEqual(days.map((d) => d.sessions.length), [1, 0, 0, 0, 0, 0, 1]);
  assert.equal(days[6].focusSeconds, 3000);
});

test("a session belongs to the day it started", () => {
  const late = session({ startedAt: "2026-03-03T23:50:00", endedAt: "2026-03-04T00:40:00" });
  assert.equal(lastSevenDays([late], new Date(2026, 2, 4))[5].sessions.length, 1);
});

test("durations read as people say them", () => {
  assert.equal(spokenDuration(1), "1 second");
  assert.equal(spokenDuration(60), "1 minute");
  assert.equal(spokenDuration(3660), "1 hour 1 minute");
  assert.equal(shortDuration(3600), "1 h");
  assert.equal(shortDuration(5820), "1 h 37 min");
  assert.equal(tinyDuration(0), "0m");
  assert.equal(tinyDuration(5820), "1h 37m");
});

test("zero minutes left only when it is really time", () => {
  assert.equal(minutesLeft(clock({ elapsed: 2999 })), 1);
  assert.equal(minutesLeft(clock({ elapsed: 3000 })), 0);
  assert.equal(minutesLeft(clock({ elapsed: 4000 })), 0);
});

test("Busu Busu runs from wide awake to worn out, and never past either", () => {
  assert.equal(energy(clock()), 1);
  assert.equal(energy(clock({ elapsed: 1500 })), 0.5);
  assert.equal(energy(clock({ elapsed: 9000 })), 0);
  assert.equal(energy(clock({ target: 0 })), 1);
});

test("the room is repainted four times a day", () => {
  const at = (h: number) => computeDaySignal(new Date(2026, 0, 1, h));
  assert.deepEqual([3, 7, 12, 18, 22].map(at), ["night", "dawn", "day", "dusk", "night"]);
});

test("no advice without enough sessions, or when it would change little", () => {
  const five = Array.from({ length: 5 }, () => session({ focusSeconds: 25 * 60 }));
  assert.equal(suggestLength(five, DEFAULT_SETTINGS), null);
  const eight = Array.from({ length: 8 }, () => session({ focusSeconds: 48 * 60 }));
  assert.equal(suggestLength(eight, DEFAULT_SETTINGS), null);
});

test("advice follows how long someone really goes", () => {
  const sessions = Array.from({ length: 8 }, () => session({ lookUps: [120, 26 * 60] }));
  assert.deepEqual(suggestLength(sessions, DEFAULT_SETTINGS), { minutes: 25, sessions: 8 });
});

test("firsts the app does not know stay silent", () => {
  assert.equal(firstName("fifty"), "Fifty breaks");
  assert.equal(firstName("something-else"), null);
});

test("every feeling leads to a different break", () => {
  assert.equal(new Set(FEELINGS.map((f) => remedyFor(f.feeling))).size, 4);
});

test("what helps is only said once it is known, and only if it did", () => {
  const after = (kind: Session["breakKind"], ...answers: Session["after"][]) => answers.map((a) => session({ breakKind: kind, after: a }));
  assert.equal(whatHelps(after("breathe", "better", "better", "better")), null);
  assert.equal(whatHelps(after("breathe", "better", "same", "worse", "same")), null);
  assert.equal(whatHelps([...after("breathe", "better", "better", "better"), session()]), null);
  const both = [...after("breathe", "better", "better", "better", "same"), ...after("letGo", "better", "better", "better", "better")];
  assert.deepEqual(whatHelps(both), { name: "Letting something go", better: 4, of: 4 });
});
