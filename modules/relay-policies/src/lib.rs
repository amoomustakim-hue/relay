//! # relay-policies
//!
//! The deterministic policy logic behind RELAY's on-chain spending checks.
//!
//! This crate has **no Solana dependency**. It operates on plain integers so it can be
//! exhaustively tested on a host machine, and so that the on-chain program and off-chain
//! preflight checks share exactly one implementation of the rules.
//!
//! All token amounts are integer **base units** of a single mint (e.g. `1_000_000` = 1 USDC).
//! All arithmetic is checked; nothing in this crate can panic on overflow.

#![cfg_attr(not(test), no_std)]
#![forbid(unsafe_code)]

/// Length of a spending window in seconds (24 hours).
pub const WINDOW_SECONDS: i64 = 86_400;

/// Operation bits for `AgentAuthorization::allowed_ops`.
pub mod ops {
    /// Transfer an SPL token from the vault to an approved recipient.
    pub const TRANSFER: u16 = 1 << 0;
    /// Every operation implemented in this protocol version.
    pub const ALL_SUPPORTED: u16 = TRANSFER;

    /// `true` if `mask` grants `op`.
    pub const fn has(mask: u16, op: u16) -> bool {
        op != 0 && mask & op == op
    }

    /// `true` if `mask` is non-empty and contains only supported operations.
    pub const fn is_valid_mask(mask: u16) -> bool {
        mask != 0 && mask & !ALL_SUPPORTED == 0
    }
}

/// Why a policy rejected a request.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PolicyError {
    /// Amount must be greater than zero.
    ZeroAmount,
    /// Amount is above the per-transaction limit.
    ExceedsPerTransactionLimit,
    /// Amount would push spending in the current window above the daily limit.
    ExceedsDailyLimit,
    /// Limits are zero or `max_per_tx > daily_limit`.
    InvalidLimits,
    /// Checked arithmetic overflowed.
    ArithmeticOverflow,
}

/// Configured spending limits for one agent and one mint.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct SpendLimits {
    pub max_per_tx: u64,
    pub daily_limit: u64,
}

/// Mutable spending state for one agent and one mint.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub struct SpendState {
    /// Unix timestamp when the current window opened (initially `0`, i.e. long expired).
    pub window_start: i64,
    /// Base units spent in the current window.
    pub spent_in_window: u64,
}

impl SpendLimits {
    /// Validate limits supplied by an owner.
    pub const fn validate(&self) -> Result<(), PolicyError> {
        if self.max_per_tx == 0 || self.daily_limit == 0 || self.max_per_tx > self.daily_limit {
            return Err(PolicyError::InvalidLimits);
        }
        Ok(())
    }
}

/// Returns the window that applies at `now`.
///
/// A window lasts [`WINDOW_SECONDS`] from the first spend inside it. Once it has elapsed, the
/// next spend opens a fresh window at `now` with nothing spent.
///
/// If the clock reads earlier than `window_start` (validator clocks can drift slightly), the
/// existing window is kept. That is the conservative choice: it never frees up allowance early.
pub fn current_window(state: SpendState, now: i64) -> SpendState {
    let expired = match state.window_start.checked_add(WINDOW_SECONDS) {
        Some(end) => now >= end,
        None => false,
    };
    if expired {
        SpendState { window_start: now, spent_in_window: 0 }
    } else {
        state
    }
}

/// Decide whether spending `amount` is allowed at `now`.
///
/// On success, returns the state to persist. On failure, nothing should change.
pub fn authorize_spend(
    limits: SpendLimits,
    state: SpendState,
    now: i64,
    amount: u64,
) -> Result<SpendState, PolicyError> {
    limits.validate()?;
    if amount == 0 {
        return Err(PolicyError::ZeroAmount);
    }
    if amount > limits.max_per_tx {
        return Err(PolicyError::ExceedsPerTransactionLimit);
    }
    let window = current_window(state, now);
    let spent = window
        .spent_in_window
        .checked_add(amount)
        .ok_or(PolicyError::ArithmeticOverflow)?;
    if spent > limits.daily_limit {
        return Err(PolicyError::ExceedsDailyLimit);
    }
    Ok(SpendState { window_start: window.window_start, spent_in_window: spent })
}

/// The largest amount that [`authorize_spend`] would accept at `now`.
pub fn remaining_allowance(limits: SpendLimits, state: SpendState, now: i64) -> u64 {
    if limits.validate().is_err() {
        return 0;
    }
    let window = current_window(state, now);
    let left_today = limits.daily_limit.saturating_sub(window.spent_in_window);
    if left_today < limits.max_per_tx {
        left_today
    } else {
        limits.max_per_tx
    }
}

/// `true` if an authorization with `expires_at` is expired at `now`.
/// Expiry is exclusive: an authorization expiring at `t` is no longer valid at `t`.
pub const fn is_expired(expires_at: Option<i64>, now: i64) -> bool {
    match expires_at {
        Some(t) => now >= t,
        None => false,
    }
}

/// Outcome of the account-wide circuit breaker for one mint.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum BreakerDecision {
    /// No breaker configured (`limit == 0`).
    Disabled,
    /// Spend fits; persist this state.
    Allowed(SpendState),
    /// Spend would push total agent spending in the window above the limit:
    /// the account must be frozen and the spend must not happen.
    Tripped,
}

/// Evaluate the circuit breaker: total spending across ALL agents for one mint, per window.
/// Overflow is treated as a trip (fail closed).
pub fn breaker_check(limit: u64, state: SpendState, now: i64, amount: u64) -> BreakerDecision {
    if limit == 0 {
        return BreakerDecision::Disabled;
    }
    let window = current_window(state, now);
    match window.spent_in_window.checked_add(amount) {
        Some(total) if total <= limit => BreakerDecision::Allowed(SpendState {
            window_start: window.window_start,
            spent_in_window: total,
        }),
        _ => BreakerDecision::Tripped,
    }
}

/// An approval limit is either disabled (`0`) or above the autonomous per-transaction limit.
pub const fn validate_approval_limit(max_per_tx: u64, approval_limit: u64) -> Result<(), PolicyError> {
    if approval_limit != 0 && approval_limit <= max_per_tx {
        return Err(PolicyError::InvalidLimits);
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    const L: SpendLimits = SpendLimits { max_per_tx: 50, daily_limit: 100 };
    const T0: i64 = 1_700_000_000;

    #[test]
    fn rejects_invalid_limits() {
        assert_eq!(SpendLimits { max_per_tx: 0, daily_limit: 1 }.validate(), Err(PolicyError::InvalidLimits));
        assert_eq!(SpendLimits { max_per_tx: 1, daily_limit: 0 }.validate(), Err(PolicyError::InvalidLimits));
        assert_eq!(SpendLimits { max_per_tx: 2, daily_limit: 1 }.validate(), Err(PolicyError::InvalidLimits));
        assert!(SpendLimits { max_per_tx: 1, daily_limit: 1 }.validate().is_ok());
    }

    #[test]
    fn zero_and_per_tx() {
        let s = SpendState::default();
        assert_eq!(authorize_spend(L, s, T0, 0), Err(PolicyError::ZeroAmount));
        assert_eq!(authorize_spend(L, s, T0, 51), Err(PolicyError::ExceedsPerTransactionLimit));
        assert_eq!(authorize_spend(L, s, T0, 50), Ok(SpendState { window_start: T0, spent_in_window: 50 }));
    }

    #[test]
    fn daily_limit_and_rollover() {
        let s = authorize_spend(L, SpendState::default(), T0, 50).unwrap();
        let s = authorize_spend(L, s, T0 + 10, 50).unwrap();
        assert_eq!(s.spent_in_window, 100);
        assert_eq!(authorize_spend(L, s, T0 + 20, 1), Err(PolicyError::ExceedsDailyLimit));
        // One second before the window closes: still blocked.
        assert_eq!(authorize_spend(L, s, T0 + WINDOW_SECONDS - 1, 1), Err(PolicyError::ExceedsDailyLimit));
        // Exactly at the boundary: fresh window.
        let s2 = authorize_spend(L, s, T0 + WINDOW_SECONDS, 1).unwrap();
        assert_eq!(s2, SpendState { window_start: T0 + WINDOW_SECONDS, spent_in_window: 1 });
    }

    #[test]
    fn clock_going_backwards_keeps_window() {
        let s = SpendState { window_start: T0, spent_in_window: 100 };
        assert_eq!(authorize_spend(L, s, T0 - 5, 1), Err(PolicyError::ExceedsDailyLimit));
    }

    #[test]
    fn overflow_is_an_error_not_a_panic() {
        let big = SpendLimits { max_per_tx: u64::MAX, daily_limit: u64::MAX };
        let s = SpendState { window_start: T0, spent_in_window: u64::MAX };
        assert_eq!(authorize_spend(big, s, T0 + 1, 1), Err(PolicyError::ArithmeticOverflow));
        let s = SpendState { window_start: i64::MAX, spent_in_window: 0 };
        assert!(authorize_spend(big, s, i64::MAX, 1).is_ok());
    }

    #[test]
    fn allowance() {
        let s = SpendState { window_start: T0, spent_in_window: 70 };
        assert_eq!(remaining_allowance(L, s, T0 + 1), 30);
        assert_eq!(remaining_allowance(L, SpendState::default(), T0), 50);
        assert_eq!(remaining_allowance(L, s, T0 + WINDOW_SECONDS), 50);
    }

    #[test]
    fn expiry_is_exclusive() {
        assert!(!is_expired(None, i64::MAX));
        assert!(!is_expired(Some(T0), T0 - 1));
        assert!(is_expired(Some(T0), T0));
    }

    #[test]
    fn op_masks() {
        assert!(ops::has(ops::TRANSFER, ops::TRANSFER));
        assert!(!ops::has(0, ops::TRANSFER));
        assert!(!ops::has(ops::TRANSFER, 0));
        assert!(ops::is_valid_mask(ops::TRANSFER));
        assert!(!ops::is_valid_mask(0));
        assert!(!ops::is_valid_mask(1 << 5));
    }

    #[test]
    fn breaker() {
        let s = SpendState::default();
        assert_eq!(breaker_check(0, s, T0, 1_000), BreakerDecision::Disabled);
        let s = match breaker_check(60, s, T0, 50) {
            BreakerDecision::Allowed(s) => s,
            other => panic!("{other:?}"),
        };
        assert_eq!(breaker_check(60, s, T0 + 1, 11), BreakerDecision::Tripped);
        assert!(matches!(breaker_check(60, s, T0 + 1, 10), BreakerDecision::Allowed(_)));
        assert!(matches!(breaker_check(60, s, T0 + WINDOW_SECONDS, 60), BreakerDecision::Allowed(_)));
        let full = SpendState { window_start: T0, spent_in_window: u64::MAX };
        assert_eq!(breaker_check(u64::MAX, full, T0, 1), BreakerDecision::Tripped);
    }

    #[test]
    fn approval_limit() {
        assert!(validate_approval_limit(50, 0).is_ok());
        assert!(validate_approval_limit(50, 51).is_ok());
        assert_eq!(validate_approval_limit(50, 50), Err(PolicyError::InvalidLimits));
    }

    mod props {
        use super::*;
        use proptest::prelude::*;

        proptest! {
            /// Whatever happens, an approved spend never exceeds either limit.
            #[test]
            fn never_exceeds_limits(
                max_per_tx in 1u64..=u64::MAX,
                extra in 0u64..=u64::MAX,
                spent in 0u64..=u64::MAX,
                window_start in 0i64..=i64::MAX,
                now in 0i64..=i64::MAX,
                amount in 0u64..=u64::MAX,
            ) {
                let limits = SpendLimits { max_per_tx, daily_limit: max_per_tx.saturating_add(extra) };
                let state = SpendState { window_start, spent_in_window: spent };
                if let Ok(next) = authorize_spend(limits, state, now, amount) {
                    prop_assert!(amount > 0);
                    prop_assert!(amount <= limits.max_per_tx);
                    prop_assert!(next.spent_in_window <= limits.daily_limit);
                    prop_assert!(next.spent_in_window >= amount);
                }
            }

            /// `remaining_allowance` is exactly the boundary of what `authorize_spend` accepts.
            #[test]
            fn allowance_is_tight(
                max_per_tx in 1u64..1_000_000,
                extra in 0u64..1_000_000,
                spent in 0u64..3_000_000,
                now_offset in 0i64..200_000,
            ) {
                let limits = SpendLimits { max_per_tx, daily_limit: max_per_tx + extra };
                let state = SpendState { window_start: T0, spent_in_window: spent.min(limits.daily_limit) };
                let now = T0 + now_offset;
                let a = remaining_allowance(limits, state, now);
                if a > 0 {
                    prop_assert!(authorize_spend(limits, state, now, a).is_ok());
                }
                prop_assert!(authorize_spend(limits, state, now, a + 1).is_err());
            }
        }
    }
}
