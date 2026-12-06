// Run from the repository root with node --test app/test/gold_miner.test.mjs.
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  acceptsGoldMinerView, GoldMinerClock, goldMinerAction, goldMinerHookPose, goldMinerObjectX, goldMinerPendingAfterView,
} from '../src/goldMiner.ts';

const swing = {
  phase: 'swing', angle: 0, direction: 1, started_ms: 3000,
  ends_ms: null, from_length: 18, to_length: 18, cargo: null,
};
const game = (extra = {}) => ({
  match_id: 'mine-a', revision: 5, stage: 1, stage_count: 3, phase: 'mining',
  elapsed_ms: 3000, phase_end_ms: 48000, width: 480, height: 640, pivot: [240, 44],
  sweep_degrees: 58, sweep_period_ms: 5200, your_seat: 0, solo: true, target: 500,
  objects: [], hook: swing, stage_score: 0, score: 0, stage_scores: [], releases_left: 1,
  can_cast: true, can_release: false, standings: [], last_gain: null, reason: null,
  finished: false, paused: false, ...extra,
});

test('a cave mouse patrol reflects at both ends of its lane and mirrors with the layout', () => {
  const mouse = { x: 300, motion_started_ms: 3000, patrol_span: 48, patrol_turn_ms: 600 };
  assert.deepEqual([2800, 3300, 3600, 4200, 4800, 5400].map(time => goldMinerObjectX(mouse, time)),
    [300, 324, 348, 300, 252, 300]);
  assert.equal(goldMinerObjectX({ ...mouse, x: 180, patrol_span: -48 }, 3300), 156);
});

test('the clock uses server time at the sample midpoint and prefers the recent fastest round trip', () => {
  const clock = new GoldMinerClock();
  clock.observe(1000, false, 5000);
  assert.equal(clock.read(5300), 1300);
  clock.sample(1200, false, 5100, 5300);
  clock.sample(1500, false, 5500, 5540);
  clock.sample(1880, false, 5600, 6000);
  assert.equal(clock.read(6100), 2080);
  assert.equal(clock.castLead(6100), 20);
  assert.equal(clock.castLead(27000), 0);
});

test('the clock caps travel-time compensation and freezes through a pause', () => {
  const clock = new GoldMinerClock();
  clock.observe(2000, false, 5000);
  clock.sample(2200, false, 5000, 5400);
  assert.equal(clock.castLead(5500), 120);
  clock.observe(2520, true, 5500);
  assert.equal(clock.read(8000), 2520);
  assert.equal(clock.castLead(8000), 0);
  clock.observe(2520, false, 8200);
  assert.equal(clock.read(8230), 2550);
});

test('the aim reflects at each end of the sweep and resumes from an arbitrary direction', () => {
  const view = game();
  assert.deepEqual(goldMinerHookPose(view, 4300), { angle: 58, length: 18 });
  assert.deepEqual(goldMinerHookPose(view, 5600), { angle: 0, length: 18 });
  assert.deepEqual(goldMinerHookPose(view, 6900), { angle: -58, length: 18 });
  const resumed = game({ hook: { ...swing, angle: 29, direction: -1, started_ms: 8000 } });
  assert.deepEqual(goldMinerHookPose(resumed, 8650), { angle: 0, length: 18 });
  assert.deepEqual(goldMinerHookPose(game({ phase: 'countdown' }), 3900), { angle: 0, length: 18 });
});

test('an observed motion segment interpolates without playing beyond its endpoints or the layer deadline', () => {
  const view = game({ hook: { ...swing, phase: 'extend', angle: -24, ends_ms: 3500, to_length: 218 } });
  assert.deepEqual(goldMinerHookPose(view, 2900), { angle: -24, length: 18 });
  assert.deepEqual(goldMinerHookPose(view, 3250), { angle: -24, length: 118 });
  assert.deepEqual(goldMinerHookPose(view, 3600), { angle: -24, length: 218 });
  assert.deepEqual(goldMinerHookPose({ ...view, phase_end_ms: 3250 }, 3600), { angle: -24, length: 118 });
});

test('action packets contain only the match, layer and id and respect the authoritative action flags', () => {
  assert.deepEqual(goldMinerAction(game(), 'cast', 'a-1', 4000), {
    type: 'gold_miner_cast', match_id: 'mine-a', stage: 1, action_id: 'a-1',
  });
  assert.equal(goldMinerAction(game(), 'release', 'a-2', 4000), null);
  assert.deepEqual(goldMinerAction(game({ can_cast: false, can_release: true }), 'release', 'b-1', 4000), {
    type: 'gold_miner_release', match_id: 'mine-a', stage: 1, action_id: 'b-1',
  });
});

test('a stale action affordance cannot submit on the deadline, during a pause, or between layers', () => {
  assert.equal(goldMinerAction(game(), 'cast', 'a', 48000), null);
  assert.equal(goldMinerAction(game({ paused: true }), 'cast', 'a', 3010), null);
  assert.equal(goldMinerAction(game({ phase: 'intermission' }), 'cast', 'a', 3010), null);
  assert.equal(goldMinerAction(game({ finished: true }), 'cast', 'a', 3010), null);
});

test('views from an older revision or different live match cannot replace the current match', () => {
  assert.equal(acceptsGoldMinerView(game(), game({ revision: 4 }), 'gold_miner_state'), false);
  assert.equal(acceptsGoldMinerView(game(), game({ match_id: 'mine-b' }), 'gold_miner_state'), false);
  assert.equal(acceptsGoldMinerView(game({ finished: true }), game({ revision: 6 }), 'sync'), false);
  assert.equal(acceptsGoldMinerView(game(), game({ match_id: 'mine-b' }), 'game_start'), true);
  assert.equal(acceptsGoldMinerView(game(), game({ match_id: 'mine-b' }), 'sync'), true);
});

test('other players scoring do not clear a local preview while its ack, a layer change, or sync does', () => {
  const pending = { action: goldMinerAction(game(), 'cast', 'a', 4000), preview: { angle: 45, startedAt: 1000 } };
  const later = game({ revision: 6 });
  assert.equal(goldMinerPendingAfterView(pending, later, 'gold_miner_state', 'other'), pending);
  assert.equal(goldMinerPendingAfterView(pending, later, 'gold_miner_state', 'a'), null);
  assert.equal(goldMinerPendingAfterView(pending, { ...later, stage: 2 }, 'gold_miner_state'), null);
  assert.equal(goldMinerPendingAfterView(pending, later, 'sync'), null);
});
