//! Busu Busu's body on the desktop: where its window sits, how it walks, how it is
//! carried, and which parts of it can be touched.

use std::{
    sync::atomic::Ordering,
    thread,
    time::{Duration, Instant},
};

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, State, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

use crate::{
    clock::Phase,
    desk::{self, Perch, Screen},
    focus, visit, AppState,
};

/// The window, in css px. It is invisible and lets clicks through, so it can
/// afford room for whatever Busu Busu has to say, above it or below. It may hang off
/// the edge of the screen: only the body has to stay on.
const WINDOW: (f64, f64) = (560.0, 880.0);
/// Where the body is inside it. `Companion.tsx` draws it at the same spot.
const BODY_AT: (f64, f64) = (205.0, 330.0);
const BODY: (f64, f64) = (150.0, 218.0);

const WALK_SPEED: f64 = 440.0;
const FRAME: Duration = Duration::from_millis(8);
/// Sliding the last bit into place after being put down.
const SETTLE_MS: f64 = 180.0;

const LOOK_AROUND: Duration = Duration::from_millis(60);
/// How often to check a pointer that has not moved lately.
const DOZE: Duration = Duration::from_millis(200);
const DOZE_AFTER: Duration = Duration::from_secs(2);
/// How often to check that the screen is still the size it was.
const CHECK_PERCH: Duration = Duration::from_secs(2);

const LABEL: &str = "companion";

pub fn window(app: &AppHandle) -> Option<WebviewWindow> {
    app.get_webview_window(LABEL)
}

/* ─── Standing somewhere ───────────────────────────────────────────── */

/// Where the window goes to put the body at a point.
fn around((x, y): (f64, f64), px: f64) -> (f64, f64) {
    (x - BODY_AT.0 * px, y - BODY_AT.1 * px)
}

/// Where the body is when the window is at a point.
fn within((x, y): (f64, f64), px: f64) -> (f64, f64) {
    (x + BODY_AT.0 * px, y + BODY_AT.1 * px)
}

fn middle((x, y): (f64, f64), px: f64) -> (f64, f64) {
    (x + BODY.0 * px / 2.0, y + BODY.1 * px / 2.0)
}

fn perch(app: &AppHandle) -> Perch {
    app.state::<AppState>().perch.lock().unwrap().clone()
}

fn save_perch(app: &AppHandle, perch: Perch) {
    let state = app.state::<AppState>();
    state.save("perch.json", &perch);
    *state.perch.lock().unwrap() = perch.clone();
    let _ = app.emit("busu://perch", perch);
}

/// The screen the body is on, and where on it the body is.
fn whereabouts(app: &AppHandle, w: &WebviewWindow) -> Option<(Screen, (f64, f64))> {
    let at = desk::position(w)?;
    let screens = desk::screens(app);
    // The size of a css px depends on the screen, so guess with the window's own.
    let px = if cfg!(target_os = "macos") {
        1.0
    } else {
        w.scale_factor().ok()?
    };
    let screen = desk::screen_at(&screens, middle(within(at, px), px))?.clone();
    Some((screen, within(at, px)))
}

/// Which part of the window can be seen, in its own css px, so words can be put
/// where they fit: left, top, right, bottom.
#[derive(Clone, Serialize)]
pub struct Stance([f64; 4]);

fn stance(app: &AppHandle, w: &WebviewWindow) -> Option<Stance> {
    let (Screen { room, px, .. }, body) = whereabouts(app, w)?;
    let (x, y) = around(body, px);
    Some(Stance([
        ((room.x - x) / px).max(0.0),
        ((room.y - y) / px).max(0.0),
        ((room.x + room.w - x) / px).min(WINDOW.0),
        ((room.y + room.h - y) / px).min(WINDOW.1),
    ]))
}

fn tell_stance(app: &AppHandle, w: &WebviewWindow) {
    if let Some(stance) = stance(app, w) {
        let _ = app.emit("busu://stance", stance);
    }
}

/// Where the window belongs when Busu Busu is at home.
fn home(app: &AppHandle) -> Option<(f64, f64)> {
    let perch = perch(app);
    let screen = desk::home_screen(app, &perch)?;
    Some(around(screen.stand(&perch, BODY), screen.px))
}

pub fn spawn(app: &AppHandle) -> tauri::Result<()> {
    let w = WebviewWindowBuilder::new(app, LABEL, WebviewUrl::App("index.html".into()))
        .title("Companion")
        .inner_size(WINDOW.0, WINDOW.1)
        .decorations(false)
        .transparent(true)
        .always_on_top(true)
        .visible_on_all_workspaces(true)
        .accept_first_mouse(true)
        .focused(false)
        .resizable(false)
        .skip_taskbar(true)
        .shadow(false)
        .visible(false)
        .build()?;
    // Clicks go through until the pointer is known to be on Busu Busu.
    let _ = w.set_ignore_cursor_events(true);
    #[cfg(target_os = "macos")]
    crate::unbound::allow(&w);
    if let Some(at) = home(app) {
        desk::place(&w, at);
    }
    if !perch(app).hidden {
        w.show()?;
    }
    app.state::<AppState>()
        .perched
        .store(true, Ordering::SeqCst);
    watch_pointer(app.clone(), LABEL);
    Ok(())
}

/// Puts Busu Busu back where it lives, and says how much of its window can be seen.
#[tauri::command]
pub fn settle_companion(app: AppHandle, state: State<'_, AppState>) -> Option<Stance> {
    let w = window(&app)?;
    if let Some(at) = home(&app) {
        desk::place(&w, at);
    }
    state.perched.store(true, Ordering::SeqCst);
    stance(&app, &w)
}

/// The middle of the lower edge of the body, and the screen that is on.
pub fn stands_at(app: &AppHandle) -> Option<(Screen, (f64, f64))> {
    let (screen, (x, y)) = whereabouts(app, &window(app)?)?;
    let px = screen.px;
    Some((screen, (x + BODY.0 * px / 2.0, y + BODY.1 * px)))
}

pub fn is_hidden(app: &AppHandle) -> bool {
    perch(app).hidden
}

/// Home from a visit or a break, unless it lives out of sight.
pub fn come_back(app: &AppHandle) {
    let Some(w) = window(app) else { return };
    if let Some(at) = home(app) {
        desk::place(&w, at);
    }
    app.state::<AppState>()
        .perched
        .store(true, Ordering::SeqCst);
    if !is_hidden(app) {
        let _ = w.show();
        tell_stance(app, &w);
    }
}

/// It turned up for a moment although it lives out of sight.
pub fn hide_again(app: &AppHandle, after_ms: u64) {
    let app = app.clone();
    thread::spawn(move || {
        thread::sleep(Duration::from_millis(after_ms));
        let asking = app.state::<AppState>().core.lock().unwrap().clock.phase == Phase::Asking;
        if let Some(w) = window(&app).filter(|_| is_hidden(&app) && !asking) {
            let _ = w.hide();
        }
    });
}

#[tauri::command]
pub fn get_perch(app: AppHandle) -> Perch {
    perch(&app)
}

/// Sends Busu Busu to live somewhere else on the screen it is on.
#[tauri::command]
pub fn move_companion(app: AppHandle, x: f64, y: f64) {
    let on = window(&app).and_then(|w| whereabouts(&app, &w));
    let old = perch(&app);
    save_perch(
        &app,
        Perch {
            x: x.clamp(0.0, 1.0),
            y: y.clamp(0.0, 1.0),
            screen: on.and_then(|(screen, _)| screen.name).or(old.screen),
            hidden: old.hidden,
        },
    );
    go_home(&app);
}

/// Out of sight until it is time to ask, or back on the desktop.
#[tauri::command]
pub fn hide_companion(app: AppHandle, hidden: bool) {
    save_perch(
        &app,
        Perch {
            hidden,
            ..perch(&app)
        },
    );
    app.state::<AppState>().show_hide_item(hidden);
    let Some(w) = window(&app) else { return };
    let phase = app.state::<AppState>().core.lock().unwrap().clock.phase;
    match phase {
        // It is already out of the way, or about to go there by itself.
        Phase::OnBreak | Phase::Asking => {}
        _ if hidden => {
            let _ = w.hide();
        }
        _ if visit::is_on(&app) => {}
        _ => come_back(&app),
    }
}

/* ─── Being carried ────────────────────────────────────────────────── */

/// Holds the window to the pointer until Busu Busu is put down.
#[tauri::command]
pub fn pick_up_companion(app: AppHandle) {
    let carry = next_walk(&app);
    let state = app.state::<AppState>();
    state.perched.store(false, Ordering::SeqCst);
    state.carried.store(true, Ordering::SeqCst);
    thread::spawn(move || {
        let Some(w) = window(&app) else { return };
        let (Some(from), Some(at)) = (desk::pointer(&app), desk::position(&w)) else {
            return;
        };
        let grip = (at.0 - from.0, at.1 - from.1);
        let mut last = from;
        while is_current(&app, carry) {
            if let Some(now) = desk::pointer(&app).filter(|now| *now != last) {
                last = now;
                desk::place(&w, (now.0 + grip.0, now.1 + grip.1));
            }
            thread::sleep(FRAME);
        }
    });
}

/// Busu Busu lives here now.
#[tauri::command]
pub fn put_down_companion(app: AppHandle) {
    let settle = next_walk(&app);
    app.state::<AppState>()
        .carried
        .store(false, Ordering::SeqCst);
    thread::spawn(move || {
        // Let the last move of the carry land before reading where that was.
        thread::sleep(FRAME * 3);
        let Some(w) = window(&app) else { return };
        let Some((screen, body)) = whereabouts(&app, &w) else {
            return;
        };
        let (x, y) = screen.share(body, BODY);
        let hidden = perch(&app).hidden;
        save_perch(
            &app,
            Perch {
                x,
                y,
                screen: screen.name.clone(),
                hidden,
            },
        );
        let (Some(from), Some(to)) = (desk::position(&w), home(&app)) else {
            return;
        };
        let started = Instant::now();
        loop {
            if !is_current(&app, settle) {
                return;
            }
            let t = (started.elapsed().as_secs_f64() * 1000.0 / SETTLE_MS).min(1.0);
            let e = 1.0 - (1.0 - t).powi(3);
            desk::place(
                &w,
                (from.0 + (to.0 - from.0) * e, from.1 + (to.1 - from.1) * e),
            );
            if t >= 1.0 {
                break;
            }
            thread::sleep(FRAME);
        }
        app.state::<AppState>()
            .perched
            .store(true, Ordering::SeqCst);
        tell_stance(&app, &w);
    });
}

/* ─── Walking ──────────────────────────────────────────────────────── */

fn ease_in_out(t: f64) -> f64 {
    if t < 0.5 {
        4.0 * t * t * t
    } else {
        1.0 - (-2.0 * t + 2.0).powi(3) / 2.0
    }
}

/// Each walk takes a number. A newer one makes older ones stop where they are.
/// Being carried counts as one.
fn next_walk(app: &AppHandle) -> u64 {
    app.state::<AppState>().walk.fetch_add(1, Ordering::SeqCst) + 1
}

fn is_current(app: &AppHandle, walk: u64) -> bool {
    app.state::<AppState>().walk.load(Ordering::SeqCst) == walk
}

/// Heads for the place it was sent to.
fn go_home(app: &AppHandle) {
    let walk = next_walk(app);
    let app = app.clone();
    thread::spawn(move || stroll(&app, walk));
}

/// Moves the window along the screen with a small hop to each step.
fn stroll(app: &AppHandle, walk: u64) {
    let Some(w) = window(app) else { return };
    let perched = &app.state::<AppState>().perched;
    perched.store(false, Ordering::SeqCst);
    let px = whereabouts(app, &w).map_or(1.0, |(screen, _)| screen.px);
    if let (Some((sx, sy)), Some((tx, ty))) = (desk::position(&w), home(app)) {
        let distance = (tx - sx).hypot(ty - sy);
        if distance >= 6.0 * px {
            let ms = (distance / (WALK_SPEED * px) * 1000.0).clamp(650.0, 2200.0);
            let dir = if tx >= sx { 1 } else { -1 };
            let _ = app.emit("busu://walk", dir);
            // Fewer hops on longer walks, so the gait stays even.
            let hops = (distance / (130.0 * px)).round().clamp(1.0, 9.0);
            // The position comes from the clock, not from counting frames, so a
            // slow frame never leaves Busu Busu behind.
            let started = Instant::now();
            loop {
                if !is_current(app, walk) {
                    return;
                }
                let t = (started.elapsed().as_secs_f64() * 1000.0 / ms).min(1.0);
                let e = ease_in_out(t);
                let bounce = (t * hops * std::f64::consts::PI).sin().abs();
                let hop = bounce * (1.0 - t * 0.4) * 6.0 * px;
                desk::place(&w, (sx + (tx - sx) * e, sy + (ty - sy) * e - hop));
                if t >= 1.0 {
                    break;
                }
                thread::sleep(FRAME);
            }
        }
    }
    if is_current(app, walk) {
        perched.store(true, Ordering::SeqCst);
    }
    tell_stance(app, &w);
    let _ = app.emit("busu://walk-finished", ());
}

/* ─── Touch ────────────────────────────────────────────────────────── */

#[tauri::command]
pub fn set_hit_areas(window: WebviewWindow, state: State<'_, AppState>, areas: Vec<[f64; 4]>) {
    let mut solid = state.solid.lock().unwrap();
    solid.insert(window.label().into(), areas);
}

/// The pointer in the window's own css px.
fn pointer_in(app: &AppHandle, w: &WebviewWindow) -> Option<(f64, f64)> {
    let (cursor, at) = (desk::pointer(app)?, desk::position(w)?);
    let px = if cfg!(target_os = "macos") {
        1.0
    } else {
        w.scale_factor().ok()?
    };
    Some(((cursor.0 - at.0) / px, (cursor.1 - at.1) / px))
}

fn contains([x, y, w, h]: [f64; 4], at: (f64, f64)) -> bool {
    desk::Rect { x, y, w, h }.contains(at)
}

/// Which way Busu Busu looks, from -1 to 1 on each axis.
fn gaze_from([x, y, w, h]: [f64; 4], (px, py): (f64, f64)) -> (f64, f64) {
    let look = |d: f64| (d / 320.0).clamp(-1.0, 1.0);
    (look(px - x - w / 2.0), look(py - y - h / 2.0))
}

/// Screens get unplugged, and docks change size. Busu Busu keeps its place.
fn keep_perch(app: &AppHandle, w: &WebviewWindow) {
    if !app.state::<AppState>().perched.load(Ordering::SeqCst) {
        return;
    }
    let (Some(at), Some(to)) = (desk::position(w), home(app)) else {
        return;
    };
    if (at.0 - to.0).hypot(at.1 - to.1) > 2.0 {
        desk::place(w, to);
        tell_stance(app, w);
    }
}

/// Lets clicks through everywhere but Busu Busu and its words, and tells it where
/// the pointer is. A webview hears nothing of the pointer while another app is
/// in front, which is nearly always.
pub fn watch_pointer(app: AppHandle, label: &'static str) {
    thread::spawn(move || {
        let mut last = (f64::MIN, f64::MIN);
        let mut moved = Instant::now();
        let mut checked = Instant::now();
        let mut through = None;
        let mut looked = (f64::MIN, f64::MIN);
        loop {
            thread::sleep(if moved.elapsed() > DOZE_AFTER {
                DOZE
            } else {
                LOOK_AROUND
            });
            let Some(w) = app.get_webview_window(label) else {
                app.state::<AppState>().solid.lock().unwrap().remove(label);
                return;
            };
            // While it is carried the pointer has Busu Busu, wherever it is.
            let carried = app.state::<AppState>().carried.load(Ordering::SeqCst);
            if carried || !w.is_visible().unwrap_or(false) {
                continue;
            }
            if label == LABEL && checked.elapsed() > CHECK_PERCH {
                checked = Instant::now();
                keep_perch(&app, &w);
            }
            let Some(at) = pointer_in(&app, &w) else {
                continue;
            };
            let areas = app
                .state::<AppState>()
                .solid
                .lock()
                .unwrap()
                .get(label)
                .cloned()
                .unwrap_or_default();
            let over = areas.iter().any(|area| contains(*area, at));
            if through != Some(!over) {
                if over {
                    focus::remember(&app);
                }
                if w.set_ignore_cursor_events(!over).is_ok() {
                    through = Some(!over);
                }
                if !over {
                    let _ = app.emit(&format!("busu://pointer/{label}"), None::<(f64, f64)>);
                }
            }
            if at == last {
                continue;
            }
            last = at;
            moved = Instant::now();
            if over {
                let _ = app.emit(&format!("busu://pointer/{label}"), Some(at));
            }
            // Busu Busu itself is always the last thing listed.
            let Some(body) = areas.last() else { continue };
            let gaze = gaze_from(*body, at);
            if (gaze.0 - looked.0).abs() + (gaze.1 - looked.1).abs() > 0.04 {
                looked = gaze;
                let _ = app.emit(&format!("busu://gaze/{label}"), gaze);
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    const SOLID: [f64; 4] = [100.0, 200.0, 150.0, 112.0];

    #[test]
    fn only_the_solid_parts_take_the_pointer() {
        assert!(contains(SOLID, (175.0, 250.0)));
        assert!(!contains(SOLID, (50.0, 250.0)));
        assert!(!contains(SOLID, (175.0, 150.0)));
    }

    #[test]
    fn looks_toward_the_pointer_and_never_past_the_edge() {
        assert_eq!(gaze_from(SOLID, (175.0, 256.0)), (0.0, 0.0));
        assert_eq!(gaze_from(SOLID, (-5000.0, 256.0)).0, -1.0);
        assert!(gaze_from(SOLID, (175.0, 400.0)).1 > 0.0);
    }

    #[test]
    fn walks_start_and_end_at_rest() {
        assert_eq!((ease_in_out(0.0), ease_in_out(1.0)), (0.0, 1.0));
        assert!(ease_in_out(0.02) < 0.001);
    }

    #[test]
    fn the_body_sits_in_the_middle_of_its_window() {
        assert_eq!(BODY_AT.0 * 2.0 + BODY.0, WINDOW.0);
        assert_eq!(within(around((40.0, 70.0), 1.5), 1.5), (40.0, 70.0));
    }
}
