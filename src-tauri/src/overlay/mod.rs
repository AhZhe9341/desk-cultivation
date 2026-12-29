pub mod fullscreen;
pub mod hitbox;
pub mod placement;
pub mod shortcut;
pub mod tray;

use std::sync::Mutex;
use std::thread;
use std::time::{Duration, Instant};

use serde::Serialize;
use tauri::{
    AppHandle, Emitter, Manager, Monitor, PhysicalPosition, Runtime, WebviewWindow, WindowEvent,
};

use crate::{HUD_WINDOW_LABEL, PANEL_WINDOW_LABEL};
use fullscreen::{query_fullscreen_active, OverlayVisibility, VisibilityCoordinator};
use hitbox::{HitboxController, HitboxDecisionInput, LogicalRect, PhysicalPoint};
use placement::{
    anchor_panel_to_hud, default_hud_dock_position, settle_hud_position, WindowRect, WorkAreaRect,
};
use shortcut::BossShortcutState;

pub const EVENT_OVERLAY_VISIBILITY: &str = "overlay://visibility";
pub const EVENT_OVERLAY_PANEL_VISIBILITY: &str = "overlay://panel-visibility";
pub const EVENT_OVERLAY_CYCLE_DISGUISE: &str = "overlay://cycle-disguise";

const POLL_ACTIVE_INTERVAL: Duration = Duration::from_millis(50);
const POLL_IDLE_INTERVAL: Duration = Duration::from_millis(250);
const FULLSCREEN_POLL_INTERVAL: Duration = Duration::from_millis(1000);
const DRAG_MOVE_GRACE: Duration = Duration::from_millis(260);

#[derive(Debug, Clone, Copy, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct PanelVisibility {
    pub visible: bool,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct OverlayStatus {
    pub visible: bool,
    pub boss_hidden: bool,
    pub fullscreen_hidden: bool,
    pub auto_hide_fullscreen: bool,
    pub click_through_locked: bool,
    pub boss_shortcut: String,
}

#[derive(Debug, Default)]
struct HitboxRuntime {
    hitboxes: Vec<LogicalRect>,
    is_click_through_locked: bool,
    drag_grace_until: Option<Instant>,
    needs_position_settle: bool,
    last_programmatic_pos: Option<(i32, i32)>,
    controller: HitboxController,
    visibility: VisibilityCoordinator,
}

#[derive(Debug, Default)]
pub struct OverlayState {
    runtime: Mutex<HitboxRuntime>,
}

fn monitor_work_area(monitor: &Monitor) -> WorkAreaRect {
    let rect = monitor.work_area();
    WorkAreaRect {
        x: rect.position.x,
        y: rect.position.y,
        width: i32::try_from(rect.size.width).unwrap_or(i32::MAX),
        height: i32::try_from(rect.size.height).unwrap_or(i32::MAX),
    }
}

fn resolve_window_monitor(win: &WebviewWindow) -> Option<Monitor> {
    win.current_monitor()
        .ok()
        .flatten()
        .or_else(|| win.primary_monitor().ok().flatten())
}

fn read_window_rect(win: &WebviewWindow) -> Option<WindowRect> {
    let pos = win.outer_position().ok()?;
    let size = win.outer_size().ok()?;
    Some(WindowRect {
        x: pos.x,
        y: pos.y,
        width: i32::try_from(size.width).unwrap_or(i32::MAX),
        height: i32::try_from(size.height).unwrap_or(i32::MAX),
    })
}

fn apply_visibility_to_windows<R: Runtime>(app: &AppHandle<R>, vis: OverlayVisibility) {
    if let Some(hud) = app.get_webview_window(HUD_WINDOW_LABEL) {
        if vis.visible {
            let _ = hud.show();
        } else {
            let _ = hud.hide();
        }
    }
    if !vis.visible {
        if let Some(panel) = app.get_webview_window(PANEL_WINDOW_LABEL) {
            let _ = panel.hide();
        }
    }
    let _ = app.emit_to(HUD_WINDOW_LABEL, EVENT_OVERLAY_VISIBILITY, vis);
}

impl OverlayState {
    pub fn mark_hud_moved(&self, pos: (i32, i32)) {
        if let Ok(mut guard) = self.runtime.lock() {
            if guard.last_programmatic_pos == Some(pos) {
                guard.last_programmatic_pos = None;
                return;
            }
            guard.drag_grace_until = Some(Instant::now() + DRAG_MOVE_GRACE);
            guard.needs_position_settle = true;
        }
    }

    pub fn record_programmatic_move(&self, pos: (i32, i32)) {
        if let Ok(mut guard) = self.runtime.lock() {
            guard.last_programmatic_pos = Some(pos);
            guard.needs_position_settle = false;
            guard.drag_grace_until = None;
        }
    }

    pub fn set_hitboxes(&self, rects: Vec<LogicalRect>) -> Result<(), String> {
        if let Some(invalid) = rects.iter().find(|r| !r.is_valid()) {
            return Err(format!("invalid hitbox rectangle: {invalid:?}"));
        }
        let mut guard = self
            .runtime
            .lock()
            .map_err(|_| "overlay runtime mutex poisoned".to_string())?;
        guard.hitboxes = rects;
        Ok(())
    }

    pub fn set_click_through_locked(&self, locked: bool) -> Result<bool, String> {
        let mut guard = self
            .runtime
            .lock()
            .map_err(|_| "overlay runtime mutex poisoned".to_string())?;
        guard.is_click_through_locked = locked;
        Ok(locked)
    }

    fn is_locked(&self) -> bool {
        self.runtime
            .lock()
            .map(|guard| guard.is_click_through_locked)
            .unwrap_or(false)
    }

    fn status(&self, boss_shortcut: String) -> OverlayStatus {
        let Ok(guard) = self.runtime.lock() else {
            return OverlayStatus {
                visible: true,
                boss_hidden: false,
                fullscreen_hidden: false,
                auto_hide_fullscreen: true,
                click_through_locked: false,
                boss_shortcut,
            };
        };
        let vis = guard.visibility.snapshot();
        OverlayStatus {
            visible: vis.visible,
            boss_hidden: vis.boss_hidden,
            fullscreen_hidden: vis.fullscreen_hidden,
            auto_hide_fullscreen: guard.visibility.is_auto_hide_fullscreen(),
            click_through_locked: guard.is_click_through_locked,
            boss_shortcut,
        }
    }

    fn settle_if_needed(&self, hud: &WebviewWindow) {
        let should_settle = {
            let Ok(mut guard) = self.runtime.lock() else {
                return;
            };
            let now = Instant::now();
            let still_dragging = guard
                .drag_grace_until
                .is_some_and(|deadline| now < deadline);
            if still_dragging || !guard.needs_position_settle {
                false
            } else {
                guard.needs_position_settle = false;
                guard.drag_grace_until = None;
                true
            }
        };

        if !should_settle {
            return;
        }

        let Some(hud_rect) = read_window_rect(hud) else {
            return;
        };
        let Some(monitor) = resolve_window_monitor(hud) else {
            return;
        };
        let wa = monitor_work_area(&monitor);
        let scale = monitor.scale_factor();
        let target = settle_hud_position(
            (hud_rect.x, hud_rect.y),
            (hud_rect.width, hud_rect.height),
            wa,
            scale,
        );
        if target != (hud_rect.x, hud_rect.y) {
            self.record_programmatic_move(target);
            let _ = hud.set_position(PhysicalPosition::new(target.0, target.1));
        }
    }

    fn evaluate_and_apply(&self, hud: &WebviewWindow) {
        self.settle_if_needed(hud);

        let Ok(origin_phys) = hud.inner_position() else {
            return;
        };
        let Ok(scale_factor) = hud.scale_factor() else {
            return;
        };
        // Cursor coordinates are used strictly in-memory for hit testing and discarded immediately.
        let cursor = hud
            .cursor_position()
            .ok()
            .map(|p| PhysicalPoint { x: p.x, y: p.y });
        let window_origin = PhysicalPoint {
            x: f64::from(origin_phys.x),
            y: f64::from(origin_phys.y),
        };

        let transition = {
            let Ok(mut guard) = self.runtime.lock() else {
                return;
            };
            let now = Instant::now();
            let is_dragging = guard
                .drag_grace_until
                .is_some_and(|deadline| now < deadline);
            if !is_dragging {
                guard.drag_grace_until = None;
            }
            let hitboxes = guard.hitboxes.clone();
            let is_click_through_locked = guard.is_click_through_locked;
            guard.controller.evaluate(HitboxDecisionInput {
                cursor,
                window_origin,
                scale_factor,
                hitboxes: &hitboxes,
                is_dragging,
                is_click_through_locked,
            })
        };

        if let Some(ignore) = transition {
            let _ = hud.set_ignore_cursor_events(ignore);
        }
    }
}

pub fn toggle_boss_hide<R: Runtime>(app: &AppHandle<R>) -> OverlayVisibility {
    let vis = app
        .state::<OverlayState>()
        .runtime
        .lock()
        .map(|mut guard| guard.visibility.toggle_boss_hidden())
        .unwrap_or(OverlayVisibility {
            visible: true,
            boss_hidden: false,
            fullscreen_hidden: false,
        });
    apply_visibility_to_windows(app, vis);
    vis
}

pub fn set_boss_hide<R: Runtime>(app: &AppHandle<R>, hidden: bool) -> OverlayVisibility {
    let vis = app
        .state::<OverlayState>()
        .runtime
        .lock()
        .map(|mut guard| guard.visibility.set_boss_hidden(hidden))
        .unwrap_or(OverlayVisibility {
            visible: !hidden,
            boss_hidden: hidden,
            fullscreen_hidden: false,
        });
    apply_visibility_to_windows(app, vis);
    vis
}

/// Called by single-instance plugin when user launches a second copy of the app.
pub fn reveal_hud_from_single_instance<R: Runtime>(app: &AppHandle<R>) {
    let vis = set_boss_hide(app, false);
    if vis.visible {
        if let Some(hud) = app.get_webview_window(HUD_WINDOW_LABEL) {
            let _ = hud.set_focus();
        }
    }
}

pub fn emit_cycle_disguise<R: Runtime>(app: &AppHandle<R>) {
    let _ = app.emit_to(HUD_WINDOW_LABEL, EVENT_OVERLAY_CYCLE_DISGUISE, ());
}

pub fn resolve_next_visibility(currently_visible: bool, requested: Option<bool>) -> bool {
    requested.unwrap_or(!currently_visible)
}

pub fn dock_hud_to_default_corner(app: &AppHandle, hud: &WebviewWindow) {
    let Some(monitor) = hud
        .primary_monitor()
        .ok()
        .flatten()
        .or_else(|| resolve_window_monitor(hud))
    else {
        return;
    };
    let Some(hud_rect) = read_window_rect(hud) else {
        return;
    };
    let wa = monitor_work_area(&monitor);
    let target = default_hud_dock_position(
        wa,
        (hud_rect.width, hud_rect.height),
        monitor.scale_factor(),
    );
    app.state::<OverlayState>().record_programmatic_move(target);
    let _ = hud.set_position(PhysicalPosition::new(target.0, target.1));
}

fn position_panel_near_hud(app: &AppHandle, panel: &WebviewWindow) {
    let Some(hud) = app.get_webview_window(HUD_WINDOW_LABEL) else {
        return;
    };
    let Some(hud_rect) = read_window_rect(&hud) else {
        return;
    };
    let Some(panel_rect) = read_window_rect(panel) else {
        return;
    };
    let Some(monitor) = resolve_window_monitor(&hud) else {
        return;
    };
    let wa = monitor_work_area(&monitor);
    let target = anchor_panel_to_hud(
        hud_rect,
        (panel_rect.width, panel_rect.height),
        wa,
        monitor.scale_factor(),
    );
    let _ = panel.set_position(PhysicalPosition::new(target.0, target.1));
}

pub fn init_hud_overlay(app: &tauri::App) -> tauri::Result<()> {
    let app_handle = app.handle().clone();
    if let Some(hud) = app.get_webview_window(HUD_WINDOW_LABEL) {
        dock_hud_to_default_corner(&app_handle, &hud);
        let move_handle = app_handle.clone();
        hud.on_window_event(move |event| {
            if let WindowEvent::Moved(pos) = event {
                move_handle
                    .state::<OverlayState>()
                    .mark_hud_moved((pos.x, pos.y));
            }
        });
    }
    spawn_overlay_loop(app_handle);
    Ok(())
}

fn spawn_overlay_loop(app: AppHandle) {
    let _ = thread::Builder::new()
        .name("hud-overlay-poller".to_string())
        .spawn(move || {
            let mut last_fullscreen_check = Instant::now();
            loop {
                let Some(hud) = app.get_webview_window(HUD_WINDOW_LABEL) else {
                    break;
                };
                let state = app.state::<OverlayState>();

                if last_fullscreen_check.elapsed() >= FULLSCREEN_POLL_INTERVAL {
                    last_fullscreen_check = Instant::now();
                    let active = query_fullscreen_active();
                    let transition =
                        state.runtime.lock().ok().and_then(|mut guard| {
                            guard.visibility.update_fullscreen_active(active)
                        });
                    if let Some(vis) = transition {
                        apply_visibility_to_windows(&app, vis);
                    }
                }

                let is_visible = hud.is_visible().unwrap_or(false);
                if !is_visible {
                    thread::sleep(POLL_IDLE_INTERVAL);
                    continue;
                }

                state.evaluate_and_apply(&hud);
                let sleep_for = if state.is_locked() {
                    POLL_IDLE_INTERVAL
                } else {
                    POLL_ACTIVE_INTERVAL
                };
                thread::sleep(sleep_for);
            }
        });
}

#[tauri::command]
pub fn set_hud_hitboxes(app: AppHandle, rects: Vec<LogicalRect>) -> Result<(), String> {
    let state = app.state::<OverlayState>();
    state.set_hitboxes(rects)?;
    if let Some(hud) = app.get_webview_window(HUD_WINDOW_LABEL) {
        if hud.is_visible().unwrap_or(false) {
            state.evaluate_and_apply(&hud);
        }
    }
    Ok(())
}

#[tauri::command]
pub fn set_click_through_locked(app: AppHandle, locked: bool) -> Result<bool, String> {
    let state = app.state::<OverlayState>();
    let updated = state.set_click_through_locked(locked)?;
    if let Some(hud) = app.get_webview_window(HUD_WINDOW_LABEL) {
        if hud.is_visible().unwrap_or(false) {
            state.evaluate_and_apply(&hud);
        }
    }
    Ok(updated)
}

#[tauri::command]
pub fn set_auto_hide_fullscreen(app: AppHandle, enabled: bool) -> OverlayVisibility {
    let state = app.state::<OverlayState>();
    let (transition, snapshot) = state
        .runtime
        .lock()
        .map(|mut guard| {
            let tr = guard.visibility.set_auto_hide_fullscreen(enabled);
            (tr, guard.visibility.snapshot())
        })
        .unwrap_or((
            None,
            OverlayVisibility {
                visible: true,
                boss_hidden: false,
                fullscreen_hidden: false,
            },
        ));
    if let Some(vis) = transition {
        apply_visibility_to_windows(&app, vis);
    }
    snapshot
}

#[tauri::command]
pub fn get_overlay_status(app: AppHandle) -> OverlayStatus {
    let shortcut = app.state::<BossShortcutState>().current();
    app.state::<OverlayState>().status(shortcut)
}

#[tauri::command]
pub fn reset_hud_position(app: AppHandle) -> Result<(), String> {
    let hud = app
        .get_webview_window(HUD_WINDOW_LABEL)
        .ok_or_else(|| format!("window '{HUD_WINDOW_LABEL}' not found"))?;
    dock_hud_to_default_corner(&app, &hud);
    Ok(())
}

#[tauri::command]
pub fn toggle_cave_panel(app: AppHandle, show: Option<bool>) -> Result<PanelVisibility, String> {
    let panel = app
        .get_webview_window(PANEL_WINDOW_LABEL)
        .ok_or_else(|| format!("window '{PANEL_WINDOW_LABEL}' not found"))?;
    let current = panel.is_visible().map_err(|err| err.to_string())?;
    let next = resolve_next_visibility(current, show);

    if next {
        position_panel_near_hud(&app, &panel);
        panel.show().map_err(|err| err.to_string())?;
        let _ = panel.set_focus();
    } else {
        panel.hide().map_err(|err| err.to_string())?;
    }

    let payload = PanelVisibility { visible: next };
    let _ = app.emit_to(HUD_WINDOW_LABEL, EVENT_OVERLAY_PANEL_VISIBILITY, payload);
    Ok(payload)
}

#[cfg(test)]
mod tests {
    use super::resolve_next_visibility;

    #[test]
    fn resolves_toggle_and_explicit_panel_visibility() {
        assert!(resolve_next_visibility(false, None));
        assert!(!resolve_next_visibility(true, None));
        assert!(resolve_next_visibility(false, Some(true)));
        assert!(resolve_next_visibility(true, Some(true)));
        assert!(!resolve_next_visibility(true, Some(false)));
        assert!(!resolve_next_visibility(false, Some(false)));
    }
}
