//! The desktop as Busu Busu sees it: which screens there are, how much room each one
//! has, and where on it a small creature can stand.
//!
//! Everything here is in "desk units", the ones windows are placed in: points on
//! macOS, pixels everywhere else.

use serde::{Deserialize, Serialize};
use tauri::{
    AppHandle, LogicalPosition, Monitor, PhysicalPosition, PhysicalRect, Position, WebviewWindow,
};

/// Clear space between Busu Busu and the edge of the screen, in css px.
const MARGIN: f64 = 16.0;
/// Put down this close to an edge, Busu Busu goes all the way.
const SNAP: f64 = 34.0;

const POINTS: bool = cfg!(target_os = "macos");

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Rect {
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
}

impl Rect {
    pub fn contains(&self, (px, py): (f64, f64)) -> bool {
        px >= self.x && px <= self.x + self.w && py >= self.y && py <= self.y + self.h
    }

    fn distance(&self, (px, py): (f64, f64)) -> f64 {
        let dx = (self.x - px).max(px - self.x - self.w).max(0.0);
        let dy = (self.y - py).max(py - self.y - self.h).max(0.0);
        dx.hypot(dy)
    }
}

/// Where Busu Busu lives when it is not busy.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Perch {
    /// 0 is the left edge, 1 the right. Kept as a share of the screen, so it
    /// still makes sense on another one.
    pub x: f64,
    /// 0 is the top edge, 1 the bottom.
    pub y: f64,
    /// The screen it was put on. Without it, the main one.
    pub screen: Option<String>,
    /// Out of sight, and only turns up to ask for a break.
    pub hidden: bool,
}

impl Default for Perch {
    fn default() -> Self {
        Self {
            x: 1.0,
            y: 1.0,
            screen: None,
            hidden: false,
        }
    }
}

#[derive(Debug, Clone)]
pub struct Screen {
    pub name: Option<String>,
    pub all: Rect,
    /// Without the menu bar and the dock.
    pub room: Rect,
    /// One css px, in desk units.
    pub px: f64,
}

impl From<&Monitor> for Screen {
    fn from(m: &Monitor) -> Self {
        let scale = m.scale_factor();
        let unit = if POINTS { scale } else { 1.0 };
        let PhysicalRect { position, size } = m.work_area();
        let rect = |x: i32, y: i32, w: u32, h: u32| Rect {
            x: f64::from(x) / unit,
            y: f64::from(y) / unit,
            w: f64::from(w) / unit,
            h: f64::from(h) / unit,
        };
        Self {
            name: m.name().cloned(),
            all: rect(
                m.position().x,
                m.position().y,
                m.size().width,
                m.size().height,
            ),
            room: rect(position.x, position.y, size.width, size.height),
            px: if POINTS { 1.0 } else { scale },
        }
    }
}

impl Screen {
    /// Where the top left of a body this size may be.
    fn range(&self, (w, h): (f64, f64)) -> Rect {
        let (room, px) = (self.room, self.px);
        Rect {
            x: room.x + MARGIN * px,
            y: room.y + MARGIN * px,
            w: (room.w - (w + 2.0 * MARGIN) * px).max(0.0),
            h: (room.h - (h + 2.0 * MARGIN) * px).max(0.0),
        }
    }

    pub fn stand(&self, perch: &Perch, body: (f64, f64)) -> (f64, f64) {
        let range = self.range(body);
        (
            range.x + range.w * perch.x.clamp(0.0, 1.0),
            range.y + range.h * perch.y.clamp(0.0, 1.0),
        )
    }

    /// The share of the way across and down that a body at this point has come.
    pub fn share(&self, (x, y): (f64, f64), body: (f64, f64)) -> (f64, f64) {
        let range = self.range(body);
        let along = |at: f64, from: f64, room: f64| {
            let snap = SNAP * self.px;
            if room <= 0.0 || at - from < snap {
                0.0
            } else if from + room - at < snap {
                1.0
            } else {
                (at - from) / room
            }
        };
        (along(x, range.x, range.w), along(y, range.y, range.h))
    }
}

pub fn screens(app: &AppHandle) -> Vec<Screen> {
    let all = app.available_monitors().unwrap_or_default();
    all.iter().map(Screen::from).collect()
}

/// The screen a point is on, or the nearest one.
pub fn screen_at(screens: &[Screen], at: (f64, f64)) -> Option<&Screen> {
    screens
        .iter()
        .min_by(|a, b| a.all.distance(at).total_cmp(&b.all.distance(at)))
}

/// The screen Busu Busu was put on, or the main one if that has been unplugged.
pub fn home_screen(app: &AppHandle, perch: &Perch) -> Option<Screen> {
    let kept = perch.screen.as_ref().and_then(|name| {
        screens(app)
            .into_iter()
            .find(|s| s.name.as_ref() == Some(name))
    });
    kept.or_else(|| Some(Screen::from(&app.primary_monitor().ok().flatten()?)))
        .or_else(|| screens(app).into_iter().next())
}

/* ─── Windows and the pointer ──────────────────────────────────────── */

pub fn position(w: &WebviewWindow) -> Option<(f64, f64)> {
    let at = w.outer_position().ok()?;
    let unit = if POINTS { w.scale_factor().ok()? } else { 1.0 };
    Some((f64::from(at.x) / unit, f64::from(at.y) / unit))
}

pub fn place(w: &WebviewWindow, (x, y): (f64, f64)) {
    let at: Position = if POINTS {
        LogicalPosition::new(x, y).into()
    } else {
        PhysicalPosition::new(x.round() as i32, y.round() as i32).into()
    };
    let _ = w.set_position(at);
}

pub fn pointer(app: &AppHandle) -> Option<(f64, f64)> {
    let at = app.cursor_position().ok()?;
    // macOS reports the pointer in units of the main screen.
    let unit = if POINTS {
        app.primary_monitor().ok().flatten()?.scale_factor()
    } else {
        1.0
    };
    Some((at.x / unit, at.y / unit))
}

#[cfg(test)]
mod tests {
    use super::*;

    const BODY: (f64, f64) = (150.0, 218.0);

    fn screen(x: f64, px: f64) -> Screen {
        Screen {
            name: None,
            all: Rect {
                x,
                y: 0.0,
                w: 1440.0 * px,
                h: 900.0 * px,
            },
            room: Rect {
                x,
                y: 25.0 * px,
                w: 1440.0 * px,
                h: 800.0 * px,
            },
            px,
        }
    }

    fn perch(x: f64, y: f64) -> Perch {
        Perch {
            x,
            y,
            ..Perch::default()
        }
    }

    #[test]
    fn corners_stay_clear_of_the_menu_bar_and_the_dock() {
        let s = screen(0.0, 1.0);
        assert_eq!(s.stand(&perch(0.0, 0.0), BODY), (16.0, 41.0));
        assert_eq!(
            s.stand(&perch(1.0, 1.0), BODY),
            (1440.0 - 16.0 - 150.0, 825.0 - 16.0 - 218.0)
        );
    }

    #[test]
    fn a_place_survives_being_written_down_and_read_back() {
        for px in [1.0, 1.5] {
            let s = screen(-1440.0, px);
            let at = s.stand(&perch(0.3, 0.6), BODY);
            let (x, y) = s.share(at, BODY);
            assert!((x - 0.3).abs() < 1e-9 && (y - 0.6).abs() < 1e-9);
        }
    }

    #[test]
    fn close_to_an_edge_means_on_it() {
        let s = screen(0.0, 1.0);
        assert_eq!(s.share((40.0, 5000.0), BODY), (0.0, 1.0));
        assert_eq!(s.share((-900.0, 60.0), BODY), (0.0, 0.0));
    }

    #[test]
    fn a_screen_smaller_than_busu_still_has_a_place() {
        let mut s = screen(0.0, 1.0);
        s.room = Rect {
            w: 100.0,
            h: 100.0,
            ..s.room
        };
        let (x, y) = s.share((50.0, 50.0), BODY);
        assert_eq!((x, y), (0.0, 0.0));
        assert_eq!(s.stand(&perch(1.0, 1.0), BODY), (16.0, 41.0));
    }

    #[test]
    fn finds_the_screen_under_a_point_or_the_nearest() {
        let all = [screen(0.0, 1.0), screen(1440.0, 1.0)];
        let x_of = |at| screen_at(&all, at).map(|s| s.all.x);
        assert_eq!(x_of((1500.0, 10.0)), Some(1440.0));
        assert_eq!(x_of((-300.0, 5000.0)), Some(0.0));
    }

    #[test]
    fn an_older_or_partial_file_still_loads() {
        let p: Perch = serde_json::from_str(r#"{ "x": 0.2 }"#).unwrap();
        assert_eq!((p.x, p.y, p.hidden), (0.2, 1.0, false));
    }
}
