import { useMemo } from "react";
import { send } from "../lib/core";
import { FEELINGS } from "../lib/feelings";
import { dateKey, spokenDuration } from "../lib/time";
import { askLine } from "../lib/voice";
import { useBusu } from "../state/store";

/** From here on, how long the whole day has been is worth saying. */
const LONG_DAY_S = 4 * 3600;
/** You asked it over yourself. There is nothing to add up yet. */
const JUST_BEGUN_S = 300;

/** How are you? Every answer is a break that fits it, and none is needed. */
export default function AskCard({ brief = false }: Readonly<{ /** There is only room to ask, not to talk. */ brief?: boolean }>) {
  const ask = useMemo(askLine, []);
  const task = useBusu((s) => s.clock.task);
  const elapsed = useBusu((s) => s.clock.elapsed);
  const today = useBusu((s) => s.stats?.days[dateKey()]?.focusSeconds ?? 0);
  return (
    <div role="alertdialog" aria-labelledby="ask-title" aria-describedby="ask-body" style={{ padding: "6px 6px 4px" }}>
      <h1 id="ask-title" className="title" style={{ fontSize: 34 }}>{ask}</h1>
      <p id="ask-body" className="breaks" style={{ marginTop: 8, fontWeight: 500 }}>
        {elapsed < JUST_BEGUN_S ? "I came over to see how you are." : `You've been at it for ${spokenDuration(elapsed)}${task ? ` on ${task}` : ""}.`}
        {today > LONG_DAY_S && ` That makes ${spokenDuration(today)} today, which is a lot.`}
      </p>
      {!brief && (
        <ul className="feelings">
          {FEELINGS.map(({ feeling, name, remedy }) => (
            <li key={feeling}>
              <button type="button" onClick={() => send("begin_break", { feeling })}>
                <span className="word">{name}</span>
                <span>{remedy}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <div style={{ display: "flex", alignItems: "center", gap: "var(--s4)", marginTop: 16 }}>
        <button type="button" className="pill" onClick={() => send("begin_break", { feeling: null })}>Take a break</button>
        <button type="button" className="word" onClick={() => send("snooze", { minutes: 10 })}>10 more minutes</button>
        <button type="button" className="word" onClick={() => send("skip_break")}>Skip</button>
      </div>
    </div>
  );
}
