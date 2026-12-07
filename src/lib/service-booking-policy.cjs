'use strict';

const BOOKING_FOLLOWUP1_DELAY_MS = 8 * 60 * 1000;

/** Existing booking schedule: first reminder after 8m, second next day 13:00 WITA. */
function computeFollowUpTimes(fromIso) {
  const base = new Date(fromIso);
  if (Number.isNaN(base.getTime())) throw new TypeError('Invalid follow-up base time');
  const fu1 = new Date(base.getTime() + BOOKING_FOLLOWUP1_DELAY_MS);
  const next = new Date(base.getTime() + 24 * 60 * 60 * 1000);
  next.setUTCHours(5, 0, 0, 0); // 13:00 WITA
  if (next.getTime() <= base.getTime()) next.setUTCDate(next.getUTCDate() + 1);
  return { fu1: fu1.toISOString(), fu2: next.toISOString() };
}

/** Preserve stage order if the worker was offline past both scheduled stages. */
function rescheduleStage2IfAlreadyDue(stage2At, nowIso) {
  if (!stage2At) return stage2At;
  const due = Date.parse(stage2At);
  const now = Date.parse(nowIso);
  if (!Number.isFinite(due) || !Number.isFinite(now) || due > now) return stage2At;
  return computeFollowUpTimes(nowIso).fu2;
}

module.exports = { BOOKING_FOLLOWUP1_DELAY_MS, computeFollowUpTimes, rescheduleStage2IfAlreadyDue };
