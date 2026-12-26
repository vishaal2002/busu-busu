//! The clock that runs while someone works. Pure logic, no windows,
//! so every rule about when Busu Busu may speak up can be tested on its own.

use serde::Serialize;

use crate::records::Settings;

/// A pause this long is a natural moment to ask.
const LULL_S: u64 = 4;
/// Never keep an ask waiting for longer than this.
const PATIENCE_S: u64 = 6 * 60;
/// Hands off this long counts as looking up from the work.
const LOOK_UP_S: u64 = 45;
/// An unanswered ask goes home after this long.
const ASK_FOR_S: u64 = 60;
/// Then Busu Busu leaves it alone for a while.
const ASK_AGAIN_S: u64 = 15 * 60;
/// Getting ready to come over starts this long before.
const GET_READY_S: u64 = 12;
/// Anything shorter than this is not worth remembering.
const SESSION_FROM_S: u64 = 5 * 60;
/// Walking off by yourself counts as a break, once you have really worked.
const NATURAL_BREAK_FROM_S: u64 = 10 * 60;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Phase {
    Focusing,
    /// Time is up; waiting for a pause before asking.
    Waiting,
    Asking,
    OnBreak,
    Paused,
    Away,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Event {
    /// The person left. `uncount` seconds of supposed focus were really absence.
    WentIdle {
        uncount: u64,
    },
    CameBack {
        finished: Option<Finished>,
    },
    Ask,
    /// Nobody answered; go home quietly.
    RetireAsk,
    /// Nobody answered, and they asked us to insist.
    Insist,
}

/// What the time amounted to, before it becomes a session.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Finished {
    pub focus_seconds: u64,
    pub look_ups: Vec<u64>,
    /// Seconds spent away, for a break nobody announced.
    pub away_seconds: u64,
}

#[derive(Debug)]
pub struct Clock {
    pub phase: Phase,
    pub elapsed: u64,
    pub target: u64,
    ask_at: u64,
    waited: u64,
    asked_for: u64,
    look_ups: Vec<u64>,
    looking_up: bool,
    /// Seconds counted since the last input. Given back if nobody was there.
    unsure: u64,
    away_for: u64,
}

impl Clock {
    pub fn new(target: u64) -> Self {
        Self {
            phase: Phase::Focusing,
            elapsed: 0,
            target,
            ask_at: target,
            waited: 0,
            asked_for: 0,
            look_ups: Vec::new(),
            looking_up: false,
            unsure: 0,
            away_for: 0,
        }
    }

    /// One second passes. `idle` is how long since the last key or movement.
    pub fn tick(&mut self, idle: u64, settings: &Settings) -> Option<Event> {
        if matches!(self.phase, Phase::OnBreak | Phase::Paused) {
            return None;
        }
        if idle > settings.idle_seconds {
            self.away_for = idle;
            if self.phase == Phase::Away {
                return None;
            }
            self.phase = Phase::Away;
            let uncount = std::mem::take(&mut self.unsure);
            self.elapsed -= uncount;
            // Leaving is not looking up.
            let elapsed = self.elapsed;
            self.look_ups.retain(|at| *at < elapsed);
            return Some(Event::WentIdle { uncount });
        }
        if self.phase == Phase::Away {
            let away_seconds = self.away_for;
            let finished = (self.elapsed >= NATURAL_BREAK_FROM_S).then(|| Finished {
                focus_seconds: self.elapsed,
                look_ups: std::mem::take(&mut self.look_ups),
                away_seconds,
            });
            self.restart(settings);
            return Some(Event::CameBack { finished });
        }

        self.elapsed += 1;
        self.unsure = (self.unsure + 1).min(idle);
        if idle >= LOOK_UP_S && !self.looking_up {
            self.looking_up = true;
            self.look_ups.push(self.elapsed.saturating_sub(idle));
        } else if idle < LOOK_UP_S {
            self.looking_up = false;
        }
        if self.elapsed < self.ask_at {
            self.phase = Phase::Focusing;
            return None;
        }
        // Nobody at the desk to ask. Wait for them.
        if idle >= LOOK_UP_S {
            return None;
        }
        if self.phase == Phase::Asking {
            return self.keep_asking(settings.insist);
        }
        self.phase = Phase::Waiting;
        self.waited += 1;
        if settings.wait_for_lull && idle < LULL_S && self.waited < PATIENCE_S {
            return None;
        }
        self.phase = Phase::Asking;
        self.waited = 0;
        self.asked_for = 0;
        Some(Event::Ask)
    }

    fn keep_asking(&mut self, insist: bool) -> Option<Event> {
        self.asked_for += 1;
        if self.asked_for < ASK_FOR_S {
            return None;
        }
        self.leave_alone();
        Some(if insist {
            Event::Insist
        } else {
            Event::RetireAsk
        })
    }

    /// Time stays up, but nobody mentions it for a while. If it was not up yet,
    /// the break stays where it was.
    fn leave_alone(&mut self) {
        self.phase = Phase::Focusing;
        self.ask_at = self.target.max(self.elapsed + ASK_AGAIN_S);
    }

    /// Asks without waiting for time to be up. False if it is asking already, or
    /// there is a break on.
    pub fn ask_now(&mut self) -> bool {
        if matches!(self.phase, Phase::Asking | Phase::OnBreak) {
            return false;
        }
        self.phase = Phase::Asking;
        self.ask_at = self.elapsed;
        self.waited = 0;
        self.asked_for = 0;
        true
    }

    /// Any moment now, so Busu Busu had better get ready.
    pub fn about_to_ask(&self) -> bool {
        let soon = self.elapsed + GET_READY_S >= self.ask_at;
        matches!(self.phase, Phase::Focusing | Phase::Waiting) && soon
    }

    /// Turns down a break that was not due yet. The session just goes on.
    pub fn wave_off(&mut self) -> bool {
        let early = self.elapsed < self.target;
        if early {
            self.leave_alone();
        }
        early
    }

    pub fn set_remaining(&mut self, seconds: u64) {
        self.target = self.elapsed + seconds.clamp(60, 4 * 3600);
        self.ask_at = self.target;
        self.waited = 0;
        self.phase = Phase::Focusing;
    }

    /// A new usual length applies to the session already under way.
    pub fn retarget(&mut self, target: u64) {
        self.set_remaining_quietly(target.saturating_sub(self.elapsed).max(60));
    }

    fn set_remaining_quietly(&mut self, seconds: u64) {
        self.target = self.elapsed + seconds;
        self.ask_at = self.target;
        self.waited = 0;
        if matches!(self.phase, Phase::Waiting | Phase::Asking) {
            self.phase = Phase::Focusing;
        }
    }

    pub fn pause(&mut self, paused: bool) {
        match (paused, self.phase) {
            (_, Phase::OnBreak) => {}
            (true, _) => self.phase = Phase::Paused,
            (false, Phase::Paused) => self.phase = Phase::Focusing,
            (false, _) => {}
        }
    }

    pub fn begin_break(&mut self) {
        self.phase = Phase::OnBreak;
    }

    /// The break screen closed, with or without a break behind it.
    pub fn leave_break(&mut self) {
        if self.phase != Phase::OnBreak {
            return;
        }
        self.phase = Phase::Focusing;
        if self.elapsed >= self.ask_at {
            self.leave_alone();
        }
    }

    /// Ends this session and starts the next, which waits for the break to be over.
    pub fn finish(&mut self, settings: &Settings) -> Option<Finished> {
        let finished = (self.elapsed >= SESSION_FROM_S).then(|| Finished {
            focus_seconds: self.elapsed,
            look_ups: std::mem::take(&mut self.look_ups),
            away_seconds: 0,
        });
        let phase = self.phase;
        self.restart(settings);
        if phase == Phase::OnBreak {
            self.phase = Phase::OnBreak;
        }
        finished
    }

    fn restart(&mut self, settings: &Settings) {
        *self = Self::new(settings.focus_minutes * 60);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn settings() -> Settings {
        Settings {
            focus_minutes: 10,
            ..Settings::default()
        }
    }

    /// Runs `seconds` ticks at a fixed idle reading; returns what happened.
    fn run(clock: &mut Clock, seconds: u64, idle: u64, s: &Settings) -> Vec<Event> {
        (0..seconds).filter_map(|_| clock.tick(idle, s)).collect()
    }

    /// Hands off the keyboard, with idle time growing as it really does.
    fn step_away(clock: &mut Clock, seconds: u64, s: &Settings) -> Vec<Event> {
        (1..=seconds)
            .filter_map(|idle| clock.tick(idle, s))
            .collect()
    }

    #[test]
    fn asks_at_the_first_pause_after_time_is_up() {
        let s = settings();
        let mut clock = Clock::new(600);
        assert!(run(&mut clock, 700, 0, &s).is_empty());
        assert_eq!(clock.phase, Phase::Waiting);
        assert_eq!(clock.tick(LULL_S, &s), Some(Event::Ask));
        assert_eq!(clock.phase, Phase::Asking);
    }

    #[test]
    fn gets_ready_shortly_before_asking_and_not_otherwise() {
        let s = settings();
        let mut clock = Clock::new(600);
        run(&mut clock, 600 - GET_READY_S - 1, 0, &s);
        assert!(!clock.about_to_ask());
        run(&mut clock, 1, 0, &s);
        assert!(clock.about_to_ask());
        clock.pause(true);
        assert!(!clock.about_to_ask());
        clock.pause(false);
        clock.set_remaining(300);
        assert!(!clock.about_to_ask());
    }

    #[test]
    fn patience_runs_out_when_nobody_pauses() {
        let s = settings();
        let mut clock = Clock::new(600);
        let events = run(&mut clock, 600 + PATIENCE_S, 0, &s);
        assert_eq!(events, vec![Event::Ask]);
    }

    #[test]
    fn asks_on_time_when_not_waiting_for_a_lull() {
        let s = Settings {
            wait_for_lull: false,
            ..settings()
        };
        let mut clock = Clock::new(600);
        assert!(run(&mut clock, 599, 0, &s).is_empty());
        assert_eq!(clock.tick(0, &s), Some(Event::Ask));
    }

    #[test]
    fn an_unanswered_ask_goes_home_and_stays_quiet() {
        let s = Settings {
            wait_for_lull: false,
            ..settings()
        };
        let mut clock = Clock::new(600);
        run(&mut clock, 600, 0, &s);
        assert_eq!(run(&mut clock, ASK_FOR_S, 0, &s), vec![Event::RetireAsk]);
        assert!(run(&mut clock, ASK_AGAIN_S - 1, 0, &s).is_empty());
        assert_eq!(clock.tick(0, &s), Some(Event::Ask));
    }

    #[test]
    fn insists_only_when_told_to() {
        let s = Settings {
            wait_for_lull: false,
            insist: true,
            ..settings()
        };
        let mut clock = Clock::new(600);
        run(&mut clock, 600, 0, &s);
        assert_eq!(run(&mut clock, ASK_FOR_S, 0, &s), vec![Event::Insist]);
    }

    #[test]
    fn does_not_ask_an_empty_chair() {
        let s = Settings {
            wait_for_lull: false,
            ..settings()
        };
        let mut clock = Clock::new(600);
        assert!(run(&mut clock, 700, LOOK_UP_S + 5, &s).is_empty());
        assert_eq!(clock.tick(0, &s), Some(Event::Ask));
    }

    #[test]
    fn looking_up_is_remembered_once_per_pause() {
        let s = settings();
        let mut clock = Clock::new(3600);
        run(&mut clock, 300, 0, &s);
        step_away(&mut clock, 90, &s);
        run(&mut clock, 100, 0, &s);
        step_away(&mut clock, 50, &s);
        assert_eq!(clock.look_ups, vec![300, 490]);
    }

    #[test]
    fn leaving_gives_back_the_time_nobody_was_there() {
        let s = settings();
        let mut clock = Clock::new(3600);
        run(&mut clock, 1200, 0, &s);
        let events = step_away(&mut clock, s.idle_seconds + 1, &s);
        assert_eq!(events, vec![Event::WentIdle { uncount: 300 }]);
        assert_eq!(clock.elapsed, 1200);
        assert!(clock.look_ups.is_empty());
    }

    #[test]
    fn wandering_off_after_real_work_counts_as_a_break() {
        let s = settings();
        let mut clock = Clock::new(3600);
        run(&mut clock, 1200, 0, &s);
        step_away(&mut clock, 900, &s);
        let Some(Event::CameBack { finished: Some(f) }) = clock.tick(0, &s) else {
            panic!("expected a finished session");
        };
        assert_eq!(f.away_seconds, 900);
        assert_eq!(f.focus_seconds, 1200);
        assert_eq!(clock.elapsed, 0);
    }

    #[test]
    fn closing_the_lid_does_not_erase_the_work_before_it() {
        let s = settings();
        let mut clock = Clock::new(3600);
        run(&mut clock, 2400, 0, &s);
        step_away(&mut clock, 10, &s);
        assert_eq!(
            clock.tick(8 * 3600, &s),
            Some(Event::WentIdle { uncount: 10 })
        );
        assert_eq!(clock.elapsed, 2400);
    }

    #[test]
    fn wandering_off_early_leaves_nothing() {
        let s = settings();
        let mut clock = Clock::new(3600);
        run(&mut clock, 200, 0, &s);
        step_away(&mut clock, 900, &s);
        assert_eq!(clock.tick(0, &s), Some(Event::CameBack { finished: None }));
    }

    #[test]
    fn a_paused_clock_does_not_move() {
        let s = settings();
        let mut clock = Clock::new(600);
        run(&mut clock, 100, 0, &s);
        clock.pause(true);
        assert!(run(&mut clock, 5000, 0, &s).is_empty());
        assert_eq!(clock.elapsed, 100);
        clock.pause(false);
        run(&mut clock, 1, 0, &s);
        assert_eq!(clock.elapsed, 101);
    }

    #[test]
    fn a_break_ends_the_session_and_the_next_waits_for_the_screen_to_close() {
        let s = settings();
        let mut clock = Clock::new(600);
        run(&mut clock, 600, 0, &s);
        clock.begin_break();
        assert_eq!(clock.finish(&s).map(|f| f.focus_seconds), Some(600));
        run(&mut clock, 60, 0, &s);
        assert_eq!((clock.phase, clock.elapsed), (Phase::OnBreak, 0));
        clock.leave_break();
        run(&mut clock, 1, 0, &s);
        assert_eq!((clock.phase, clock.elapsed), (Phase::Focusing, 1));
    }

    #[test]
    fn backing_out_of_a_break_is_not_asked_about_straight_away() {
        let s = Settings {
            wait_for_lull: false,
            ..settings()
        };
        let mut clock = Clock::new(600);
        run(&mut clock, 600, 0, &s);
        clock.begin_break();
        clock.leave_break();
        assert_eq!(clock.elapsed, 600);
        assert!(run(&mut clock, ASK_AGAIN_S - 1, 0, &s).is_empty());
    }

    #[test]
    fn asked_for_early_it_asks_at_once_and_leaves_the_break_where_it_was() {
        let s = settings();
        let mut clock = Clock::new(3600);
        run(&mut clock, 100, 0, &s);
        assert!(clock.ask_now());
        assert!(!clock.ask_now());
        assert!(run(&mut clock, 30, 0, &s).is_empty());
        assert_eq!(clock.phase, Phase::Asking);
        assert_eq!(run(&mut clock, 30, 0, &s), vec![Event::RetireAsk]);
        assert!(run(&mut clock, 3600 - 161, 0, &s).is_empty());
        assert_eq!(clock.phase, Phase::Focusing);
        run(&mut clock, 1, 0, &s);
        assert_eq!(clock.phase, Phase::Waiting);
    }

    #[test]
    fn only_a_break_that_is_not_due_can_be_waved_off() {
        let s = settings();
        let mut clock = Clock::new(600);
        run(&mut clock, 100, 0, &s);
        clock.ask_now();
        assert!(clock.wave_off());
        assert_eq!((clock.phase, clock.elapsed), (Phase::Focusing, 100));
        run(&mut clock, 500, 0, &s);
        clock.ask_now();
        assert!(!clock.wave_off());
    }

    #[test]
    fn a_break_in_progress_is_not_interrupted_by_an_ask() {
        let mut clock = Clock::new(600);
        clock.begin_break();
        assert!(!clock.ask_now());
        assert_eq!(clock.phase, Phase::OnBreak);
    }

    #[test]
    fn a_very_short_session_is_not_kept() {
        let s = settings();
        let mut clock = Clock::new(600);
        run(&mut clock, SESSION_FROM_S - 1, 0, &s);
        assert_eq!(clock.finish(&s), None);
    }

    #[test]
    fn changing_the_time_left_moves_the_end() {
        let s = Settings {
            wait_for_lull: false,
            ..settings()
        };
        let mut clock = Clock::new(600);
        run(&mut clock, 300, 0, &s);
        clock.set_remaining(1200);
        assert_eq!(clock.target, 1500);
        assert!(run(&mut clock, 1199, 0, &s).is_empty());
        assert_eq!(clock.tick(0, &s), Some(Event::Ask));
    }

    #[test]
    fn changing_the_usual_length_keeps_a_paused_clock_paused() {
        let mut clock = Clock::new(600);
        clock.pause(true);
        clock.retarget(1500);
        assert_eq!((clock.phase, clock.target), (Phase::Paused, 1500));
    }
}
