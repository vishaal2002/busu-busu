//! macOS keeps the top of every window below the menu bar. Busu Busu's window is
//! mostly empty, and its top has to be free to go behind the menu bar for Busu Busu
//! itself to sit in a top corner.

use std::{
    mem,
    sync::atomic::{AtomicPtr, Ordering},
};

use objc2::{
    class, ffi, msg_send,
    runtime::{AnyClass, AnyObject, Bool, Imp, Sel},
    sel,
};
use objc2_foundation::NSRect;
use tauri::WebviewWindow;

/// The one window that may go anywhere.
static FREE: AtomicPtr<AnyObject> = AtomicPtr::new(std::ptr::null_mut());

extern "C-unwind" fn constrain(
    this: &AnyObject,
    _: Sel,
    frame: NSRect,
    screen: *mut AnyObject,
) -> NSRect {
    if std::ptr::eq(this, FREE.load(Ordering::SeqCst)) {
        return frame;
    }
    unsafe { msg_send![super(this, class!(NSWindow)), constrainFrameRect: frame, toScreen: screen] }
}

/// Call on the main thread. If the window library ever changes its class, this
/// does nothing and Busu Busu stops just short of the top instead.
pub fn allow(w: &WebviewWindow) {
    let (Some(class), Ok(window)) = (AnyClass::get(c"TaoWindow"), w.ns_window()) else {
        return;
    };
    FREE.store(window.cast(), Ordering::SeqCst);
    let types = c"{CGRect={CGPoint=dd}{CGSize=dd}}@:{CGRect={CGPoint=dd}{CGSize=dd}}@";
    // SAFETY: the function has the signature the selector is declared with, and
    // adding a method the class lacks only overrides the one it inherits.
    let added: Bool = unsafe {
        let imp: Imp = mem::transmute(
            constrain as extern "C-unwind" fn(&AnyObject, Sel, NSRect, *mut AnyObject) -> NSRect,
        );
        ffi::class_addMethod(
            std::ptr::from_ref(class).cast_mut(),
            sel!(constrainFrameRect:toScreen:),
            imp,
            types.as_ptr(),
        )
    };
    if !added.as_bool() {
        eprintln!("Busu Busu has to stay below the menu bar");
    }
}
