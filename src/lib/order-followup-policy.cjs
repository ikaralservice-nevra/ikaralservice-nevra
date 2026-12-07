'use strict';

// Existing business cutoff: unpaid COD/non-COD orders older than two days are auto-cancelled.
const ORDER_STALE_AGE_MS = 2 * 24 * 60 * 60 * 1000;
const PAYMENT_FOLLOWUP_AFTER_MS = 30 * 60 * 1000;
const COD_PICKUP_FOLLOWUP_AFTER_MS = 20 * 60 * 1000;

function orderAgeMs(order, nowMs = Date.now()) {
  const created = Date.parse(String(order?.created_at || ''));
  return Number.isFinite(created) ? nowMs - created : NaN;
}

function isEligiblePaymentFollowup(order, nowMs = Date.now()) {
  const age = orderAgeMs(order, nowMs);
  return Boolean(order)
    && ['created', 'pending_payment'].includes(String(order.status || ''))
    && String(order.payment_method || '').toLowerCase() !== 'cod'
    && Number.isFinite(age)
    && age >= PAYMENT_FOLLOWUP_AFTER_MS
    && age < ORDER_STALE_AGE_MS;
}

function isEligibleCodPickupFollowup(order, nowMs = Date.now()) {
  const age = orderAgeMs(order, nowMs);
  return Boolean(order)
    && ['created', 'pending_payment'].includes(String(order.status || ''))
    && String(order.payment_method || '').toLowerCase() === 'cod'
    && String(order.cod_state || '') === 'menunggu_pickup'
    && !order.followup_sent_at
    && String(order.source || '') === 'chat_ai'
    && Number.isFinite(age)
    && age >= COD_PICKUP_FOLLOWUP_AFTER_MS
    && age < ORDER_STALE_AGE_MS;
}

function isEligibleThankYouFollowup(order) {
  // Existing policy has a lower bound of two days and no documented upper bound.
  return Boolean(order)
    && String(order.status || '') === 'paid'
    && String(order.payment_method || '').toLowerCase() !== 'cod'
    && Boolean(order.paid_at)
    && !order.pickup_at;
}

/** Stop generic sales nudges for an order created during the current chat turn. */
function hasOrderSinceLatestInbound(db, conversationId, customerId) {
  try {
    const inbound = db.prepare(
      `SELECT created_at FROM messages WHERE conversation_id = ? AND direction = 'in' ORDER BY rowid DESC LIMIT 1`
    ).get(String(conversationId || ''));
    if (!inbound?.created_at) return false;
    return Boolean(db.prepare(
      `SELECT 1 FROM orders WHERE customer_id = ? AND created_at >= ? LIMIT 1`
    ).get(String(customerId || ''), String(inbound.created_at)));
  } catch {
    return false;
  }
}

module.exports = {
  ORDER_STALE_AGE_MS,
  PAYMENT_FOLLOWUP_AFTER_MS,
  COD_PICKUP_FOLLOWUP_AFTER_MS,
  isEligiblePaymentFollowup,
  isEligibleCodPickupFollowup,
  isEligibleThankYouFollowup,
  hasOrderSinceLatestInbound,
};
