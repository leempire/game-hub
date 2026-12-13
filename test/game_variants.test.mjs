import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import test from 'node:test';
import { replayStepCount, snapshotAtStep } from '../app/src/replay.ts';
import { mountGame } from './game_screen_harness.mjs';
const require = createRequire(new URL('../app/package.json', import.meta.url));
const ts = require('typescript');
const theme = require('../app/src/theme.ts');
const blank = (rows, cols = rows) => Array.from({ length: rows }, () => Array(cols).fill(0));
const state = (size, extra = {}) => ({ board_size: size, board: blank(size), moves: [], next: 'black', your_color: 'black', winner: null, reason: null, legal: [], ...extra });

for (const os of ['android', 'web']) {
  test(`${os}: 2048 只展示自己的合并加分，撤销和快照会清除`, () => {
    const board = [[2, 2, 0, 0], ...blank(3, 4)];
    const initial = { board, score: 0, max_tile: 2, move_count: 0, player_count: 1, winner: null, your_color: 'blue' };
    const screen = mountGame('Game2048', initial, { os, game: '2048' });
    assert.match(screen.render(), /分数 0/);
    screen.receive('move2048', { user_id: 2, score: 8, score_gained: 8 });
    assert.equal(screen.count('g2048-score-gain'), 0);
    screen.receive('move2048', { user_id: 1, board, score: 0, score_gained: 0 });
    assert.equal(screen.count('g2048-score-gain'), 0);
    const merged = [[4, 0, 0, 2], ...blank(3, 4)];
    assert.match(screen.receive('move2048', { user_id: 1, board: merged, score: 4, score_gained: 4 }), /分数 4/);
    assert.equal(screen.get('g2048-score-gain').accessibilityLabel, '本次加 4 分');
    screen.receive('undo2048', { board, score: 0, move_count: 0 });
    assert.equal(screen.count('g2048-score-gain'), 0);
    screen.receive('move2048', { user_id: 1, board: merged, score: 4, score_gained: 4 });
    assert.ok(screen.get('g2048-score-gain'));
    screen.receive('sync', { game: { ...initial, board: merged, score: 4 } });
    assert.equal(screen.count('g2048-score-gain'), 0);
  });
  test(`${os}: 扫雷快开响应共享旗数，问号不算旗`, () => {
    const mine = mountGame('Mine', {
      game: 'minesweeper', width: 3, height: 3, mines: 2, lives: 1, started: true, finished: false,
      revealed: [[1, 1, 2]], flagged: [[0, 0]], questioned: [[2, 1]],
      players: { 0: { alive: true, lives_left: 1, revealed_count: 1 } },
    }, { os, game: 'minesweeper' });
    assert.equal(mine.count('mine-chord-'), 0);
    mine.press('mine-cell-1-1');
    assert.deepEqual(mine.notices.at(-1), ['周围已插 1 / 2 面旗']);
    assert.equal(mine.calls.length, 0);

    mine.receive('flagged', { x: 0, y: 2, state: 'flag', seat: 1 });
    assert.ok(mine.get('mine-chord-1-1'));
    assert.match(mine.get('mine-cell-1-1').accessibilityLabel, /可快开/);
    mine.press('mine-cell-1-1');
    assert.equal(JSON.stringify(mine.calls), JSON.stringify([{ type: 'chord', x: 1, y: 1 }]));

    mine.receive('flagged', { x: 0, y: 2, state: 'question', seat: 1 });
    assert.equal(mine.count('mine-chord-'), 0);
    assert.match(mine.get('mine-cell-0-2').accessibilityLabel, /问号/);
  });
  test(`${os}: 19路五子棋和6/10路翻转棋按权威尺寸渲染`, () => {
    const gomoku = mountGame('Gomoku', state(19), { os, game: 'gomoku' });
    assert.equal(gomoku.count('gomoku-cell-'), 361);
    for (const size of [6, 10]) {
      const reversi = mountGame('Reversi', state(size, { legal: [[size - 1, size - 1]], score: { black: 0, white: 0 } }), { os, game: 'reversi' });
      assert.equal(reversi.count('cell-'), size * size);
      assert.equal(reversi.get('cell-0-0').disabled, true);
      assert.equal(reversi.get(`cell-${size - 1}-${size - 1}`).disabled, false);
      reversi.press(`cell-${size - 1}-${size - 1}`);
      assert.equal(JSON.stringify(reversi.calls), JSON.stringify([['move', size - 1, size - 1]]));
    }
  });
  test(`${os}: PopOut只显示权威动作并采用服务端完整board`, () => {
    const board = blank(6, 7); board[5][0] = 1; board[4][0] = 2;
    const view = mountGame('ConnectFour', { ...state(7), rows: 6, cols: 7, board, popout: true, legal_actions: [{ action: 'pop', col: 0 }] }, { os, game: 'connect4' });
    assert.equal(view.get('c4-pop-0').disabled, false);
    assert.equal(view.get('c4-pop-1').disabled, true);
    view.press('c4-pop-0');
    assert.equal(JSON.stringify(view.calls), JSON.stringify([['drop', 0, 'pop']]));
    view.receive('move', { action: 'pop', x: 0, y: 5, color: 'black', next: 'white', board: blank(6, 7), legal_actions: [] });
    assert.equal(view.count('c4-disc-'), 0);
  });
  test(`${os}: 象棋悔棋由can_undo控制，完整xiangqi_state刷新棋盘和记谱`, () => {
    const board = Array.from({ length: 10 }, () => Array(9).fill(null)); board[9][4] = 'K'; board[0][4] = 'k';
    const room = { game: 'xiangqi', host_id: 1, players: [{ id: 1, username: 'human' }, { id: 2, username: 'bot', is_bot: true }], settings: [{ key: 'allow_undo', value: true }] };
    const game = { rows: 10, cols: 9, board, moves: [{ from: [7, 1], to: [4, 1], piece: 'C', captured: null, notation: '炮八进三' }], next: 'red', your_color: 'red', winner: null, reason: null, check: false, last_move: null, legal: [], can_undo: true };
    const view = mountGame('Xiangqi', game, { os, game: 'xiangqi', room });
    assert.match(view.render(), /炮八进三/);
    view.press('xiangqi-undo'); view.press('xiangqi-undo');
    assert.equal(JSON.stringify(view.calls), JSON.stringify([['undo']]));
    const html = view.receive('xiangqi_state', { game: { ...game, moves: [], can_undo: false, revision: 2 } });
    assert.ok(!html.includes('炮八进三'));
    assert.equal(view.get('xiangqi-undo').disabled, true);
  });
}

test('象棋回放逆向还原吃子、缺少旧记谱时仍可逐手查看', () => {
  const board = Array.from({ length: 10 }, () => Array(9).fill(null));
  board[0][1] = 'C'; board[2][1] = 'c'; board[5][7] = 'c';
  const snapshot = { game: 'xiangqi', board, winner: 'red', reason: 'resign', moves: [
    { from: [7, 1], to: [4, 1], piece: 'C', captured: null },
    { from: [2, 7], to: [5, 7], piece: 'c', captured: null, notation: '炮8进3' },
    { from: [4, 1], to: [0, 1], piece: 'C', captured: 'n', notation: '炮八进四' },
  ] };
  assert.equal(replayStepCount(snapshot), 3);
  const start = snapshotAtStep(snapshot, 0);
  assert.equal(start.board[0][1], 'n');
  assert.equal(start.board[7][1], 'C');
  assert.equal(start.board[2][7], 'c');
  assert.equal(start.board[4][1], null);
  const middle = snapshotAtStep(snapshot, 1);
  assert.equal(middle.moves.length, 1);
  assert.equal(middle.board[4][1], 'C');
  assert.equal(middle.board[0][1], 'n');
  assert.equal(middle.winner, null);
  assert.equal(middle.reason, null);
  assert.equal(snapshotAtStep(snapshot, 3), snapshot);
  assert.equal(snapshot.board[0][1], 'C');
  const legacy = { ...snapshot, moves: undefined };
  assert.equal(replayStepCount(legacy), 0);
  assert.equal(snapshotAtStep(legacy, 0), legacy);
});

test('军棋战绩逐手还原攻击方阵亡、吃子、同归于尽和走空格', () => {
  const red = p => ({ c: 'red', p });
  const black = p => ({ c: 'black', p });
  const board = Array.from({ length: 4 }, () => Array(5).fill(null));
  board[1][0] = red('junzhang'); board[1][4] = black('gongbing');
  const snapshot = { game: 'luzhanqi', mode: 'hidden', board, winner: 'red', reason: 'surrender', moves: [
    { from: [2, 0], to: [1, 0], piece: 'junzhang', captured: 'lianzhang', outcome: 'defender_dies' },
    { from: [0, 1], to: [1, 0], piece: 'paizhang', captured: 'junzhang', outcome: 'attacker_dies' },
    { from: [3, 2], to: [1, 2], piece: 'zhadan', captured: 'yingzhang', outcome: 'both_die' },
    { from: [0, 4], to: [1, 4], piece: 'gongbing', captured: null, outcome: null },
  ] };
  assert.equal(replayStepCount(snapshot), 4);
  const start = snapshotAtStep(snapshot, 0);
  assert.deepEqual(start.board[1][0], black('lianzhang'));
  assert.deepEqual(start.board[2][0], red('junzhang'));
  const first = snapshotAtStep(snapshot, 1);
  assert.deepEqual(first.board[0][1], black('paizhang'));
  assert.deepEqual(first.board[1][0], red('junzhang'));
  const second = snapshotAtStep(snapshot, 2);
  assert.equal(second.board[0][1], null);
  assert.deepEqual(second.board[3][2], red('zhadan'));
  assert.deepEqual(second.board[1][2], black('yingzhang'));
  const third = snapshotAtStep(snapshot, 3);
  assert.equal(third.board[3][2], null);
  assert.equal(third.board[1][2], null);
  assert.deepEqual(third.board[0][4], black('gongbing'));
  assert.equal(third.board[1][4], null);
  assert.equal(third.winner, null);
  assert.equal(third.moves.length, 3);
  assert.equal(snapshotAtStep(snapshot, 4), snapshot);
  assert.equal(snapshot.board[0][1], null);
  const legacy = { ...snapshot, moves: [{ ...snapshot.moves[0], outcome: undefined }] };
  assert.equal(replayStepCount(legacy), 0);
  assert.equal(snapshotAtStep(legacy, 0), legacy);
});

test('终极井字棋回放还原指定盘、同手封盘和自由选盘，并保留权威终局', () => {
  const boards = blank(9);
  boards[0] = [1, 1, 1, 0, 0, 0, 0, 0, 0];
  boards[1][0] = 2; boards[2][0] = 2; boards[8][0] = 2;
  const snapshot = { game: 'uttt', boards, local_results: [1, 0, 0, 0, 0, 0, 0, 0, 0],
    winner: 'black', reason: 'resign', active_board: null, moves: [
      { board: 0, cell: 1, color: 'black' }, { board: 1, cell: 0, color: 'white' },
      { board: 0, cell: 2, color: 'black' }, { board: 2, cell: 0, color: 'white' },
      { board: 0, cell: 0, color: 'black' }, { board: 8, cell: 0, color: 'white' },
    ] };
  assert.equal(replayStepCount(snapshot), 6);
  assert.deepEqual(snapshotAtStep(snapshot, 0).boards, blank(9));
  assert.equal(snapshotAtStep(snapshot, 1).active_board, 1);
  const beforeClosure = snapshotAtStep(snapshot, 4);
  assert.equal(beforeClosure.active_board, 0);
  assert.equal(beforeClosure.local_results[0], 0);
  const afterClosure = snapshotAtStep(snapshot, 5);
  assert.equal(afterClosure.active_board, null);
  assert.equal(afterClosure.local_results[0], 1);
  assert.equal(afterClosure.last_move, snapshot.moves[4]);
  assert.equal(afterClosure.winner, null);
  assert.equal(afterClosure.reason, null);
  assert.equal(snapshotAtStep(snapshot, 6), snapshot);
  for (const moves of [undefined, snapshot.moves.slice(-1)]) {
    const legacy = { ...snapshot, moves };
    assert.equal(replayStepCount(legacy), 0);
    assert.equal(snapshotAtStep(legacy, 0), legacy);
  }
});

test('PopOut回放逐手移底重排，且动态翻转棋从对应中央四子起步', () => {
  const snap = { game: 'connect4', rows: 6, cols: 7, moves: [
    { x: 0, y: 5, color: 'black' }, { x: 0, y: 4, color: 'white' }, { x: 0, y: 5, color: 'black', action: 'pop' },
  ] };
  assert.equal(snapshotAtStep(snap, 2).board[5][0], 1);
  const popped = snapshotAtStep(snap, 3).board;
  assert.equal(popped[5][0], 2); assert.equal(popped[4][0], 0);
  for (const size of [6, 10]) {
    const initial = snapshotAtStep({ game: 'reversi', board_size: size, moves: [] }, 0).board;
    assert.equal(initial.flat().filter(Boolean).length, 4);
    assert.equal(initial[size / 2][size / 2], 2);
  }
});

test('棋钟只绘制权威剩余值和单段读秒，暂停不扣时且不推断胜负', () => {
  const source = ts.transpileModule(readFileSync(new URL('../app/src/GameClock.tsx', import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React } }).outputText;
  const exports = {};
  runInNewContext(source, { exports, require: name => name === 'react' ? {} : name === 'react-native' ? { StyleSheet: { create: value => value } } : theme });
  const clock = { remaining_ms: { red: 1000, black: 0 }, turn: 'red', period_ms: 10000, period_left_ms: 10000, expired: null, paused: false, receivedAt: 100 };
  const values = exports.clockValues(clock, 2600);
  assert.equal(values[0].milliseconds, 8500); assert.equal(values[0].inPeriod, true);
  assert.equal(values[1].milliseconds, 10000);
  assert.equal(exports.clockValues({ ...clock, paused: true }, 2600)[0].milliseconds, 1000);
  assert.equal(exports.clockValues({ ...clock, remaining_ms: { red: 0 }, period_left_ms: 3500, paused: true }, 2600)[0].milliseconds, 3500);
  assert.equal(exports.clockValues({ ...clock, remaining_ms: { red: 0 }, period_left_ms: 0, expired: 'red' }, 2600)[0].milliseconds, 0);
  assert.equal(clock.expired, null);
});

test('军棋布阵剩余值与终局真相由服务端提供，客户端不提前揭牌', () => {
  const fixture = JSON.parse(execFileSync('python', ['-c', `
import json
from app.game import luzhanqi
s=luzhanqi.create_game(mode='hidden');s['player_colors']={1:'red',2:'black'}
view=luzhanqi.game_to_sync(s,1);view['setup_remaining_ms']=30000
print(json.dumps(view))
`], { cwd: fileURLToPath(new URL('../server', import.meta.url)), encoding: 'utf8' }));
  const view = mountGame('Luzhanqi', fixture, { game: 'luzhanqi' });
  assert.ok(view.get('luzhanqi-setup-countdown'));
  assert.ok(!view.get('lz-truth-board'));
  view.receive('setup_left', { remaining_ms: 10000 });
  view.receive('game_over', { winner: 'red', reason: 'surrender' });
  view.receive('luzhanqi_state', { game: { ...fixture, phase: 'playing', truth_available: true, winner: 'red' } });
  assert.ok(view.get('lz-truth-board'));
});

for (const os of ['android', 'web']) {
  test(`${os}: UNO质疑与抓漏喊完全按逐人can字段显示，累计分区分单局与整赛`, () => {
    const fixture = JSON.parse(execFileSync('python', ['-c', `
import json
from app.game import uno
s=uno.create_game([1,2]);print(json.dumps(uno.game_to_sync(s,1)))
`], { cwd: fileURLToPath(new URL('../server', import.meta.url)), encoding: 'utf8' }));
    const view = mountGame('Uno', { ...fixture, can_challenge_wild4: true, catch_uno_targets: [1] }, { os, game: 'uno' });
    view.press('uno-challenge-wild4'); view.press('uno-catch-1');
    assert.equal(JSON.stringify(view.calls), JSON.stringify([['challenge'], ['catch', 1]]));
    view.receive('uno_state', { game: { ...fixture, can_challenge_wild4: false, catch_uno_targets: [] } });
    assert.ok(!view.get('uno-challenge-wild4')); assert.ok(!view.get('uno-catch-1'));
    const html = view.receive('game_over', { winner: 0, reason: 'emptied', ranking: [], series: {
      target: 500, scores: { 1: 150, 2: 0 }, user_ids: [1, 2], rounds: 1, finished: false, winners: [],
    } });
    assert.match(html, /本局结束，系列赛继续/); assert.match(html, /150 分/);
  });
}

test('UNO 鼠标悬停、触屏长按和普通点击都能查看不可出的手牌', () => {
  const game = {
    num_players: 2, seat_uids: [1, 2], your_seat: 0, out: [], turn: 1,
    next_seat: 0, winner: null, finished: false, hand: ['W+RO'], playable: [],
    hand_effects: { 'W+RO': '下家选色，摸到该色后停一轮' },
  };
  const view = mountGame('Uno', game, { game: 'uno' });
  const card = view.get('u-card-0');
  card.onHoverIn(); view.render();
  assert.equal(view.get('u-hand-effect').children, game.hand_effects['W+RO']);
  card.onHoverOut(); view.render();
  assert.ok(!view.get('u-hand-effect'));
  card.onPressIn(); card.onLongPress(); view.render();
  assert.equal(view.get('u-hand-effect').children, game.hand_effects['W+RO']);
  card.onPressOut(); view.render();
  assert.ok(!view.get('u-hand-effect'));
  // 某些触屏路径长按后仍补发 onPress；不能把牌打出去，也不能再弹提示。
  card.onPress(); view.render();
  assert.ok(!view.get('u-hand-effect'));
  // 新的一次点击要能看到牌效反馈。
  card.onPressIn(); card.onPress(); view.render();
  assert.equal(view.get('u-hand-effect').children, game.hand_effects['W+RO']);
  assert.deepEqual(view.calls, []);
});

for (const { turn, playable, jumpable, id } of [
  { turn: 0, playable: ['R5'], jumpable: [], id: 'u-play-0' },
  { turn: 1, playable: [], jumpable: ['R5'], id: 'u-jump-0' },
]) {
  test(`UNO 查看模式拦住 ${id}，恢复后发送同一张牌`, () => {
    const game = {
      num_players: 2, seat_uids: [1, 2], your_seat: 0, out: [], turn, next_seat: 1,
      winner: null, finished: false, hand: ['R5'], playable, jumpable,
      hand_effects: { R5: '跟红色或 5' },
    };
    const view = mountGame('Uno', game, { game: 'uno' });
    view.press('u-inspect-hand');
    view.press(id);
    assert.equal(view.get('u-hand-effect').children, game.hand_effects.R5);
    assert.deepEqual(view.calls, []);
    view.press('u-inspect-hand');
    assert.ok(!view.get('u-hand-effect'));
    view.press(id);
    assert.deepEqual(view.calls, [['unoPlay', 'R5', undefined, turn === 1]]);
  });
}

test('UNO 牌桌箭头按当前座位和服务端下家改变指向', () => {
  const room = { game: 'uno', status: 'playing', host_id: 1, players: [
    { id: 1, username: 'host', connected: true }, { id: 2, username: 'peer', connected: true },
    { id: 3, username: 'third', connected: true },
  ] };
  const game = { num_players: 3, seat_uids: [1, 2, 3], your_seat: 0,
    winner: null, finished: false, out: [], turn: 0, next_seat: 1 };
  const view = mountGame('Uno', game, { game: 'uno', room });
  assert.equal(view.get('u-direction-head').name, 'caret-forward');
  assert.match(view.get('u-direction-arrow').accessibilityLabel, /我.*peer/);
  const html = view.receive('uno_state', { ...game, turn: 2, next_seat: 0, out: [1] });
  assert.equal(view.get('u-direction-head').name, 'caret-back');
  assert.match(view.get('u-direction-arrow').accessibilityLabel, /third.*我/);
  assert.doesNotMatch(html, /顺时针|逆时针/);
  view.receive('uno_state', { ...game, finished: true, next_seat: null });
  assert.ok(!view.get('u-direction-arrow'));
});

test('19路五子棋触摸命中最末格，禁手合法清单拒绝其他空格', () => {
  const view = mountGame('Gomoku', state(19, { forbidden: true, legal: [[18, 18]] }), { game: 'gomoku' });
  function tap(x, y) {
    const cell = view.get('gomoku-cell-18-18').style.at(-1).width;
    const event = { nativeEvent: { locationX: (x + 0.5) * cell, locationY: (y + 0.5) * cell, touches: [] } };
    view.handlers[0].onPanResponderGrant(event); view.handlers[0].onPanResponderRelease(event); view.render();
  }
  tap(0, 0); tap(0, 0);
  assert.equal(view.calls.length, 0); assert.ok(view.notices.length > 0);
  tap(18, 18); tap(18, 18);
  assert.equal(JSON.stringify(view.calls), JSON.stringify([['move', 18, 18]]));
});

test('飞行棋队伍身份和胜队来自payload，动画时长采用animation_scale', () => {
  const fixture = JSON.parse(execFileSync('python', ['-c', `
import json
from app.game import ludo
s=ludo.create_game(4,teams='2v2',animation_speed='fast');print(json.dumps(ludo.game_to_sync(s)))
`], { cwd: fileURLToPath(new URL('../server', import.meta.url)), encoding: 'utf8' }));
  fixture.your_seat = 0;
  const room = { game: 'ludo', host_id: 1, players: Array.from({ length: 4 }, (_, seat) => ({ id: seat + 1, username: `player${seat + 1}` })) };
  const view = mountGame('Ludo', fixture, { game: 'ludo', room });
  assert.match(view.render(), /第 1 队/); assert.match(view.render(), /第 2 队/);
  view.animations.length = 0;
  view.receive('piece_moved', { seat: 0, piece_id: 0, old_progress: -1, new_progress: 0, dice: 6,
    path: [0], segments: [{ from: -1, to: 0, kind: 'walk' }], captures: [], current_seat: 1, finished: false });
  assert.ok(view.animations.some(config => config.duration === 115 * fixture.animation_scale));
  const html = view.receive('game_over', { winner_team: 1, ranking: [], reason: 'team_finished' });
  assert.match(html, /第 2 队获胜/);
});
