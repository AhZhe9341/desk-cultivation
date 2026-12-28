use std::sync::Mutex;

use tauri::plugin::TauriPlugin;
use tauri::{AppHandle, Manager, Runtime};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};

pub const DEFAULT_BOSS_SHORTCUT: &str = "CommandOrControl+Alt+H";

#[derive(Debug)]
pub struct BossShortcutState {
    active_shortcut: Mutex<Option<String>>,
}

impl Default for BossShortcutState {
    fn default() -> Self {
        Self {
            active_shortcut: Mutex::new(None),
        }
    }
}

impl BossShortcutState {
    pub fn current(&self) -> String {
        self.active_shortcut
            .lock()
            .ok()
            .and_then(|guard| guard.clone())
            .unwrap_or_default()
    }

    fn set_current(&self, value: Option<String>) {
        if let Ok(mut guard) = self.active_shortcut.lock() {
            *guard = value;
        }
    }
}

/// Normalize and validate a shortcut string before passing it to the OS hotkey API.
/// Requires at least one modifier + a main key (e.g. `CommandOrControl+Alt+H`) so normal typing
/// keys cannot be hijacked globally.
pub fn validate_shortcut_format(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err("老板键不能为空".to_string());
    }
    let parts: Vec<&str> = trimmed
        .split('+')
        .map(str::trim)
        .filter(|segment| !segment.is_empty())
        .collect();
    if parts.len() < 2 {
        return Err("老板键必须包含至少一个修饰键（如 Ctrl/Alt/Shift）与主键".to_string());
    }

    let mut has_modifier = false;
    let mut has_main_key = false;
    for part in &parts {
        let lower = part.to_ascii_lowercase();
        let is_mod = matches!(
            lower.as_str(),
            "ctrl"
                | "control"
                | "alt"
                | "option"
                | "shift"
                | "super"
                | "meta"
                | "cmd"
                | "command"
                | "commandorcontrol"
                | "cmdorctrl"
        );
        if is_mod {
            has_modifier = true;
        } else {
            has_main_key = true;
        }
    }

    if !has_modifier || !has_main_key {
        return Err("老板键格式无效：需要修饰键 + 普通按键组合".to_string());
    }

    Ok(parts.join("+"))
}

pub fn build_plugin<R: Runtime>() -> TauriPlugin<R> {
    tauri_plugin_global_shortcut::Builder::new()
        .with_handler(|app, _shortcut, event| {
            if event.state() == ShortcutState::Pressed {
                super::toggle_boss_hide(app);
            }
        })
        .build()
}

/// Best-effort registration of the default Boss Key at startup; never panics on OS conflicts.
pub fn register_default_shortcut(app: &tauri::App) {
    let handle = app.handle();
    if let Ok(parsed) = DEFAULT_BOSS_SHORTCUT.parse::<Shortcut>() {
        if handle.global_shortcut().register(parsed).is_ok() {
            handle
                .state::<BossShortcutState>()
                .set_current(Some(DEFAULT_BOSS_SHORTCUT.to_string()));
        }
    }
}

/// Atomically replace the active Boss Key: registers the new shortcut first so a conflict never
/// leaves the user without their previous working Boss Key.
#[tauri::command]
pub fn update_boss_shortcut(app: AppHandle, shortcut: String) -> Result<String, String> {
    let normalized = validate_shortcut_format(&shortcut)?;
    let parsed_new = normalized
        .parse::<Shortcut>()
        .map_err(|err| format!("无法解析快捷键 '{normalized}': {err}"))?;

    let state = app.state::<BossShortcutState>();
    let previous = state.current();
    if previous.eq_ignore_ascii_case(&normalized) {
        return Ok(previous);
    }

    app.global_shortcut()
        .register(parsed_new)
        .map_err(|err| format!("快捷键 '{normalized}' 注册失败（可能已被其他程序占用）: {err}"))?;

    if !previous.is_empty() {
        if let Ok(parsed_old) = previous.parse::<Shortcut>() {
            let _ = app.global_shortcut().unregister(parsed_old);
        }
    }

    state.set_current(Some(normalized.clone()));
    Ok(normalized)
}

#[cfg(test)]
mod tests {
    use super::{validate_shortcut_format, DEFAULT_BOSS_SHORTCUT};

    #[test]
    fn accepts_valid_modifier_combinations_and_normalizes_spacing() {
        assert_eq!(
            validate_shortcut_format(" CommandOrControl + Alt + H "),
            Ok(DEFAULT_BOSS_SHORTCUT.to_string())
        );
        assert_eq!(
            validate_shortcut_format("Ctrl+Shift+K"),
            Ok("Ctrl+Shift+K".to_string())
        );
    }

    #[test]
    fn rejects_empty_single_key_or_modifier_only_shortcuts() {
        assert!(validate_shortcut_format("").is_err());
        assert!(validate_shortcut_format("   ").is_err());
        assert!(validate_shortcut_format("H").is_err());
        assert!(validate_shortcut_format("Ctrl+Alt").is_err());
        assert!(validate_shortcut_format("A+B").is_err());
    }
}
