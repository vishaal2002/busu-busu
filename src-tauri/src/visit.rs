//! Busu Busu coming over to talk to you.
//!
//! The small window on the desktop never moves for this. A see-through window
//! covers the screen you are at, Busu Busu is drawn in it exactly where the small one
//! stands, the small one goes away, and everything after that is animation.
//! Clicks go through all of it but Busu Busu and its words.

use std::{sync::atomic::Ordering, thread, time::Duration};

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

use crate::{
    clock::Phase,
    companion,
    desk::{self, Screen},
    AppState,
};

const LABEL: &str = "visit";
/// If it has not set off by now something is wrong, and the small one asks.
const PATIENCE: Duration = Duration::from_secs(6);
/// The longest it takes to say goodbye and walk home.
const GOODBYE: Duration = Duration::from_secs(12);
/// Both are on the screen for this long, in the same place, so nothing blinks.
const OVERLAP: Duration = Duration::from_millis(140);
/// The break needs a moment to cover the screen.
const UNTIL_COVERED: Duration = Duration::from_millis(1100);

pub fn window(app: &AppHandle) -> Option<WebviewWindow> {
    app.get_webview_window(LABEL)
}

pub fn is_on(app: &AppHandle) -> bool {
    app.state::<AppState>().visiting.load(Ordering::SeqCst)
}

fn phase(app: &AppHandle) -> Phase {
    app.state::<AppState>().core.lock().unwrap().clock.phase
}

/// Whichever screen you are at is the one to ask on.
fn your_screen(app: &AppHandle) -> Option<Screen> {
    let screens = desk::screens(app);
    desk::screen_at(&screens, desk::pointer(app)?).cloned()
}

fn cover(w: &WebviewWindow, screen: &Screen) {
    let Screen { room, px, .. } = screen;
    let _ = w.set_size(tauri::LogicalSize::new(room.w / px, room.h / px));
    desk::place(w, (room.x, room.y));
}

/// Opens the window with nothing in it, so that Busu Busu can set off without a wait.
/// Not from the main thread: building a window there can deadlock.
pub fn prepare(app: &AppHandle) {
    if window(app).is_some() {
        return;
    }
    let Some(screen) = your_screen(app) else {
        return;
    };
    let opened = WebviewWindowBuilder::new(app, LABEL, WebviewUrl::App("index.html".into()))
        .title("Visit")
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
        .build();
    match opened {
        Ok(w) => {
            let _ = w.set_ignore_cursor_events(true);
            cover(&w, &screen);
            let _ = w.show();
            companion::watch_pointer(app.clone(), LABEL);
        }
        Err(error) => eprintln!("could not open the visit: {error}"),
    }
}

/// Puts an empty window away again, when it turns out nobody is coming.
pub fn call_off(app: &AppHandle) {
    if is_on(app) {
        return;
    }
    if let Some(w) = window(app) {
        let _ = w.destroy();
    }
}

/// Time to ask. The window sets off by itself once it hears.
pub fn ask(app: &AppHandle) {
    let app = app.clone();
    thread::spawn(move || {
        prepare(&app);
        thread::sleep(PATIENCE);
        if phase(&app) != Phase::Asking || is_on(&app) {
            return;
        }
        call_off(&app);
        if let Some(w) = companion::window(&app) {
            let _ = w.show();
        }
        let _ = app.emit("busu://ask-here", ());
    });
}

/// Where Busu Busu sets off from, in css px of the window.
#[derive(Serialize)]
pub struct Start {
    /// The middle of the lower edge of its body.
    x: f64,
    y: f64,
    /// It is not on this screen, so it comes in from the side.
    outside: bool,
}

#[tauri::command]
pub fn start_visit(app: AppHandle) -> Option<Start> {
    let w = window(&app)?;
    let screen = your_screen(&app)?;
    if phase(&app) != Phase::Asking {
        return None;
    }
    // You may have gone to another screen since the window was made.
    let at = desk::position(&w)?;
    if (at.0 - screen.room.x).hypot(at.1 - screen.room.y) > 2.0 {
        cover(&w, &screen);
    }
    app.state::<AppState>()
        .visiting
        .store(true, Ordering::SeqCst);
    let Screen { room, px, .. } = &screen;
    let stands = companion::stands_at(&app);
    let here = stands
        .as_ref()
        .filter(|(on, _)| on.all == screen.all && !companion::is_hidden(&app));
    Some(match (here, stands.as_ref()) {
        (Some((_, foot)), _) => Start {
            x: (foot.0 - room.x) / px,
            y: (foot.1 - room.y) / px,
            outside: false,
        },
        (None, somewhere) => {
            let right = somewhere.is_none_or(|(_, foot)| foot.0 > room.x + room.w / 2.0);
            Start {
                x: if right { room.w / px } else { 0.0 },
                y: room.h / px,
                outside: true,
            }
        }
    })
}

/// The big one is drawn. The small one can go.
#[tauri::command]
pub fn visit_began(app: AppHandle) {
    if let Some(w) = companion::window(&app).filter(|_| is_on(&app)) {
        let _ = w.hide();
    }
}

#[tauri::command(async)]
pub fn end_visit(app: AppHandle) {
    if is_on(&app) {
        if phase(&app) != Phase::OnBreak {
            companion::come_back(&app);
            thread::sleep(OVERLAP);
        }
        app.state::<AppState>()
            .visiting
            .store(false, Ordering::SeqCst);
    }
    call_off(&app);
    // Asked again while it was on its way home.
    if phase(&app) == Phase::Asking {
        ask(&app);
    }
}

/// It has its answer and will leave by itself. This is for if it does not.
pub fn see_off(app: &AppHandle) {
    if !is_on(app) {
        return;
    }
    let app = app.clone();
    thread::spawn(move || {
        thread::sleep(GOODBYE);
        if is_on(&app) && phase(&app) != Phase::Asking {
            end_visit(app);
        }
    });
}

/// The break is on its way up, over everything.
pub fn give_way(app: &AppHandle) {
    let app = app.clone();
    thread::spawn(move || {
        thread::sleep(UNTIL_COVERED);
        end_visit(app);
    });
}
