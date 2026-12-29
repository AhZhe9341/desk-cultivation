pub mod input_pulse;
pub mod overlay;

pub const APP_NAME: &str = "工位飞升录";
pub const HUD_WINDOW_LABEL: &str = "float-hud";
pub const PANEL_WINDOW_LABEL: &str = "cave-panel";

#[tauri::command]
fn quit_app(app: tauri::AppHandle) {
    app.exit(0);
}

pub fn run() {
    tauri::Builder::default()
        // Single-instance plugin MUST be registered first per Tauri v2 guidance.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            overlay::reveal_hud_from_single_instance(app);
        }))
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            None,
        ))
        .plugin(overlay::shortcut::build_plugin())
        .plugin(tauri_plugin_store::Builder::new().build())
        .manage(overlay::OverlayState::default())
        .manage(overlay::shortcut::BossShortcutState::default())
        .manage(input_pulse::InputPulseState::new())
        .setup(|app| {
            overlay::init_hud_overlay(app)?;
            overlay::shortcut::register_default_shortcut(app);
            overlay::tray::init_tray(app)?;
            input_pulse::init_input_pulse(app)?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            overlay::toggle_cave_panel,
            overlay::set_hud_hitboxes,
            overlay::set_click_through_locked,
            overlay::set_auto_hide_fullscreen,
            overlay::get_overlay_status,
            overlay::reset_hud_position,
            overlay::restore_hud_position,
            overlay::open_release_url,
            overlay::shortcut::update_boss_shortcut,
            input_pulse::get_listener_status,
            input_pulse::set_listener_paused,
            input_pulse::request_input_permission,
            quit_app
        ])
        .run(tauri::generate_context!())
        .expect("failed to launch DeskCultivation runtime");
}

#[cfg(test)]
mod tests {
    use super::{APP_NAME, HUD_WINDOW_LABEL, PANEL_WINDOW_LABEL};

    #[test]
    fn exposes_expected_app_and_window_labels() {
        assert_eq!(APP_NAME, "工位飞升录");
        assert_eq!(HUD_WINDOW_LABEL, "float-hud");
        assert_eq!(PANEL_WINDOW_LABEL, "cave-panel");
    }
}
