use serde::{Deserialize, Serialize};

/// Logical CSS-pixel rectangle relative to the `float-hud` client area.
#[derive(Debug, Clone, Copy, Deserialize, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct LogicalRect {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

impl LogicalRect {
    pub fn is_valid(self) -> bool {
        self.x.is_finite()
            && self.y.is_finite()
            && self.width.is_finite()
            && self.height.is_finite()
            && self.width > 0.0
            && self.height > 0.0
    }

    /// Half-open hit test: `[x, x + width)` x `[y, y + height)`.
    pub fn contains_logical(self, lx: f64, ly: f64) -> bool {
        if !self.is_valid() || !lx.is_finite() || !ly.is_finite() {
            return false;
        }
        lx >= self.x && lx < self.x + self.width && ly >= self.y && ly < self.y + self.height
    }
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct PhysicalPoint {
    pub x: f64,
    pub y: f64,
}

/// Convert a physical desktop cursor point into logical pixels relative to the window client area.
/// Returns `None` when coordinates or DPI scale factor are non-finite or non-positive.
pub fn physical_to_relative_logical(
    cursor: PhysicalPoint,
    window_origin: PhysicalPoint,
    scale_factor: f64,
) -> Option<(f64, f64)> {
    if !cursor.x.is_finite()
        || !cursor.y.is_finite()
        || !window_origin.x.is_finite()
        || !window_origin.y.is_finite()
        || !scale_factor.is_finite()
        || scale_factor <= 0.0
    {
        return None;
    }
    let lx = (cursor.x - window_origin.x) / scale_factor;
    let ly = (cursor.y - window_origin.y) / scale_factor;
    Some((lx, ly))
}

/// Returns `true` if the physical cursor lies inside any valid logical hitbox rectangle.
pub fn cursor_hits_any_rect(
    cursor: PhysicalPoint,
    window_origin: PhysicalPoint,
    scale_factor: f64,
    hitboxes: &[LogicalRect],
) -> bool {
    let Some((lx, ly)) = physical_to_relative_logical(cursor, window_origin, scale_factor) else {
        return false;
    };
    hitboxes.iter().any(|rect| rect.contains_logical(lx, ly))
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct HitboxDecisionInput<'a> {
    pub cursor: Option<PhysicalPoint>,
    pub window_origin: PhysicalPoint,
    pub scale_factor: f64,
    pub hitboxes: &'a [LogicalRect],
    pub is_dragging: bool,
    pub is_click_through_locked: bool,
}

/// Decide whether the HUD window should ignore cursor events (`true` = click-through).
pub fn decide_ignore_cursor(input: HitboxDecisionInput<'_>) -> bool {
    if input.is_click_through_locked {
        return true;
    }
    if input.is_dragging {
        return false;
    }
    let has_valid_hitbox = input.hitboxes.iter().any(|r| r.is_valid());
    if !has_valid_hitbox {
        // Safe fallback before frontend mounts/reports hitboxes so the user is never locked out.
        return false;
    }
    let Some(cursor) = input.cursor else {
        // Safe fallback if the OS fails to report cursor position.
        return false;
    };
    let Some((lx, ly)) =
        physical_to_relative_logical(cursor, input.window_origin, input.scale_factor)
    else {
        return false;
    };
    !input.hitboxes.iter().any(|r| r.contains_logical(lx, ly))
}

/// Stateful flip-only tracker so `set_ignore_cursor_events` is called only on real transitions.
#[derive(Debug, Default)]
pub struct HitboxController {
    last_applied_ignore: Option<bool>,
}

impl HitboxController {
    pub fn evaluate(&mut self, input: HitboxDecisionInput<'_>) -> Option<bool> {
        let desired = decide_ignore_cursor(input);
        if self.last_applied_ignore == Some(desired) {
            return None;
        }
        self.last_applied_ignore = Some(desired);
        Some(desired)
    }

    pub fn last_applied(&self) -> Option<bool> {
        self.last_applied_ignore
    }
}

#[cfg(test)]
mod tests {
    use super::{
        cursor_hits_any_rect, decide_ignore_cursor, physical_to_relative_logical, HitboxController,
        HitboxDecisionInput, LogicalRect, PhysicalPoint,
    };

    fn sample_capsule() -> LogicalRect {
        LogicalRect {
            x: 32.0,
            y: 8.0,
            width: 216.0,
            height: 40.0,
        }
    }

    #[test]
    fn maps_physical_cursor_across_standard_dpi_scales_and_negative_monitors() {
        for scale in [1.0, 1.25, 1.5, 2.0] {
            let origin = PhysicalPoint {
                x: -1920.0,
                y: 100.0,
            };
            let cursor = PhysicalPoint {
                x: origin.x + 40.0 * scale,
                y: origin.y + 12.0 * scale,
            };
            let rel = physical_to_relative_logical(cursor, origin, scale);
            let Some((lx, ly)) = rel else {
                panic!("expected valid logical coordinates for scale {scale}");
            };
            assert!((lx - 40.0).abs() < 1e-9);
            assert!((ly - 12.0).abs() < 1e-9);
            assert!(cursor_hits_any_rect(
                cursor,
                origin,
                scale,
                &[sample_capsule()]
            ));
        }
    }

    #[test]
    fn uses_half_open_boundaries_on_hitbox_edges() {
        let rect = sample_capsule();
        let origin = PhysicalPoint { x: 100.0, y: 200.0 };
        let scale = 1.5;

        // Top-left corner is inclusive.
        let top_left = PhysicalPoint {
            x: origin.x + rect.x * scale,
            y: origin.y + rect.y * scale,
        };
        assert!(cursor_hits_any_rect(top_left, origin, scale, &[rect]));

        // Right edge (x + width) and bottom edge (y + height) are exclusive.
        let right_edge = PhysicalPoint {
            x: origin.x + (rect.x + rect.width) * scale,
            y: origin.y + (rect.y + 1.0) * scale,
        };
        assert!(!cursor_hits_any_rect(right_edge, origin, scale, &[rect]));

        let bottom_edge = PhysicalPoint {
            x: origin.x + (rect.x + 1.0) * scale,
            y: origin.y + (rect.y + rect.height) * scale,
        };
        assert!(!cursor_hits_any_rect(bottom_edge, origin, scale, &[rect]));

        // Transparent margin outside the capsule is not hit.
        let left_margin = PhysicalPoint {
            x: origin.x + 10.0 * scale,
            y: origin.y + 20.0 * scale,
        };
        assert!(!cursor_hits_any_rect(left_margin, origin, scale, &[rect]));
    }

    #[test]
    fn handles_overlapping_and_invalid_rectangles_safely() {
        let rects = [
            LogicalRect {
                x: 0.0,
                y: 0.0,
                width: 0.0,
                height: 20.0,
            },
            LogicalRect {
                x: f64::NAN,
                y: 0.0,
                width: 10.0,
                height: 10.0,
            },
            LogicalRect {
                x: 10.0,
                y: 10.0,
                width: 30.0,
                height: 30.0,
            },
            LogicalRect {
                x: 25.0,
                y: 10.0,
                width: 30.0,
                height: 30.0,
            },
        ];
        let origin = PhysicalPoint { x: 0.0, y: 0.0 };
        assert!(cursor_hits_any_rect(
            PhysicalPoint { x: 30.0, y: 20.0 },
            origin,
            1.0,
            &rects
        ));
        assert!(cursor_hits_any_rect(
            PhysicalPoint { x: 50.0, y: 20.0 },
            origin,
            1.0,
            &rects
        ));
        assert!(!cursor_hits_any_rect(
            PhysicalPoint { x: 5.0, y: 20.0 },
            origin,
            1.0,
            &rects
        ));
    }

    #[test]
    fn degrades_safely_on_empty_hitboxes_missing_cursor_or_invalid_scale() {
        let origin = PhysicalPoint { x: 0.0, y: 0.0 };
        let empty = HitboxDecisionInput {
            cursor: Some(PhysicalPoint { x: 5.0, y: 5.0 }),
            window_origin: origin,
            scale_factor: 1.0,
            hitboxes: &[],
            is_dragging: false,
            is_click_through_locked: false,
        };
        assert!(!decide_ignore_cursor(empty));

        let rect = [sample_capsule()];
        let no_cursor = HitboxDecisionInput {
            cursor: None,
            window_origin: origin,
            scale_factor: 1.0,
            hitboxes: &rect,
            is_dragging: false,
            is_click_through_locked: false,
        };
        assert!(!decide_ignore_cursor(no_cursor));

        let bad_scale = HitboxDecisionInput {
            cursor: Some(PhysicalPoint { x: 5.0, y: 5.0 }),
            window_origin: origin,
            scale_factor: 0.0,
            hitboxes: &rect,
            is_dragging: false,
            is_click_through_locked: false,
        };
        assert!(!decide_ignore_cursor(bad_scale));
    }

    #[test]
    fn respects_drag_lock_and_manual_click_through_lock_priority() {
        let rect = [sample_capsule()];
        let origin = PhysicalPoint { x: 0.0, y: 0.0 };

        // Outside capsule while dragging stays interactive (`ignore = false`).
        let dragging_outside = HitboxDecisionInput {
            cursor: Some(PhysicalPoint { x: 2.0, y: 2.0 }),
            window_origin: origin,
            scale_factor: 1.0,
            hitboxes: &rect,
            is_dragging: true,
            is_click_through_locked: false,
        };
        assert!(!decide_ignore_cursor(dragging_outside));

        // Explicit full click-through lock overrides hitbox and drag.
        let locked_inside = HitboxDecisionInput {
            cursor: Some(PhysicalPoint { x: 80.0, y: 20.0 }),
            window_origin: origin,
            scale_factor: 1.0,
            hitboxes: &rect,
            is_dragging: true,
            is_click_through_locked: true,
        };
        assert!(decide_ignore_cursor(locked_inside));
    }

    #[test]
    fn controller_emits_only_on_state_flips() {
        let rect = [sample_capsule()];
        let origin = PhysicalPoint { x: 0.0, y: 0.0 };
        let mut controller = HitboxController::default();

        let outside = HitboxDecisionInput {
            cursor: Some(PhysicalPoint { x: 5.0, y: 5.0 }),
            window_origin: origin,
            scale_factor: 1.0,
            hitboxes: &rect,
            is_dragging: false,
            is_click_through_locked: false,
        };
        let inside = HitboxDecisionInput {
            cursor: Some(PhysicalPoint { x: 80.0, y: 20.0 }),
            ..outside
        };

        assert_eq!(controller.evaluate(outside), Some(true));
        assert_eq!(controller.evaluate(outside), None);
        assert_eq!(controller.last_applied(), Some(true));

        assert_eq!(controller.evaluate(inside), Some(false));
        assert_eq!(controller.evaluate(inside), None);
        assert_eq!(controller.last_applied(), Some(false));

        assert_eq!(controller.evaluate(outside), Some(true));
    }
}
