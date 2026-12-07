const assert = require('node:assert/strict');
const { test } = require('node:test');
const { computeFollowUpTimes, rescheduleStage2IfAlreadyDue } = require('../src/lib/service-booking-policy.cjs');

test('booking location reminders retain the configured 8-minute and next-day 13:00 WITA schedule', () => {
  assert.deepEqual(computeFollowUpTimes('2026-12-03T10:00:00.000Z'), {
    fu1: '2026-12-03T10:08:00.000Z',
    fu2: '2026-12-04T05:00:00.000Z',
  });
});

test('a delayed first booking reminder pushes an already-overdue second stage to the next scheduled day', () => {
  const now = '2026-12-05T10:00:00.000Z';
  const delayed = '2026-12-04T05:00:00.000Z';
  assert.equal(rescheduleStage2IfAlreadyDue(delayed, now), '2026-12-06T05:00:00.000Z');
  const future = '2026-12-06T05:00:00.000Z';
  assert.equal(rescheduleStage2IfAlreadyDue(future, now), future);
});
