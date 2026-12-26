import { useEffect } from "react";
import { MotionConfig } from "motion/react";
import { invoke, listen, windowLabel } from "./lib/core";
import { useBusu, type Clock, type Journal, type Perch, type Settings, type Stats } from "./state/store";
import Break from "./windows/Break";
import Companion from "./windows/Companion";
import Home from "./windows/Home";
import Visit from "./windows/Visit";

/** Every window keeps the same copy of what the native core knows. */
function useCore() {
  useEffect(() => {
    const { setSettings, setStats, setJournal, setClock, setPerch, tickDay } = useBusu.getState();
    const offs = [
      listen<Clock>("busu://clock", setClock),
      listen<Journal>("busu://journal", setJournal),
      listen<Settings>("busu://settings-changed", setSettings),
      listen<Stats>("busu://stats-changed", setStats),
      listen<Perch>("busu://perch", setPerch),
    ];
    // Ask once as well: events sent before this window loaded are gone.
    Promise.all([
      invoke("get_settings").then(setSettings),
      invoke("get_stats").then(setStats),
      invoke("get_perch").then(setPerch),
      invoke("get_journal").then(setJournal),
      invoke("get_clock").then(setClock),
    ])
      .then(tickDay)
      .catch((error) => console.error("Could not reach the core:", error));
    const minute = setInterval(tickDay, 60_000);
    return () => {
      clearInterval(minute);
      offs.forEach((off) => off());
    };
  }, []);
}

const SURFACES = { main: Home, companion: Companion, visit: Visit, break: Break };

/**
 * One React bundle, four windows. Tauri gives each window a label;
 * we render the right surface for it.
 */
export default function App() {
  const daySignal = useBusu((s) => s.daySignal);
  useCore();
  useEffect(() => {
    document.documentElement.dataset.daySignal = daySignal;
  }, [daySignal]);

  const Surface = SURFACES[windowLabel()] ?? Home;
  return <MotionConfig reducedMotion="user"><Surface /></MotionConfig>;
}
