/// Physical-pixel monitor work area (excludes taskbar / dock).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct WorkAreaRect {
    pub x: i32,
    pub y: i32,
    pub width: i32,
    pub height: i32,
}

/// Physical-pixel window bounds.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct WindowRect {
    pub x: i32,
    pub y: i32,
    pub width: i32,
    pub height: i32,
}

const DEFAULT_DOCK_MARGIN_LOGICAL: f64 = 14.0;
const EDGE_SNAP_THRESHOLD_LOGICAL: f64 = 16.0;
const EDGE_SNAP_INSET_LOGICAL: f64 = 6.0;
const PANEL_ANCHOR_GAP_LOGICAL: f64 = 8.0;

fn scaled_px(logical: f64, scale_factor: f64) -> i32 {
    let safe_scale = if scale_factor.is_finite() && scale_factor > 0.0 {
        scale_factor
    } else {
        1.0
    };
    (logical * safe_scale).round() as i32
}

/// Clamp a window's top-left physical position so it stays wholly inside `work_area`.
/// Supports negative multi-monitor coordinates and gracefully handles undersized screens.
pub fn clamp_to_work_area(
    pos: (i32, i32),
    size: (i32, i32),
    work_area: WorkAreaRect,
) -> (i32, i32) {
    let w = size.0.max(0);
    let h = size.1.max(0);
    let max_x = work_area.x.saturating_add((work_area.width - w).max(0));
    let max_y = work_area.y.saturating_add((work_area.height - h).max(0));
    (
        pos.0.clamp(work_area.x, max_x),
        pos.1.clamp(work_area.y, max_y),
    )
}

/// Default initial dock position for `float-hud`: bottom-right corner above the taskbar/dock.
pub fn default_hud_dock_position(
    work_area: WorkAreaRect,
    hud_size: (i32, i32),
    scale_factor: f64,
) -> (i32, i32) {
    let margin = scaled_px(DEFAULT_DOCK_MARGIN_LOGICAL, scale_factor);
    let target_x = work_area
        .x
        .saturating_add(work_area.width)
        .saturating_sub(hud_size.0)
        .saturating_sub(margin);
    let target_y = work_area
        .y
        .saturating_add(work_area.height)
        .saturating_sub(hud_size.1)
        .saturating_sub(margin);
    clamp_to_work_area((target_x, target_y), hud_size, work_area)
}

/// Clamp `float-hud` inside `work_area` and softly snap to nearby screen edges after a drag.
pub fn settle_hud_position(
    pos: (i32, i32),
    hud_size: (i32, i32),
    work_area: WorkAreaRect,
    scale_factor: f64,
) -> (i32, i32) {
    let (mut x, mut y) = clamp_to_work_area(pos, hud_size, work_area);
    let threshold = scaled_px(EDGE_SNAP_THRESHOLD_LOGICAL, scale_factor);
    let inset = scaled_px(EDGE_SNAP_INSET_LOGICAL, scale_factor);

    let left_edge = work_area.x.saturating_add(inset);
    let right_edge = work_area
        .x
        .saturating_add(work_area.width)
        .saturating_sub(hud_size.0)
        .saturating_sub(inset);
    let top_edge = work_area.y.saturating_add(inset);
    let bottom_edge = work_area
        .y
        .saturating_add(work_area.height)
        .saturating_sub(hud_size.1)
        .saturating_sub(inset);

    if x.saturating_sub(work_area.x) <= threshold {
        x = left_edge;
    } else if work_area
        .x
        .saturating_add(work_area.width)
        .saturating_sub(x.saturating_add(hud_size.0))
        <= threshold
    {
        x = right_edge;
    }

    if y.saturating_sub(work_area.y) <= threshold {
        y = top_edge;
    } else if work_area
        .y
        .saturating_add(work_area.height)
        .saturating_sub(y.saturating_add(hud_size.1))
        <= threshold
    {
        y = bottom_edge;
    }

    clamp_to_work_area((x, y), hud_size, work_area)
}

/// Check whether a physical point lies within `work_area` (half-open bounds).
fn contains_point(work_area: WorkAreaRect, point: (i32, i32)) -> bool {
    point.0 >= work_area.x
        && point.0 < work_area.x.saturating_add(work_area.width)
        && point.1 >= work_area.y
        && point.1 < work_area.y.saturating_add(work_area.height)
}

/// Restore a persisted physical HUD position across multi-monitor setups.
/// Uses the monitor containing the saved HUD center when available, and clamps back
/// onto `primary` if that monitor was disconnected or resized.
pub fn resolve_restored_hud_position(
    saved_pos: (i32, i32),
    hud_size: (i32, i32),
    monitors: &[WorkAreaRect],
    primary: WorkAreaRect,
) -> (i32, i32) {
    let center = (
        saved_pos.0.saturating_add(hud_size.0.max(0) / 2),
        saved_pos.1.saturating_add(hud_size.1.max(0) / 2),
    );
    let target_area = monitors
        .iter()
        .copied()
        .find(|wa| contains_point(*wa, center))
        .unwrap_or(primary);
    clamp_to_work_area(saved_pos, hud_size, target_area)
}

/// Compute an anchored physical position for `cave-panel` relative to `float-hud`.
/// Prefers placing the panel directly above the HUD (ideal when docked near the taskbar),
/// flips below if top clearance is insufficient, and always clamps cleanly inside `work_area`.
pub fn anchor_panel_to_hud(
    hud: WindowRect,
    panel_size: (i32, i32),
    work_area: WorkAreaRect,
    scale_factor: f64,
) -> (i32, i32) {
    let gap = scaled_px(PANEL_ANCHOR_GAP_LOGICAL, scale_factor);
    let panel_w = panel_size.0.max(0);
    let panel_h = panel_size.1.max(0);

    let centered_x = hud.x.saturating_add((hud.width - panel_w) / 2);
    let above_y = hud.y.saturating_sub(gap).saturating_sub(panel_h);
    let below_y = hud.y.saturating_add(hud.height).saturating_add(gap);

    let fits_above = above_y >= work_area.y;
    let fits_below =
        below_y.saturating_add(panel_h) <= work_area.y.saturating_add(work_area.height);

    let preferred_y = if fits_above {
        above_y
    } else if fits_below {
        below_y
    } else {
        above_y
    };

    clamp_to_work_area((centered_x, preferred_y), (panel_w, panel_h), work_area)
}

#[cfg(test)]
mod tests {
    use super::{
        anchor_panel_to_hud, clamp_to_work_area, default_hud_dock_position,
        resolve_restored_hud_position, settle_hud_position, WindowRect, WorkAreaRect,
    };

    fn primary_1080p_work_area() -> WorkAreaRect {
        WorkAreaRect {
            x: 0,
            y: 0,
            width: 1920,
            height: 1040,
        }
    }

    #[test]
    fn docks_hud_above_taskbar_on_100_and_150_dpi() {
        let wa = primary_1080p_work_area();
        // 100% DPI: 280x56 with 14px margin -> (1626, 970)
        assert_eq!(default_hud_dock_position(wa, (280, 56), 1.0), (1626, 970));
        // 150% DPI: 420x84 with 21px margin -> (1479, 935)
        assert_eq!(default_hud_dock_position(wa, (420, 84), 1.5), (1479, 935));
    }

    #[test]
    fn clamps_offscreen_and_negative_secondary_monitor_positions() {
        let left_monitor = WorkAreaRect {
            x: -1920,
            y: 0,
            width: 1920,
            height: 1040,
        };
        assert_eq!(
            clamp_to_work_area((-2100, -40), (280, 56), left_monitor),
            (-1920, 0)
        );
        assert_eq!(
            clamp_to_work_area((-100, 1200), (280, 56), left_monitor),
            (-280, 984)
        );
    }

    #[test]
    fn snaps_hud_only_when_within_edge_threshold() {
        let wa = primary_1080p_work_area();
        // 10px from left & bottom edges (<= 16px threshold) -> snaps to 6px inset.
        assert_eq!(
            settle_hud_position((10, 1040 - 56 - 10), (280, 56), wa, 1.0),
            (6, 1040 - 56 - 6)
        );
        // Middle of screen stays untouched.
        assert_eq!(
            settle_hud_position((600, 400), (280, 56), wa, 1.0),
            (600, 400)
        );
        // Dragged beyond right edge clamps & snaps cleanly inside.
        assert_eq!(
            settle_hud_position((1900, 500), (280, 56), wa, 1.0),
            (1920 - 280 - 6, 500)
        );
    }

    #[test]
    fn anchors_panel_above_bottom_hud_and_below_top_hud_without_clipping() {
        let wa = primary_1080p_work_area();

        // HUD docked near bottom-right: panel opens directly above HUD and stays within right edge.
        let bottom_hud = WindowRect {
            x: 1626,
            y: 970,
            width: 280,
            height: 56,
        };
        let (px, py) = anchor_panel_to_hud(bottom_hud, (360, 260), wa, 1.0);
        assert_eq!(px, 1920 - 360);
        assert_eq!(py, 970 - 8 - 260);
        assert!(py >= wa.y && py + 260 <= wa.y + wa.height);

        // HUD docked near top-left: no room above, so panel flips cleanly below HUD.
        let top_hud = WindowRect {
            x: 6,
            y: 6,
            width: 280,
            height: 56,
        };
        let (tx, ty) = anchor_panel_to_hud(top_hud, (360, 260), wa, 1.0);
        assert_eq!(tx, 0);
        assert_eq!(ty, 6 + 56 + 8);
        assert!(ty + 260 <= wa.y + wa.height);
    }

    #[test]
    fn handles_undersized_work_area_and_invalid_scale_without_panic() {
        let tiny = WorkAreaRect {
            x: 10,
            y: 20,
            width: 200,
            height: 150,
        };
        let hud = WindowRect {
            x: 10,
            y: 20,
            width: 280,
            height: 56,
        };
        assert_eq!(
            anchor_panel_to_hud(hud, (360, 260), tiny, f64::NAN),
            (10, 20)
        );
        assert_eq!(default_hud_dock_position(tiny, (280, 56), -1.0), (10, 100));
        let tiny_both = WorkAreaRect { height: 40, ..tiny };
        assert_eq!(
            default_hud_dock_position(tiny_both, (280, 56), -1.0),
            (10, 20)
        );
    }

    #[test]
    fn restores_position_on_matching_monitor_and_clamps_when_disconnected() {
        let primary = primary_1080p_work_area();
        let left = WorkAreaRect {
            x: -1920,
            y: 0,
            width: 1920,
            height: 1040,
        };

        // Restores cleanly on negative-coordinate secondary monitor while connected.
        assert_eq!(
            resolve_restored_hud_position((-1200, 300), (280, 56), &[primary, left], primary),
            (-1200, 300)
        );
        // When secondary monitor is unplugged, clamps safely onto primary monitor.
        assert_eq!(
            resolve_restored_hud_position((-1200, 300), (280, 56), &[primary], primary),
            (0, 300)
        );
        // Slightly off bottom edge on primary clamps inside work area.
        assert_eq!(
            resolve_restored_hud_position((800, 1020), (280, 56), &[primary], primary),
            (800, 1040 - 56)
        );
    }
}
