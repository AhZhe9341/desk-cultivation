use tauri::menu::{MenuBuilder, MenuItemBuilder};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};

use crate::{input_pulse, APP_NAME};

const TRAY_ID: &str = "desk-cultivation-tray";
const MENU_TOGGLE_HUD: &str = "tray_toggle_hud";
const MENU_OPEN_PANEL: &str = "tray_open_panel";
const MENU_CYCLE_DISGUISE: &str = "tray_cycle_disguise";
const MENU_TOGGLE_PAUSE: &str = "tray_toggle_pause";
const MENU_RESET_POS: &str = "tray_reset_pos";
const MENU_QUIT: &str = "tray_quit";

pub fn init_tray(app: &tauri::App) -> tauri::Result<()> {
    let toggle_hud = MenuItemBuilder::with_id(MENU_TOGGLE_HUD, "显示 / 隐藏浮窗").build(app)?;
    let open_panel = MenuItemBuilder::with_id(MENU_OPEN_PANEL, "打开掌中洞府").build(app)?;
    let cycle_disguise =
        MenuItemBuilder::with_id(MENU_CYCLE_DISGUISE, "切换伪装皮肤").build(app)?;
    let toggle_pause =
        MenuItemBuilder::with_id(MENU_TOGGLE_PAUSE, "暂停 / 恢复输入监听").build(app)?;
    let reset_pos = MenuItemBuilder::with_id(MENU_RESET_POS, "重置浮窗位置").build(app)?;
    let quit = MenuItemBuilder::with_id(MENU_QUIT, "退出工位飞升录").build(app)?;

    let menu = MenuBuilder::new(app)
        .item(&toggle_hud)
        .item(&open_panel)
        .item(&cycle_disguise)
        .item(&toggle_pause)
        .item(&reset_pos)
        .separator()
        .item(&quit)
        .build()?;

    let mut builder = TrayIconBuilder::with_id(TRAY_ID)
        .tooltip(APP_NAME)
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id().as_ref() {
            MENU_TOGGLE_HUD => {
                super::toggle_boss_hide(app);
            }
            MENU_OPEN_PANEL => {
                let _ = super::set_boss_hide(app, false);
                let _ = super::toggle_cave_panel(app.clone(), Some(true));
            }
            MENU_CYCLE_DISGUISE => {
                let _ = super::set_boss_hide(app, false);
                super::emit_cycle_disguise(app);
            }
            MENU_TOGGLE_PAUSE => {
                let _ = input_pulse::toggle_listener_paused(app);
            }
            MENU_RESET_POS => {
                let _ = super::set_boss_hide(app, false);
                let _ = super::reset_hud_position(app.clone());
            }
            MENU_QUIT => {
                super::request_graceful_quit(app);
            }
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                super::toggle_boss_hide(tray.app_handle());
            }
        });

    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }

    let _tray = builder.build(app)?;
    Ok(())
}
