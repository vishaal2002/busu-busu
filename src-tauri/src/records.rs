//! What Busu Busu remembers: settings, daily stats, and finished sessions.

use std::{collections::BTreeMap, fs, io, path::Path};

use chrono::{Days, Local, Timelike};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Settings {
    /// Minutes of active focus before it is time for a break.
    pub focus_minutes: u64,
    /// Length of a break, in seconds.
    pub break_seconds: u64,
    /// Seconds without input before someone counts as gone.
    pub idle_seconds: u64,
    /// Wait for a pause in typing before asking.
    pub wait_for_lull: bool,
    /// Open the break by itself if the ask goes unanswered.
    pub insist: bool,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            focus_minutes: 50,
            break_seconds: 120,
            idle_seconds: 300,
            wait_for_lull: true,
            insist: false,
        }
    }
}

impl Settings {
    pub fn clamp(mut self) -> Self {
        self.focus_minutes = self.focus_minutes.clamp(1, 240);
        self.break_seconds = self.break_seconds.clamp(30, 3600);
        self.idle_seconds = self.idle_seconds.clamp(60, 3600);
        self
    }
}

/* ─── The journal ──────────────────────────────────────────────────── */

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum BreakKind {
    Breathe,
    LookAway,
    Move,
    /// Wrote a worry down and gave it away. What it said is not kept.
    LetGo,
}

/// What someone said when Busu Busu asked how they were.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Feeling {
    WoundUp,
    WornOut,
    Stiff,
    OnMyMind,
}

/// And after the break.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum After {
    Better,
    Same,
    Worse,
}

/// One finished stretch of focus.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Session {
    pub id: String,
    pub started_at: String,
    pub ended_at: String,
    pub focus_seconds: u64,
    pub task: Option<String>,
    pub break_kind: Option<BreakKind>,
    pub break_seconds: u64,
    pub look_ups: Vec<u64>,
    pub marks: Vec<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub feeling: Option<Feeling>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub after: Option<After>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Note {
    pub id: String,
    pub at: String,
    pub text: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct Journal {
    /// Oldest first.
    pub sessions: Vec<Session>,
    pub notes: Vec<Note>,
    pub task: Option<String>,
}

/// Several years of steady use; past that the oldest are let go.
const MAX_SESSIONS: usize = 5000;

impl Journal {
    pub fn add_session(&mut self, session: Session) {
        self.sessions.push(session);
        let extra = self.sessions.len().saturating_sub(MAX_SESSIONS);
        self.sessions.drain(..extra);
    }
}

/* ─── Stats ────────────────────────────────────────────────────────── */

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct DayStats {
    pub taken: u32,
    pub skipped: u32,
    pub focus_seconds: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BreakEvent {
    /// RFC3339 local timestamp.
    pub at: String,
    pub skipped: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Achievement {
    pub slug: String,
    pub unlocked_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct Stats {
    /// Keyed by local date "YYYY-MM-DD". Trimmed to the last ~45 days.
    pub days: BTreeMap<String, DayStats>,
    pub streak: u32,
    pub best_streak: u32,
    pub last_streak_day: Option<String>,
    pub achievements: Vec<Achievement>,
    /// Rolling break log (newest last), capped so the file stays small.
    pub recent: Vec<BreakEvent>,
}

fn today_key() -> String {
    Local::now().format("%Y-%m-%d").to_string()
}

fn yesterday_key() -> String {
    (Local::now().date_naive() - Days::new(1))
        .format("%Y-%m-%d")
        .to_string()
}

impl Stats {
    pub fn today(&mut self) -> &mut DayStats {
        self.days.entry(today_key()).or_default()
    }

    /// A streak is only alive if its last day is today or yesterday.
    pub fn normalize_streak(&mut self) {
        let alive = matches!(
            self.last_streak_day.as_deref(),
            Some(d) if d == today_key() || d == yesterday_key()
        );
        if !alive {
            self.streak = 0;
        }
    }

    fn trim(&mut self) {
        while self.days.len() > 45 {
            self.days.pop_first();
        }
        let extra = self.recent.len().saturating_sub(60);
        self.recent.drain(..extra);
    }

    fn unlock(&mut self, slug: &str, fresh: &mut Vec<String>) {
        if self.achievements.iter().any(|a| a.slug == slug) {
            return;
        }
        self.achievements.push(Achievement {
            slug: slug.into(),
            unlocked_at: Local::now().to_rfc3339(),
        });
        fresh.push(slug.into());
    }

    /// Logs a break or a skip. Returns any firsts it reached.
    pub fn record_break(&mut self, skipped: bool) -> Vec<String> {
        let now = Local::now();
        let today = today_key();
        let prev_was_skip = self.recent.last().is_some_and(|e| e.skipped);
        let entry = self.today();
        if skipped {
            entry.skipped += 1;
        } else {
            entry.taken += 1;
        }
        let (taken_today, skipped_today) = (entry.taken, entry.skipped);
        self.recent.push(BreakEvent {
            at: now.to_rfc3339(),
            skipped,
        });

        let mut fresh = Vec::new();
        if !skipped {
            if self.last_streak_day.as_deref() != Some(&today) {
                let continues = self.last_streak_day == Some(yesterday_key());
                self.streak = if continues { self.streak + 1 } else { 1 };
                self.last_streak_day = Some(today);
            }
            self.best_streak = self.best_streak.max(self.streak);

            let lifetime: u32 = self.days.values().map(|d| d.taken).sum();
            let firsts = [
                ("first-break", true),
                ("daily-3", taken_today >= 3),
                ("steady-day", taken_today >= 3 && skipped_today == 0),
                ("streak-3", self.streak >= 3),
                ("streak-7", self.streak >= 7),
                ("streak-14", self.streak >= 14),
                ("early-bird", now.hour() < 9),
                ("night-owl", now.hour() >= 21),
                ("comeback", prev_was_skip),
                ("fifty", lifetime >= 50),
            ];
            for (slug, reached) in firsts {
                if reached {
                    self.unlock(slug, &mut fresh);
                }
            }
        }
        self.normalize_streak();
        self.trim();
        fresh
    }
}

/* ─── Files ────────────────────────────────────────────────────────── */

/// Brings the files along from a folder with an older name, once. They are
/// copied, so the old folder is still there if anything goes wrong.
pub fn move_in(dir: &Path, former: &Path) {
    if dir.exists() || !former.is_dir() {
        return;
    }
    let boxes = dir.with_extension("moving");
    let moved = copy_records(former, &boxes).and_then(|()| fs::rename(&boxes, dir));
    if let Err(error) = moved {
        eprintln!("{} stays behind: {error}", former.display());
    }
}

fn copy_records(from: &Path, to: &Path) -> io::Result<()> {
    fs::create_dir_all(to)?;
    for entry in fs::read_dir(from)? {
        let path = entry?.path();
        if let (Some("json"), Some(name)) =
            (path.extension().and_then(|e| e.to_str()), path.file_name())
        {
            fs::copy(&path, to.join(name))?;
        }
    }
    Ok(())
}

/// A file that exists but cannot be read is set aside, never overwritten.
pub fn load_json<T: Default + for<'de> Deserialize<'de>>(path: &Path) -> T {
    let Ok(text) = fs::read_to_string(path) else {
        return T::default();
    };
    serde_json::from_str(&text).unwrap_or_else(|error| {
        eprintln!("{} is unreadable, starting fresh: {error}", path.display());
        let _ = fs::rename(path, path.with_extension("json.unreadable"));
        T::default()
    })
}

/// Writes beside the file and swaps it in, so a crash cannot leave half of one.
pub fn save_json<T: Serialize>(path: &Path, value: &T) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let json = serde_json::to_string_pretty(value).map_err(|e| e.to_string())?;
    let draft = path.with_extension("json.tmp");
    fs::write(&draft, json).map_err(|e| e.to_string())?;
    fs::rename(&draft, path).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn settings_from_the_first_version_still_load() {
        let old = r#"{ "focusMinutes": 25, "breakSeconds": 300, "idleSeconds": 300 }"#;
        let s: Settings = serde_json::from_str(old).unwrap();
        assert_eq!(
            (s.focus_minutes, s.wait_for_lull, s.insist),
            (25, true, false)
        );
    }

    #[test]
    fn stats_from_the_first_version_still_load() {
        let old = r#"{ "days": { "2026-08-04": { "taken": 3, "skipped": 1, "focusSeconds": 28380 } },
            "streak": 1, "bestStreak": 1, "lastStreakDay": "2026-08-04",
            "achievements": [{ "slug": "first-break", "unlockedAt": "2026-08-04T10:00:00+05:30" }],
            "recent": [{ "at": "2026-08-04T10:00:00+05:30", "skipped": false }] }"#;
        let mut s: Stats = serde_json::from_str(old).unwrap();
        s.normalize_streak();
        assert_eq!((s.days.len(), s.achievements.len(), s.streak), (1, 1, 0));
    }

    #[test]
    fn sessions_from_before_feelings_still_load() {
        let old = r#"{ "id": "s1", "startedAt": "", "endedAt": "", "focusSeconds": 3000, "task": null,
            "breakKind": "lookAway", "breakSeconds": 120, "lookUps": [], "marks": [] }"#;
        let s: Session = serde_json::from_str(old).unwrap();
        assert_eq!((s.feeling, s.after), (None, None));
        assert!(!serde_json::to_string(&s).unwrap().contains("feeling"));
        let felt = old.replace(
            "\"marks\"",
            "\"feeling\": \"woundUp\", \"after\": \"better\", \"marks\"",
        );
        let s: Session = serde_json::from_str(&felt).unwrap();
        assert_eq!(
            (s.feeling, s.after),
            (Some(Feeling::WoundUp), Some(After::Better))
        );
    }

    #[test]
    fn a_first_is_only_a_first_once() {
        let mut s = Stats::default();
        assert!(s.record_break(false).contains(&"first-break".to_string()));
        assert!(!s.record_break(false).contains(&"first-break".to_string()));
    }

    #[test]
    fn skipping_reaches_nothing_and_coming_back_does() {
        let mut s = Stats::default();
        assert!(s.record_break(true).is_empty());
        assert!(s.record_break(false).contains(&"comeback".to_string()));
    }

    #[test]
    fn files_move_in_once_and_the_old_ones_stay() {
        let root = std::env::temp_dir().join(format!("busu-move-{}", std::process::id()));
        let (former, dir) = (root.join("app.old.desktop"), root.join("app.new.desktop"));
        fs::create_dir_all(&former).unwrap();
        fs::write(former.join("journal.json"), "one").unwrap();
        fs::write(former.join("other.txt"), "no").unwrap();

        move_in(&dir, &former);
        let read = |d: &Path| fs::read_to_string(d.join("journal.json")).unwrap();
        assert_eq!(read(&dir), "one");
        assert_eq!(read(&former), "one");
        assert!(!dir.join("other.txt").exists());

        // What was saved since is never written over.
        fs::write(dir.join("journal.json"), "two").unwrap();
        move_in(&dir, &former);
        assert_eq!(read(&dir), "two");
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn saves_round_trip_and_unreadable_files_are_kept() {
        let dir = std::env::temp_dir().join(format!("busu-test-{}", std::process::id()));
        let path = dir.join("journal.json");
        let journal = Journal {
            task: Some("Chapter four".into()),
            ..Journal::default()
        };
        save_json(&path, &journal).unwrap();
        assert_eq!(
            load_json::<Journal>(&path).task.as_deref(),
            Some("Chapter four")
        );
        fs::write(&path, "{ not json").unwrap();
        assert!(load_json::<Journal>(&path).task.is_none());
        assert_eq!(
            fs::read_to_string(dir.join("journal.json.unreadable")).unwrap(),
            "{ not json"
        );
        let _ = fs::remove_dir_all(dir);
    }
}
