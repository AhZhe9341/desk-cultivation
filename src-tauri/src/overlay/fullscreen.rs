use serde::Serialize;

/// Pure visibility state machine coordinating manual Boss Key hiding and fullscreen auto-hide.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct VisibilityCoordinator {
    boss_hidden: bool,
    auto_hide_fullscreen: bool,
    fullscreen_active: bool,
    last_applied_visible: Option<bool>,
}

/// Event payload emitted to `float-hud` so it can pause rAF (0 fps) and mute audio when hidden.
#[derive(Debug, Clone, Copy, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct OverlayVisibility {
    pub visible: bool,
    pub boss_hidden: bool,
    pub fullscreen_hidden: bool,
}

impl Default for VisibilityCoordinator {
    fn default() -> Self {
        Self {
            boss_hidden: false,
            auto_hide_fullscreen: true,
            fullscreen_active: false,
            last_applied_visible: Some(true),
        }
    }
}

impl VisibilityCoordinator {
    pub fn snapshot(self) -> OverlayVisibility {
        let fullscreen_hidden = self.auto_hide_fullscreen && self.fullscreen_active;
        let visible = !self.boss_hidden && !fullscreen_hidden;
        OverlayVisibility {
            visible,
            boss_hidden: self.boss_hidden,
            fullscreen_hidden,
        }
    }

    pub fn is_auto_hide_fullscreen(self) -> bool {
        self.auto_hide_fullscreen
    }

    pub fn toggle_boss_hidden(&mut self) -> OverlayVisibility {
        self.boss_hidden = !self.boss_hidden;
        let next = self.snapshot();
        self.last_applied_visible = Some(next.visible);
        next
    }

    pub fn set_boss_hidden(&mut self, hidden: bool) -> OverlayVisibility {
        self.boss_hidden = hidden;
        let next = self.snapshot();
        self.last_applied_visible = Some(next.visible);
        next
    }

    pub fn set_auto_hide_fullscreen(&mut self, enabled: bool) -> Option<OverlayVisibility> {
        self.auto_hide_fullscreen = enabled;
        self.take_visibility_transition()
    }

    pub fn update_fullscreen_active(&mut self, active: bool) -> Option<OverlayVisibility> {
        self.fullscreen_active = active;
        self.take_visibility_transition()
    }

    fn take_visibility_transition(&mut self) -> Option<OverlayVisibility> {
        let next = self.snapshot();
        if self.last_applied_visible == Some(next.visible) {
            return None;
        }
        self.last_applied_visible = Some(next.visible);
        Some(next)
    }
}

/// Pure classifier for Windows `QUERY_USER_NOTIFICATION_STATE` values indicating fullscreen / busy.
/// Matches `QUNS_BUSY` (2), `QUNS_RUNNING_D3D_FULL_SCREEN` (3), and `QUNS_PRESENTATION_MODE` (4).
pub fn is_windows_fullscreen_notification_state(state: i32) -> bool {
    matches!(state, 2..=4)
}

#[cfg(target_os = "windows")]
pub fn query_fullscreen_active() -> bool {
    use windows_sys::Win32::UI::Shell::{
        SHQueryUserNotificationState, QUERY_USER_NOTIFICATION_STATE,
    };

    let mut state: QUERY_USER_NOTIFICATION_STATE = 0;
    // SAFETY: `state` is a valid aligned `i32` output pointer owned by this stack frame.
    let hr = unsafe { SHQueryUserNotificationState(&mut state) };
    hr == 0 && is_windows_fullscreen_notification_state(state)
}

#[cfg(not(target_os = "windows"))]
pub fn query_fullscreen_active() -> bool {
    false
}

#[cfg(test)]
mod tests {
    use super::{is_windows_fullscreen_notification_state, VisibilityCoordinator};

    #[test]
    fn boss_key_overrides_fullscreen_exit_and_never_leaks_hud() {
        let mut coord = VisibilityCoordinator::default();
        assert!(coord.snapshot().visible);

        // User hits Boss Key -> hidden.
        let hidden = coord.toggle_boss_hidden();
        assert!(!hidden.visible);
        assert!(hidden.boss_hidden);

        // Fullscreen enters and exits while Boss Key is active -> stays hidden (no transition).
        assert_eq!(coord.update_fullscreen_active(true), None);
        assert_eq!(coord.update_fullscreen_active(false), None);
        assert!(!coord.snapshot().visible);

        // User hits Boss Key again -> visible.
        let shown = coord.toggle_boss_hidden();
        assert!(shown.visible);
        assert!(!shown.boss_hidden);
    }

    #[test]
    fn auto_hides_and_restores_on_fullscreen_transitions_when_enabled() {
        let mut coord = VisibilityCoordinator::default();
        let enter = coord.update_fullscreen_active(true);
        assert!(enter.is_some_and(|v| !v.visible && v.fullscreen_hidden));
        assert_eq!(coord.update_fullscreen_active(true), None);

        // Disabling auto-hide while in fullscreen immediately restores visibility.
        let disabled = coord.set_auto_hide_fullscreen(false);
        assert!(disabled.is_some_and(|v| v.visible && !v.fullscreen_hidden));

        // Re-enabling auto-hide hides again until fullscreen ends.
        let reenabled = coord.set_auto_hide_fullscreen(true);
        assert!(reenabled.is_some_and(|v| !v.visible && v.fullscreen_hidden));

        let exit = coord.update_fullscreen_active(false);
        assert!(exit.is_some_and(|v| v.visible && !v.fullscreen_hidden));
    }

    #[test]
    fn classifies_windows_notification_states_accurately() {
        assert!(!is_windows_fullscreen_notification_state(1)); // QUNS_NOT_PRESENT
        assert!(is_windows_fullscreen_notification_state(2)); // QUNS_BUSY
        assert!(is_windows_fullscreen_notification_state(3)); // QUNS_RUNNING_D3D_FULL_SCREEN
        assert!(is_windows_fullscreen_notification_state(4)); // QUNS_PRESENTATION_MODE
        assert!(!is_windows_fullscreen_notification_state(5)); // QUNS_ACCEPTS_NOTIFICATIONS
        assert!(!is_windows_fullscreen_notification_state(6)); // QUNS_QUIET_TIME
    }
}
