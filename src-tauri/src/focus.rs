//! Good manners with the keyboard: after a word with Busu Busu, the app someone was
//! working in gets its focus back.

use tauri::AppHandle;

#[cfg(target_os = "macos")]
mod mac {
    use objc2_app_kit::{NSApplicationActivationOptions, NSRunningApplication, NSWorkspace};
    use std::sync::atomic::{AtomicI32, Ordering};

    static PREVIOUS: AtomicI32 = AtomicI32::new(0);

    fn frontmost() -> Option<i32> {
        let app = NSWorkspace::sharedWorkspace().frontmostApplication()?;
        Some(app.processIdentifier())
    }

    fn own() -> i32 {
        std::process::id() as i32
    }

    pub fn remember() {
        if let Some(pid) = frontmost().filter(|pid| *pid != own()) {
            PREVIOUS.store(pid, Ordering::SeqCst);
        }
    }

    pub fn give_back() {
        // Someone who has already moved on should not be pulled back.
        if frontmost() != Some(own()) {
            return;
        }
        let pid = PREVIOUS.load(Ordering::SeqCst);
        if let Some(app) = NSRunningApplication::runningApplicationWithProcessIdentifier(pid) {
            app.activateWithOptions(NSApplicationActivationOptions::empty());
        }
    }
}

/// Notes which app is in front, unless it is us.
pub fn remember(app: &AppHandle) {
    #[cfg(target_os = "macos")]
    let _ = app.run_on_main_thread(mac::remember);
    #[cfg(not(target_os = "macos"))]
    let _ = app;
}

pub fn give_back(app: &AppHandle) {
    #[cfg(target_os = "macos")]
    let _ = app.run_on_main_thread(mac::give_back);
    #[cfg(not(target_os = "macos"))]
    let _ = app;
}
