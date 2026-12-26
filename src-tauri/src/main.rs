// Busu Busu's core: the clock, what it remembers, and the windows it lives in.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

/// What people see it called. Also in src/lib/name.ts, tauri.conf.json and
/// index.html.
macro_rules! name {
    () => {
        "Busu Busu"
    };
}

mod clock;
mod companion;
mod desk;
mod focus;
mod records;
#[cfg(target_os = "macos")]
mod unbound;
mod visit;

use std::{
    collections::HashMap,
    path::PathBuf,
    sync::{
        atomic::{AtomicBool, AtomicU64, Ordering},
        Mutex,
    },
    thread,
    time::{Duration, SystemTime},
};

use chrono::{DateTime, Local};
use serde::Serialize;
use tauri::{
    menu::{Menu, MenuItem, PredefinedMenuItem},
    tray::TrayIconBuilder,
    AppHandle, Emitter, Manager, RunEvent, State, WebviewUrl, WebviewWindowBuilder, WindowEvent,
    Wry,
};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};

use clock::{Clock, Event, Finished, Phase};
use desk::Perch;
use records::{
    load_json, save_json, After, BreakKind, Feeling, Journal, Note, Session, Settings, Stats,
};

/// Tells Busu Busu a stray thought from anywhere.
const CAPTURE_SHORTCUT: &str = "Ctrl+Alt+N";
/// Where the saved files were when the app was called Nook.
const FORMER_FOLDER: &str = "app.nook.desktop";
/// Focus time is written down this often.
const SAVE_EVERY_TICKS: u32 = 30;
const MAX_TEXT: usize = 280;

pub struct Core {
    pub clock: Clock,
    settings: Settings,
    stats: Stats,
    journal: Journal,
    /// When the present session began.
    began: Option<DateTime<Local>>,
    /// Firsts reached by the break under way, mentioned once it is over.
    firsts: Option<Vec<String>>,
    /// What this break is for.
    feeling: Option<Feeling>,
}

pub struct AppState {
    /// Never hold this while calling into a window: windows live on the main
    /// thread, and the main thread takes this lock too.
    pub core: Mutex<Core>,
    /// Parts of Busu Busu's see-through windows that take the pointer, by window.
    pub solid: Mutex<HashMap<String, Vec<[f64; 4]>>>,
    pub walk: AtomicU64,
    pub perch: Mutex<Perch>,
    /// Standing where it lives, not off somewhere.
    pub perched: AtomicBool,
    /// In somebody's hand.
    pub carried: AtomicBool,
    /// Out in front of you, as large as life.
    pub visiting: AtomicBool,
    dir: PathBuf,
    pause_item: MenuItem<Wry>,
    hide_item: MenuItem<Wry>,
    paused_shown: AtomicBool,
}

impl AppState {
    pub fn save<T: Serialize>(&self, name: &str, value: &T) {
        if let Err(error) = save_json(&self.dir.join(name), value) {
            eprintln!("could not save {name}: {error}");
        }
    }

    pub fn show_hide_item(&self, hidden: bool) {
        let _ = self.hide_item.set_text(hide_label(hidden));
    }
}

fn hide_label(hidden: bool) -> &'static str {
    if hidden {
        concat!("Show ", name!())
    } else {
        "Hide until break time"
    }
}

/* ─── Telling the windows ──────────────────────────────────────────── */

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct ClockNow {
    phase: Phase,
    elapsed: u64,
    target: u64,
    task: Option<String>,
    feeling: Option<Feeling>,
}

impl Core {
    fn now(&self) -> ClockNow {
        ClockNow {
            phase: self.clock.phase,
            elapsed: self.clock.elapsed,
            target: self.clock.target,
            task: self.journal.task.clone(),
            feeling: self.feeling,
        }
    }

    /// Writes a finished stretch of focus into the journal.
    fn log_session(
        &mut self,
        finished: Finished,
        break_kind: Option<BreakKind>,
        break_seconds: u64,
        marks: Vec<String>,
    ) -> Session {
        let now = Local::now();
        let focus = Duration::from_secs(finished.focus_seconds);
        let session = Session {
            id: format!("s{}", now.timestamp_millis()),
            started_at: self.began.take().unwrap_or(now - focus).to_rfc3339(),
            ended_at: now.to_rfc3339(),
            focus_seconds: finished.focus_seconds,
            task: self.journal.task.clone(),
            break_kind,
            break_seconds,
            look_ups: finished.look_ups,
            marks,
            feeling: self.feeling,
            after: None,
        };
        self.journal.add_session(session.clone());
        session
    }
}

fn emit_clock(app: &AppHandle) {
    let state = app.state::<AppState>();
    let now = state.core.lock().unwrap().now();
    let paused = now.phase == Phase::Paused;
    if state.paused_shown.swap(paused, Ordering::SeqCst) != paused {
        let label = if paused { "Resume" } else { "Pause" };
        let _ = state.pause_item.set_text(label);
    }
    let _ = app.emit("busu://clock", now);
}

/// Saves the journal and shows everyone the new one.
fn publish_journal(app: &AppHandle) {
    let state = app.state::<AppState>();
    let journal = state.core.lock().unwrap().journal.clone();
    state.save("journal.json", &journal);
    let _ = app.emit("busu://journal", journal);
}

fn publish_stats(app: &AppHandle) {
    let state = app.state::<AppState>();
    let stats = {
        let mut core = state.core.lock().unwrap();
        core.stats.normalize_streak();
        core.stats.clone()
    };
    state.save("stats.json", &stats);
    let _ = app.emit("busu://stats-changed", stats);
}

/// If an ask was open and no longer is, Busu Busu puts it away and goes home.
fn settle_ask(app: &AppHandle, before: Phase) {
    if before == Phase::Asking {
        let _ = app.emit("busu://ask-retired", ());
        go_home(app, 300);
    }
}

/// Wherever it asked, that is over. It says what it has to and leaves.
fn go_home(app: &AppHandle, after_ms: u64) {
    if visit::is_on(app) {
        visit::see_off(app);
    } else {
        companion::hide_again(app, after_ms);
    }
}

/// Changes the clock, then lets the windows know.
fn with_clock(app: &AppHandle, change: impl FnOnce(&mut Clock)) {
    let before = {
        let state = app.state::<AppState>();
        let mut core = state.core.lock().unwrap();
        let before = core.clock.phase;
        change(&mut core.clock);
        before
    };
    emit_clock(app);
    settle_ask(app, before);
}

fn clean(text: &str) -> String {
    text.trim().chars().take(MAX_TEXT).collect()
}

/* ─── Reading ──────────────────────────────────────────────────────── */

#[tauri::command]
fn get_settings(state: State<'_, AppState>) -> Settings {
    state.core.lock().unwrap().settings.clone()
}

#[tauri::command]
fn get_stats(state: State<'_, AppState>) -> Stats {
    let mut core = state.core.lock().unwrap();
    core.stats.normalize_streak();
    core.stats.clone()
}

#[tauri::command]
fn get_clock(state: State<'_, AppState>) -> ClockNow {
    state.core.lock().unwrap().now()
}

#[tauri::command]
fn get_journal(state: State<'_, AppState>) -> Journal {
    state.core.lock().unwrap().journal.clone()
}

/* ─── Setting the clock ────────────────────────────────────────────── */

#[tauri::command]
fn update_settings(app: AppHandle, settings: Settings) -> Result<Settings, String> {
    let next = settings.clamp();
    let state = app.state::<AppState>();
    save_json(&state.dir.join("settings.json"), &next)?;
    let length_changed = {
        let mut core = state.core.lock().unwrap();
        let changed = core.settings.focus_minutes != next.focus_minutes;
        core.settings = next.clone();
        changed
    };
    if length_changed {
        with_clock(&app, |clock| clock.retarget(next.focus_minutes * 60));
    }
    let _ = app.emit("busu://settings-changed", next.clone());
    Ok(next)
}

#[tauri::command]
fn set_remaining(app: AppHandle, seconds: u64) {
    with_clock(&app, |clock| clock.set_remaining(seconds));
}

#[tauri::command]
fn pause(app: AppHandle, paused: bool) {
    with_clock(&app, |clock| clock.pause(paused));
}

#[tauri::command]
fn set_task(app: AppHandle, state: State<'_, AppState>, text: String) {
    let text = clean(&text);
    state.core.lock().unwrap().journal.task = (!text.is_empty()).then_some(text);
    emit_clock(&app);
    publish_journal(&app);
}

/* ─── Notes ────────────────────────────────────────────────────────── */

#[tauri::command]
fn add_note(app: AppHandle, state: State<'_, AppState>, text: String) {
    let text = clean(&text);
    if text.is_empty() {
        return;
    }
    let now = Local::now();
    state.core.lock().unwrap().journal.notes.push(Note {
        id: format!("t{}", now.timestamp_micros()),
        at: now.to_rfc3339(),
        text,
    });
    publish_journal(&app);
}

#[tauri::command]
fn remove_note(app: AppHandle, state: State<'_, AppState>, id: String) {
    state
        .core
        .lock()
        .unwrap()
        .journal
        .notes
        .retain(|t| t.id != id);
    publish_journal(&app);
}

/* ─── OnBreak ──────────────────────────────────────────────────────── */

fn open_break(app: &AppHandle, feeling: Option<Feeling>) {
    {
        let state = app.state::<AppState>();
        let mut core = state.core.lock().unwrap();
        core.feeling = feeling;
        core.clock.begin_break();
    }
    emit_clock(app);
    visit::give_way(app);
    focus::remember(app);
    if let Some(w) = companion::window(app) {
        let _ = w.hide();
    }
    if app.get_webview_window("break").is_some() {
        return;
    }
    let opened = WebviewWindowBuilder::new(app, "break", WebviewUrl::App("index.html".into()))
        .title("Break")
        .fullscreen(true)
        .decorations(false)
        .always_on_top(true)
        .build();
    if let Err(error) = opened {
        eprintln!("could not open the break: {error}");
        leave_break(app);
    }
}

/// Puts the break away, however it ended. Safe to call twice.
fn leave_break(app: &AppHandle) {
    let firsts = {
        let state = app.state::<AppState>();
        let mut core = state.core.lock().unwrap();
        if core.clock.phase != Phase::OnBreak {
            return;
        }
        core.clock.leave_break();
        core.feeling = None;
        core.firsts.take()
    };
    if let Some(w) = app.get_webview_window("break") {
        let _ = w.close();
    }
    companion::come_back(app);
    if let Some(w) = companion::window(app).filter(|_| firsts.is_some()) {
        let _ = w.show();
    }
    focus::give_back(app);
    emit_clock(app);
    match firsts.as_deref() {
        None => {
            let _ = app.emit("busu://ask-retired", ());
        }
        Some([first, ..]) => {
            let _ = app.emit("busu://achievement", first);
            companion::hide_again(app, 5200);
        }
        Some([]) => {
            let _ = app.emit("busu://break-done", ());
            companion::hide_again(app, 4200);
        }
    }
}

// Building a window inside a synchronous command can deadlock, so this one waits
// its turn on another thread.
#[tauri::command(async)]
fn begin_break(app: AppHandle, feeling: Option<Feeling>) {
    open_break(&app, feeling);
}

/// How the break left them, on the session it belongs to.
#[tauri::command]
fn feel_after(app: AppHandle, state: State<'_, AppState>, id: String, after: After) {
    {
        let mut core = state.core.lock().unwrap();
        let session = core.journal.sessions.iter_mut().rev().find(|s| s.id == id);
        let Some(session) = session else { return };
        session.after = Some(after);
    }
    publish_journal(&app);
}

/// A list of free helplines, by country. The address is fixed here so that no
/// page can open another one.
const HELPLINES: &str = "https://findahelpline.com";

#[tauri::command(async)]
fn open_helplines(app: AppHandle) {
    // The break covers the screen, and would cover the browser too.
    if app.state::<AppState>().core.lock().unwrap().clock.phase == Phase::OnBreak {
        leave_break(&app);
        thread::sleep(Duration::from_millis(700));
    }
    let opener = if cfg!(target_os = "macos") {
        "open"
    } else if cfg!(target_os = "windows") {
        "explorer"
    } else {
        "xdg-open"
    };
    if let Err(error) = std::process::Command::new(opener).arg(HELPLINES).spawn() {
        eprintln!("could not open {HELPLINES}: {error}");
    }
}

#[tauri::command]
fn finish_break(app: AppHandle, kind: BreakKind, break_seconds: u64) -> Option<Session> {
    let session = {
        let state = app.state::<AppState>();
        let mut core = state.core.lock().unwrap();
        // A second call would log the same break twice.
        if core.clock.phase != Phase::OnBreak || core.firsts.is_some() {
            return None;
        }
        let settings = core.settings.clone();
        let finished = core.clock.finish(&settings);
        let marks = core.stats.record_break(false);
        core.firsts = Some(marks.clone());
        finished.map(|f| core.log_session(f, Some(kind), break_seconds, marks))
    };
    emit_clock(&app);
    publish_stats(&app);
    publish_journal(&app);
    session
}

#[tauri::command]
fn close_break(app: AppHandle) {
    leave_break(&app);
}

#[tauri::command]
fn cancel_break(app: AppHandle) {
    leave_break(&app);
}

#[tauri::command]
fn snooze(app: AppHandle, state: State<'_, AppState>, minutes: u64) {
    state.core.lock().unwrap().clock.set_remaining(minutes * 60);
    emit_clock(&app);
    let _ = app.emit("busu://snoozed", ());
    focus::give_back(&app);
    go_home(&app, 3000);
}

/// Asks for a break now, without waiting for the time.
#[tauri::command]
fn ask_now(app: AppHandle) {
    let state = app.state::<AppState>();
    if state.core.lock().unwrap().clock.ask_now() {
        emit_clock(&app);
        visit::ask(&app);
    }
}

#[tauri::command]
fn skip_break(app: AppHandle) {
    let skipped = {
        let state = app.state::<AppState>();
        let mut core = state.core.lock().unwrap();
        // A break nobody needed yet cannot be skipped, only put off.
        let skipped = !core.clock.wave_off();
        if skipped {
            let settings = core.settings.clone();
            let finished = core.clock.finish(&settings);
            core.stats.record_break(true);
            if let Some(finished) = finished {
                core.log_session(finished, None, 0, Vec::new());
            }
        }
        skipped
    };
    emit_clock(&app);
    if skipped {
        publish_stats(&app);
        publish_journal(&app);
    }
    let _ = app.emit("busu://break-skipped", ());
    focus::give_back(&app);
    go_home(&app, 3200);
}

/* ─── Windows ──────────────────────────────────────────────────────── */

#[tauri::command]
fn open_home(app: AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
    }
}

/// Opens Busu Busu's ear, wherever the person is.
fn start_capture(app: &AppHandle) {
    if app.state::<AppState>().core.lock().unwrap().clock.phase == Phase::OnBreak {
        return;
    }
    focus::remember(app);
    let listening = if visit::is_on(app) {
        visit::window(app)
    } else {
        companion::window(app)
    };
    if let Some(w) = listening {
        let _ = w.show();
        let _ = w.set_focus();
        let _ = app.emit(&format!("busu://capture/{}", w.label()), ());
    }
}

#[tauri::command]
fn finish_capture(app: AppHandle) {
    focus::give_back(&app);
    companion::hide_again(&app, 2600);
}

/* ─── Time ─────────────────────────────────────────────────────────── */

fn read_idle_seconds() -> u64 {
    // Some macOS builds report nonsense; treat it as someone being here.
    user_idle::UserIdle::get_time()
        .map(|t| t.as_seconds())
        .ok()
        .filter(|s| *s <= 24 * 3600)
        .unwrap_or(0)
}

/// For trying things out: BUSU_SPEED=60 makes an hour of focus take a minute,
/// and takes it that someone is at the keyboard. Debug builds only.
fn pretend_speed() -> Option<u32> {
    if !cfg!(debug_assertions) {
        return None;
    }
    std::env::var("BUSU_SPEED")
        .ok()?
        .parse()
        .ok()
        .filter(|speed| *speed > 0)
}

fn keep_time(app: AppHandle) {
    let speed = pretend_speed();
    let second = Duration::from_secs(1) / speed.unwrap_or(1);
    let mut unsaved: u32 = 0;
    let mut last = SystemTime::now();
    loop {
        thread::sleep(second);
        // A sleeping computer stops this thread; the gap is time away.
        let now = SystemTime::now();
        let gap = now.duration_since(last).unwrap_or_default().as_secs();
        last = now;
        let idle = match speed {
            Some(_) => 0,
            None => read_idle_seconds().max(if gap > 5 { gap } else { 0 }),
        };

        let (event, counted, soon) = {
            let state = app.state::<AppState>();
            let mut core = state.core.lock().unwrap();
            let settings = core.settings.clone();
            let before = core.clock.elapsed;
            let event = core.clock.tick(idle, &settings);
            let counted = core.clock.elapsed > before;
            if counted {
                core.began.get_or_insert_with(Local::now);
                core.stats.today().focus_seconds += 1;
            }
            (event, counted, core.clock.about_to_ask())
        };
        if soon {
            visit::prepare(&app);
        } else if event != Some(Event::Ask) && !is_asking(&app) {
            visit::call_off(&app);
        }
        emit_clock(&app);
        if counted {
            unsaved += 1;
        }
        if unsaved >= SAVE_EVERY_TICKS {
            unsaved = 0;
            publish_stats(&app);
        }
        if let Some(event) = event {
            respond(&app, event);
        }
    }
}

fn is_asking(app: &AppHandle) -> bool {
    app.state::<AppState>().core.lock().unwrap().clock.phase == Phase::Asking
}

fn respond(app: &AppHandle, event: Event) {
    match event {
        Event::Ask => visit::ask(app),
        Event::RetireAsk => {
            let _ = app.emit("busu://ask-retired", ());
            go_home(app, 300);
        }
        Event::Insist => open_break(app, None),
        Event::WentIdle { uncount } => {
            {
                let state = app.state::<AppState>();
                let mut core = state.core.lock().unwrap();
                let today = core.stats.today();
                today.focus_seconds = today.focus_seconds.saturating_sub(uncount);
            }
            publish_stats(app);
            let _ = app.emit("busu://system-idle", ());
            go_home(app, 400);
        }
        Event::CameBack { finished } => {
            let took_break = finished.is_some();
            {
                let state = app.state::<AppState>();
                let mut core = state.core.lock().unwrap();
                if let Some(finished) = finished {
                    let marks = core.stats.record_break(false);
                    let away = finished.away_seconds;
                    core.log_session(finished, Some(BreakKind::Move), away, marks);
                }
                core.began = None;
            }
            if took_break {
                publish_stats(app);
                publish_journal(app);
            }
            let _ = app.emit("busu://system-active", took_break);
        }
    }
}

/* ─── Start ────────────────────────────────────────────────────────── */

fn build_tray(
    app: &AppHandle,
    pause_item: &MenuItem<Wry>,
    hide_item: &MenuItem<Wry>,
) -> tauri::Result<()> {
    let item = |id: &str, text: &str| MenuItem::with_id(app, id, text, true, None::<&str>);
    let menu = Menu::with_items(
        app,
        &[
            &item("open", concat!("Open ", name!()))?,
            &item("ask", "Come over now")?,
            &item("break", "Take a break")?,
            &item("capture", "Jot something down")?,
            pause_item,
            hide_item,
            &PredefinedMenuItem::separator(app)?,
            &item("quit", concat!("Quit ", name!()))?,
        ],
    )?;
    let tray = TrayIconBuilder::new().menu(&menu).tooltip(name!());
    // The Mac's menu bar wants a silhouette, which it paints to suit the wallpaper.
    #[cfg(target_os = "macos")]
    let tray = tray
        .icon(tauri::image::Image::from_bytes(include_bytes!(
            "../icons/tray.png"
        ))?)
        .icon_as_template(true);
    #[cfg(not(target_os = "macos"))]
    let tray = match app.default_window_icon() {
        Some(icon) => tray.icon(icon.clone()),
        None => tray,
    };
    tray.on_menu_event(|app, event| match event.id().as_ref() {
        "open" => open_home(app.clone()),
        "break" => {
            let app = app.clone();
            thread::spawn(move || open_break(&app, None));
        }
        "ask" => ask_now(app.clone()),
        "capture" => start_capture(app),
        "hide" => {
            let hidden = app.state::<AppState>().perch.lock().unwrap().hidden;
            companion::hide_companion(app.clone(), !hidden);
        }
        "pause" => {
            let paused = app.state::<AppState>().core.lock().unwrap().clock.phase == Phase::Paused;
            pause(app.clone(), !paused);
        }
        "quit" => app.exit(0),
        _ => {}
    })
    .build(app)?;
    Ok(())
}

fn setup(app: &AppHandle) -> Result<(), Box<dyn std::error::Error>> {
    let dir = app.path().app_config_dir()?;
    records::move_in(&dir, &dir.with_file_name(FORMER_FOLDER));
    let settings = load_json::<Settings>(&dir.join("settings.json")).clamp();
    let perch = load_json::<Perch>(&dir.join("perch.json"));
    let pause_item = MenuItem::with_id(app, "pause", "Pause", true, None::<&str>)?;
    let hide_item = MenuItem::with_id(app, "hide", hide_label(perch.hidden), true, None::<&str>)?;
    app.manage(AppState {
        core: Mutex::new(Core {
            clock: Clock::new(settings.focus_minutes * 60),
            settings,
            stats: load_json(&dir.join("stats.json")),
            journal: load_json(&dir.join("journal.json")),
            began: None,
            firsts: None,
            feeling: None,
        }),
        solid: Mutex::default(),
        walk: AtomicU64::new(0),
        perch: Mutex::new(perch),
        perched: AtomicBool::new(false),
        carried: AtomicBool::new(false),
        visiting: AtomicBool::new(false),
        dir,
        pause_item: pause_item.clone(),
        hide_item: hide_item.clone(),
        paused_shown: AtomicBool::new(false),
    });

    build_tray(app, &pause_item, &hide_item)?;
    companion::spawn(app)?;
    // Another app may own the shortcut. Busu Busu still listens through its menu.
    let shortcut = app
        .global_shortcut()
        .on_shortcut(CAPTURE_SHORTCUT, |app, _, event| {
            if event.state == ShortcutState::Pressed {
                start_capture(app);
            }
        });
    if let Err(error) = shortcut {
        eprintln!("{CAPTURE_SHORTCUT} is taken: {error}");
    }
    let handle = app.clone();
    thread::spawn(move || keep_time(handle));
    Ok(())
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_sql::Builder::default().build())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .invoke_handler(tauri::generate_handler![
            get_settings,
            update_settings,
            get_stats,
            get_clock,
            get_journal,
            set_remaining,
            set_task,
            pause,
            add_note,
            remove_note,
            begin_break,
            finish_break,
            feel_after,
            open_helplines,
            close_break,
            cancel_break,
            ask_now,
            snooze,
            skip_break,
            open_home,
            finish_capture,
            companion::settle_companion,
            companion::get_perch,
            companion::move_companion,
            companion::hide_companion,
            companion::pick_up_companion,
            companion::put_down_companion,
            companion::set_hit_areas,
            visit::start_visit,
            visit::visit_began,
            visit::end_visit,
        ])
        .setup(|app| setup(app.handle()))
        .on_window_event(|w, event| match (w.label(), event) {
            // Closing the main window leaves Busu Busu on the desktop.
            ("main", WindowEvent::CloseRequested { api, .. }) => {
                api.prevent_close();
                let _ = w.hide();
            }
            ("break", WindowEvent::Destroyed) => leave_break(w.app_handle()),
            _ => {}
        })
        .build(tauri::generate_context!())
        .expect("error while building busu busu")
        .run(|app, event| match event {
            RunEvent::Exit => {
                let state = app.state::<AppState>();
                let stats = state.core.lock().unwrap().stats.clone();
                state.save("stats.json", &stats);
            }
            #[cfg(target_os = "macos")]
            RunEvent::Reopen { .. } => open_home(app.clone()),
            _ => {}
        });
}
