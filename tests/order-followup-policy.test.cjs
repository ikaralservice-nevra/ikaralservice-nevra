const assert = require('node:assert/strict');
const { test } = require('node:test');
const { DatabaseSync } = require('node:sqlite');
const {
  ORDER_STALE_AGE_MS,
  isEligiblePaymentFollowup,
  isEligibleCodPickupFollowup,
  isEligibleThankYouFollowup,
  hasOrderSinceLatestInbound,
} = require('../src/lib/order-followup-policy.cjs');

const now = Date.parse('2026-12-03T10:00:00.000Z');
const created30m = new Date(now - 31 * 60 * 1000).toISOString();
const created1h = new Date(now - 60 * 60 * 1000).toISOString();
const created3d = new Date(now - ORDER_STALE_AGE_MS - 24 * 60 * 60 * 1000).toISOString();

test('COD pickup nudge requires the pickup state, chat_ai source, and an unexpired order', () => {
  const eligible = { status: 'created', payment_method: 'cod', cod_state: 'menunggu_pickup', source: 'chat_ai', created_at: created1h, followup_sent_at: null };
  assert.equal(isEligibleCodPickupFollowup(eligible, now), true);
  assert.equal(isEligibleCodPickupFollowup({ ...eligible, cod_state: 'struk_terkirim' }, now), false);
  assert.equal(isEligibleCodPickupFollowup({ ...eligible, payment_method: 'transfer' }, now), false);
  assert.equal(isEligibleCodPickupFollowup({ ...eligible, status: 'completed' }, now), false);
  assert.equal(isEligibleCodPickupFollowup({ ...eligible, created_at: created3d }, now), false);
  assert.equal(isEligibleCodPickupFollowup({ ...eligible, followup_sent_at: '2026-12-03T09:30:00.000Z' }, now), false);
});

test('payment reminder excludes COD, terminal states, and orders past the existing two-day cutoff', () => {
  const eligible = { status: 'pending_payment', payment_method: 'transfer', created_at: created30m };
  assert.equal(isEligiblePaymentFollowup(eligible, now), true);
  assert.equal(isEligiblePaymentFollowup({ ...eligible, payment_method: 'cod' }, now), false);
  assert.equal(isEligiblePaymentFollowup({ ...eligible, status: 'paid' }, now), false);
  assert.equal(isEligiblePaymentFollowup({ ...eligible, created_at: created3d }, now), false);
});

test('thank-you remains limited to paid, not-yet-picked-up orders', () => {
  assert.equal(isEligibleThankYouFollowup({ status: 'paid', payment_method: 'transfer', paid_at: '2026-12-01T10:00:00Z', pickup_at: null }), true);
  assert.equal(isEligibleThankYouFollowup({ status: 'paid', payment_method: 'cod', paid_at: '2026-12-01T10:00:00Z', pickup_at: null }), false);
  assert.equal(isEligibleThankYouFollowup({ status: 'completed', paid_at: '2026-12-01T10:00:00Z', pickup_at: null }), false);
  assert.equal(isEligibleThankYouFollowup({ status: 'paid', paid_at: '2026-12-01T10:00:00Z', pickup_at: '2026-12-02T10:00:00Z' }), false);
});

test('generic sales nudges stop for an order created in the current conversation turn', () => {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE messages(conversation_id TEXT, direction TEXT, created_at TEXT); CREATE TABLE orders(customer_id TEXT, created_at TEXT);');
  db.prepare('INSERT INTO messages VALUES(?,?,?)').run('convo-new', 'in', '2026-12-03T09:00:00.000Z');
  db.prepare('INSERT INTO orders VALUES(?,?)').run('customer-a', '2026-12-03T09:00:01.000Z');
  assert.equal(hasOrderSinceLatestInbound(db, 'convo-new', 'customer-a'), true);
  db.prepare('UPDATE orders SET created_at=?').run('2026-12-02T09:00:00.000Z');
  assert.equal(hasOrderSinceLatestInbound(db, 'convo-new', 'customer-a'), false);
  db.close();
});
