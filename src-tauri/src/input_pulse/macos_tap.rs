use std::sync::Arc;

use tauri::{AppHandle, Manager};

use super::aggregator::PulseAggregator;
use super::{emit_status_to_windows, InputPulseState, ListenerStatus};

#[link(name = "CoreGraphics", kind = "framework")]
extern "C" {
    fn CGPreflightListenEventAccess() -> bool;
    fn CGRequestListenEventAccess() -> bool;
}

fn current_permission_status() -> ListenerStatus {
    // SAFETY: parameterless Apple CoreGraphics query returning a plain bool.
    let granted = unsafe { CGPreflightListenEventAccess() };
    if granted {
        ListenerStatus::degraded("macOS CGEventTap listener pending macOS validation")
    } else {
        ListenerStatus::permission_required("请在 系统设置 → 隐私与安全性 → 输入监控 中授权")
    }
}

pub fn start(app: AppHandle, _aggregator: Arc<PulseAggregator>) {
    let status = current_permission_status();
    let effective = app.state::<InputPulseState>().set_backend_status(status);
    emit_status_to_windows(&app, &effective);
}

pub fn request_permission(app: &AppHandle) -> ListenerStatus {
    // SAFETY: invokes the system Input Monitoring consent prompt only on explicit user action.
    let granted = unsafe { CGRequestListenEventAccess() };
    let status = if granted {
        ListenerStatus::degraded("已获授权，CGEventTap 监听将在 macOS 联调阶段启用")
    } else {
        ListenerStatus::permission_required("请在 系统设置 → 隐私与安全性 → 输入监控 中授权")
    };
    let effective = app.state::<InputPulseState>().set_backend_status(status);
    emit_status_to_windows(app, &effective);
    effective
}
