pub mod aggregator;
#[cfg(target_os = "macos")]
mod macos_tap;
#[cfg(target_os = "windows")]
mod win_raw_input;

use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager};

use crate::{HUD_WINDOW_LABEL, PANEL_WINDOW_LABEL};
use aggregator::PulseAggregator;

pub const EVENT_INPUT_PULSE_BATCH: &str = "input-pulse://batch";
pub const EVENT_INPUT_PULSE_STATUS: &str = "input-pulse://status";

/// Batch flush cadence within the 120-200ms specification range.
const EMIT_INTERVAL: Duration = Duration::from_millis(150);

#[derive(Debug, Clone, Copy, Serialize, PartialEq, Eq)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum ListenerState {
    Active,
    PermissionRequired,
    Degraded,
    Paused,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ListenerStatus {
    pub state: ListenerState,
    pub platform: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reason: Option<String>,
}

pub fn current_platform() -> &'static str {
    if cfg!(target_os = "windows") {
        "windows"
    } else if cfg!(target_os = "macos") {
        "macos"
    } else if cfg!(target_os = "linux") {
        "linux"
    } else {
        "unknown"
    }
}

impl ListenerStatus {
    pub fn active() -> Self {
        Self {
            state: ListenerState::Active,
            platform: current_platform(),
            reason: None,
        }
    }

    pub fn degraded(reason: impl Into<String>) -> Self {
        Self {
            state: ListenerState::Degraded,
            platform: current_platform(),
            reason: Some(reason.into()),
        }
    }

    pub fn permission_required(reason: impl Into<String>) -> Self {
        Self {
            state: ListenerState::PermissionRequired,
            platform: current_platform(),
            reason: Some(reason.into()),
        }
    }

    pub fn paused() -> Self {
        Self {
            state: ListenerState::Paused,
            platform: current_platform(),
            reason: None,
        }
    }
}

#[derive(Debug)]
struct StatusPair {
    current: ListenerStatus,
    backend: ListenerStatus,
}

#[derive(Debug)]
pub struct InputPulseState {
    aggregator: Arc<PulseAggregator>,
    statuses: Mutex<StatusPair>,
}

impl Default for InputPulseState {
    fn default() -> Self {
        Self::new()
    }
}

impl InputPulseState {
    pub fn new() -> Self {
        let initial = ListenerStatus::degraded("initializing read-only input listener");
        Self {
            aggregator: Arc::new(PulseAggregator::new()),
            statuses: Mutex::new(StatusPair {
                current: initial.clone(),
                backend: initial,
            }),
        }
    }

    pub fn aggregator(&self) -> Arc<PulseAggregator> {
        Arc::clone(&self.aggregator)
    }

    pub fn status(&self) -> ListenerStatus {
        self.statuses
            .lock()
            .map(|guard| guard.current.clone())
            .unwrap_or_else(|_| ListenerStatus::degraded("listener status lock poisoned"))
    }

    /// Update the underlying OS listener status while honoring manual pause state.
    pub fn set_backend_status(&self, backend_status: ListenerStatus) -> ListenerStatus {
        let Ok(mut guard) = self.statuses.lock() else {
            return ListenerStatus::degraded("listener status lock poisoned");
        };
        guard.backend = backend_status;
        if !self.aggregator.is_paused() {
            guard.current = guard.backend.clone();
        }
        guard.current.clone()
    }

    pub fn set_paused(&self, paused: bool) -> ListenerStatus {
        self.aggregator.set_paused(paused);
        let Ok(mut guard) = self.statuses.lock() else {
            return ListenerStatus::degraded("listener status lock poisoned");
        };
        guard.current = if paused {
            ListenerStatus::paused()
        } else {
            guard.backend.clone()
        };
        guard.current.clone()
    }

    pub fn toggle_paused(&self) -> ListenerStatus {
        let next = !self.aggregator.is_paused();
        self.set_paused(next)
    }
}

fn unix_now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| u64::try_from(d.as_millis()).unwrap_or(u64::MAX))
        .unwrap_or(0)
}

pub fn emit_status_to_windows(app: &AppHandle, status: &ListenerStatus) {
    let _ = app.emit_to(HUD_WINDOW_LABEL, EVENT_INPUT_PULSE_STATUS, status);
    let _ = app.emit_to(PANEL_WINDOW_LABEL, EVENT_INPUT_PULSE_STATUS, status);
}

pub fn toggle_listener_paused(app: &AppHandle) -> ListenerStatus {
    let status = app.state::<InputPulseState>().toggle_paused();
    emit_status_to_windows(app, &status);
    status
}

pub fn init_input_pulse(app: &tauri::App) -> tauri::Result<()> {
    let app_handle = app.handle().clone();
    let aggregator = app.state::<InputPulseState>().aggregator();

    #[cfg(target_os = "windows")]
    win_raw_input::start(app_handle.clone(), Arc::clone(&aggregator));

    #[cfg(target_os = "macos")]
    macos_tap::start(app_handle.clone(), Arc::clone(&aggregator));

    #[cfg(not(any(target_os = "windows", target_os = "macos")))]
    {
        let status = app
            .state::<InputPulseState>()
            .set_backend_status(ListenerStatus::degraded("unsupported OS for global input"));
        emit_status_to_windows(&app_handle, &status);
    }

    let _ = thread::Builder::new()
        .name("input-pulse-emitter".to_string())
        .spawn(move || loop {
            thread::sleep(EMIT_INTERVAL);
            if app_handle.get_webview_window(HUD_WINDOW_LABEL).is_none() {
                break;
            }
            if let Some(batch) = aggregator.drain_batch(unix_now_ms()) {
                let _ = app_handle.emit_to(HUD_WINDOW_LABEL, EVENT_INPUT_PULSE_BATCH, batch);
            }
        });
    Ok(())
}

#[tauri::command]
pub fn get_listener_status(app: AppHandle) -> ListenerStatus {
    app.state::<InputPulseState>().status()
}

#[tauri::command]
pub fn set_listener_paused(app: AppHandle, paused: bool) -> ListenerStatus {
    let status = app.state::<InputPulseState>().set_paused(paused);
    emit_status_to_windows(&app, &status);
    status
}

#[tauri::command]
pub fn request_input_permission(app: AppHandle) -> ListenerStatus {
    #[cfg(target_os = "macos")]
    {
        macos_tap::request_permission(&app)
    }
    #[cfg(not(target_os = "macos"))]
    {
        let status = app.state::<InputPulseState>().status();
        emit_status_to_windows(&app, &status);
        status
    }
}

#[cfg(test)]
mod tests {
    use super::{InputPulseState, ListenerState, ListenerStatus};

    #[test]
    fn pause_and_resume_preserve_underlying_backend_status() {
        let state = InputPulseState::new();
        assert_eq!(state.status().state, ListenerState::Degraded);

        let paused = state.set_paused(true);
        assert_eq!(paused.state, ListenerState::Paused);
        assert_eq!(paused.reason, None);

        let still_paused = state.set_backend_status(ListenerStatus::active());
        assert_eq!(still_paused.state, ListenerState::Paused);

        let resumed = state.toggle_paused();
        assert_eq!(resumed.state, ListenerState::Active);
        assert_eq!(resumed.reason, None);
    }

    #[test]
    fn serializes_listener_status_matching_ts_contract() {
        let active = serde_json::to_value(ListenerStatus::active()).expect("serialize active");
        let active_obj = active.as_object().expect("active JSON object");
        assert_eq!(
            active_obj.get("state").and_then(|v| v.as_str()),
            Some("ACTIVE")
        );
        assert!(active_obj.get("reason").is_none());

        let perm = serde_json::to_value(ListenerStatus::permission_required("grant access"))
            .expect("serialize permission");
        let perm_obj = perm.as_object().expect("permission JSON object");
        assert_eq!(
            perm_obj.get("state").and_then(|v| v.as_str()),
            Some("PERMISSION_REQUIRED")
        );
        assert_eq!(
            perm_obj.get("reason").and_then(|v| v.as_str()),
            Some("grant access")
        );
    }
}
