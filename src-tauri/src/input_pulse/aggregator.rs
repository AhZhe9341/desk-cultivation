use std::sync::atomic::{AtomicBool, AtomicU32, AtomicU64, Ordering};

use serde::Serialize;

/// Upper bound per emitted batch matching `MAX_PULSE_COUNT_PER_BATCH` in `src/core/constants.ts`.
pub const MAX_PULSE_COUNT_PER_BATCH: u32 = 1000;

/// Read-only pulse batch emitted to `float-hud`.
/// Privacy invariant: contains ONLY occurrence counts; zero key identity, characters, or titles.
#[derive(Debug, Clone, Copy, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct CounterBatch {
    pub batch_id: u64,
    pub timestamp_ms: u64,
    pub keys: u32,
    pub clicks: u32,
    pub scrolls: u32,
}

/// Lock-free atomic pulse accumulator safe to invoke from OS input callbacks.
#[derive(Debug, Default)]
pub struct PulseAggregator {
    keys: AtomicU32,
    clicks: AtomicU32,
    scrolls: AtomicU32,
    next_batch_id: AtomicU64,
    paused: AtomicBool,
}

impl PulseAggregator {
    pub fn new() -> Self {
        Self::default()
    }

    /// Record one key-down occurrence (strictly unit input; accepts no key identity or text).
    #[inline]
    pub fn record_key(&self) {
        self.record_counter(&self.keys);
    }

    /// Record one mouse-button click occurrence.
    #[inline]
    pub fn record_click(&self) {
        self.record_counter(&self.clicks);
    }

    /// Record one mouse-wheel scroll occurrence.
    #[inline]
    pub fn record_scroll(&self) {
        self.record_counter(&self.scrolls);
    }

    #[inline]
    fn record_counter(&self, counter: &AtomicU32) {
        if self.paused.load(Ordering::Relaxed) {
            return;
        }
        // Guard against u32 wrap-around under extreme hardware bursts without a CAS loop.
        if counter.load(Ordering::Relaxed) < MAX_PULSE_COUNT_PER_BATCH {
            counter.fetch_add(1, Ordering::Relaxed);
        }
    }

    /// Toggle pause state; returns the previous paused flag and clears pending counts when pausing.
    pub fn set_paused(&self, paused: bool) -> bool {
        let prev = self.paused.swap(paused, Ordering::AcqRel);
        if paused {
            self.keys.store(0, Ordering::Release);
            self.clicks.store(0, Ordering::Release);
            self.scrolls.store(0, Ordering::Release);
        }
        prev
    }

    pub fn is_paused(&self) -> bool {
        self.paused.load(Ordering::Acquire)
    }

    /// Atomically drain accumulated pulses into a monotonic `CounterBatch`.
    /// Returns `None` when paused or when all counters are zero (avoids idle IPC wakeups).
    pub fn drain_batch(&self, timestamp_ms: u64) -> Option<CounterBatch> {
        let keys = self.keys.swap(0, Ordering::AcqRel);
        let clicks = self.clicks.swap(0, Ordering::AcqRel);
        let scrolls = self.scrolls.swap(0, Ordering::AcqRel);

        if self.paused.load(Ordering::Acquire) {
            return None;
        }
        if keys == 0 && clicks == 0 && scrolls == 0 {
            return None;
        }

        let batch_id = self.next_batch_id.fetch_add(1, Ordering::Relaxed) + 1;
        Some(CounterBatch {
            batch_id,
            timestamp_ms,
            keys: keys.min(MAX_PULSE_COUNT_PER_BATCH),
            clicks: clicks.min(MAX_PULSE_COUNT_PER_BATCH),
            scrolls: scrolls.min(MAX_PULSE_COUNT_PER_BATCH),
        })
    }
}

#[cfg(test)]
mod tests {
    use std::sync::Arc;
    use std::thread;

    use super::{CounterBatch, PulseAggregator, MAX_PULSE_COUNT_PER_BATCH};

    #[test]
    fn skips_empty_windows_without_advancing_batch_id() {
        let agg = PulseAggregator::new();
        assert_eq!(agg.drain_batch(1000), None);
        assert_eq!(agg.drain_batch(1150), None);

        agg.record_key();
        let batch = agg.drain_batch(1300);
        assert_eq!(
            batch,
            Some(CounterBatch {
                batch_id: 1,
                timestamp_ms: 1300,
                keys: 1,
                clicks: 0,
                scrolls: 0,
            })
        );
        assert_eq!(agg.drain_batch(1450), None);
    }

    #[test]
    fn assigns_monotonic_batch_ids_and_counts_each_channel_independently() {
        let agg = PulseAggregator::new();
        agg.record_key();
        agg.record_key();
        agg.record_click();
        agg.record_scroll();
        agg.record_scroll();
        agg.record_scroll();

        let first = agg.drain_batch(2000).expect("first batch should exist");
        assert_eq!(first.batch_id, 1);
        assert_eq!(first.keys, 2);
        assert_eq!(first.clicks, 1);
        assert_eq!(first.scrolls, 3);

        agg.record_click();
        let second = agg.drain_batch(2150).expect("second batch should exist");
        assert_eq!(second.batch_id, 2);
        assert_eq!(second.keys, 0);
        assert_eq!(second.clicks, 1);
        assert_eq!(second.scrolls, 0);
    }

    #[test]
    fn clamps_extreme_bursts_to_max_pulse_count_per_batch() {
        let agg = PulseAggregator::new();
        for _ in 0..(MAX_PULSE_COUNT_PER_BATCH + 250) {
            agg.record_key();
            agg.record_scroll();
        }
        let batch = agg.drain_batch(5000).expect("clamped batch should exist");
        assert_eq!(batch.keys, MAX_PULSE_COUNT_PER_BATCH);
        assert_eq!(batch.scrolls, MAX_PULSE_COUNT_PER_BATCH);
        assert_eq!(batch.clicks, 0);
    }

    #[test]
    fn drops_and_blocks_pulses_while_paused_then_resumes_cleanly() {
        let agg = PulseAggregator::new();
        agg.record_key();
        assert!(!agg.set_paused(true));
        assert!(agg.is_paused());

        agg.record_key();
        agg.record_click();
        agg.record_scroll();
        assert_eq!(agg.drain_batch(3000), None);

        assert!(agg.set_paused(false));
        assert!(!agg.is_paused());
        assert_eq!(agg.drain_batch(3150), None);

        agg.record_click();
        let resumed = agg
            .drain_batch(3300)
            .expect("post-resume batch should exist");
        assert_eq!(resumed.batch_id, 1);
        assert_eq!(resumed.clicks, 1);
    }

    #[test]
    fn aggregates_concurrent_threads_without_losing_pulses() {
        let agg = Arc::new(PulseAggregator::new());
        let mut handles = Vec::new();
        for _ in 0..4 {
            let shared = Arc::clone(&agg);
            handles.push(thread::spawn(move || {
                for _ in 0..150 {
                    shared.record_key();
                }
                for _ in 0..50 {
                    shared.record_click();
                }
                for _ in 0..25 {
                    shared.record_scroll();
                }
            }));
        }
        for handle in handles {
            handle.join().expect("worker thread panicked");
        }

        let batch = agg
            .drain_batch(9000)
            .expect("concurrent batch should exist");
        assert_eq!(batch.keys, 600);
        assert_eq!(batch.clicks, 200);
        assert_eq!(batch.scrolls, 100);
    }

    #[test]
    fn serializes_strict_camel_case_schema_without_extra_fields() {
        let batch = CounterBatch {
            batch_id: 7,
            timestamp_ms: 1_766_560_000_123,
            keys: 12,
            clicks: 3,
            scrolls: 4,
        };
        let value = serde_json::to_value(batch).expect("batch should serialize");
        let obj = value.as_object().expect("batch must be a JSON object");
        assert_eq!(obj.len(), 5);
        assert_eq!(obj.get("batchId").and_then(|v| v.as_u64()), Some(7));
        assert_eq!(
            obj.get("timestampMs").and_then(|v| v.as_u64()),
            Some(1_766_560_000_123)
        );
        assert_eq!(obj.get("keys").and_then(|v| v.as_u64()), Some(12));
        assert_eq!(obj.get("clicks").and_then(|v| v.as_u64()), Some(3));
        assert_eq!(obj.get("scrolls").and_then(|v| v.as_u64()), Some(4));
    }
}
