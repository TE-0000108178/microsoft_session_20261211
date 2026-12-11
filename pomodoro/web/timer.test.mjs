import assert from 'node:assert/strict';
import test from 'node:test';
import { advanceTimer, BREAK_DURATION, initialState, isValidState, progressForDay, remainingTime, transition, WORK_DURATION } from './timer.mjs';

test('作業タイマーの開始、一時停止、再開は経過時間を維持する', () => {
  let state = transition(initialState(), 'toggle', 1000, 'work-1');
  assert.equal(remainingTime(state, 11_000), WORK_DURATION - 10_000);
  state = transition(state, 'toggle', 11_000);
  assert.equal(state.status, 'paused');
  assert.equal(remainingTime(state, 100_000), WORK_DURATION - 10_000);
  state = transition(state, 'toggle', 100_000);
  assert.equal(remainingTime(state, 105_000), WORK_DURATION - 15_000);
});

test('リセットは現在の作業を初期状態に戻す', () => {
  const running = transition(initialState(), 'toggle', 1000, 'work-1');
  assert.deepEqual(transition(running, 'reset', 10_000), initialState());
});

test('終了予定時刻で完了し、表示更新が遅れても残り時間は負にならない', () => {
  const running = transition(initialState(), 'toggle', 1000, 'work-1');
  assert.equal(advanceTimer(running, 1000 + WORK_DURATION - 1).status, 'running');
  const completed = advanceTimer(running, 1000 + WORK_DURATION + 5000);
  assert.equal(completed.status, 'completed');
  assert.equal(remainingTime(completed, 0), 0);
  assert.equal(advanceTimer(completed, 1000 + WORK_DURATION + 6000), completed);
});

test('終了後に押された操作でタイマーを誤って再開しない', () => {
  const running = transition(initialState(), 'toggle', 0, 'work-1');
  assert.equal(transition(running, 'toggle', WORK_DURATION).status, 'completed');
});

test('作業完了後は手動で休憩を開始し、休憩後は作業に戻る', () => {
  const work = transition(initialState(), 'toggle', 0, 'work-1');
  const completedWork = advanceTimer(work, WORK_DURATION);
  assert.equal(completedWork.mode, 'work');
  const rest = transition(completedWork, 'toggle', WORK_DURATION + 10_000, 'break-1');
  assert.equal(rest.mode, 'break');
  assert.equal(rest.status, 'running');
  assert.equal(rest.endsAt, WORK_DURATION + 10_000 + BREAK_DURATION);
  const completedRest = advanceTimer(rest, rest.endsAt);
  const nextWork = transition(completedRest, 'toggle', rest.endsAt + 1000, 'work-2');
  assert.equal(nextWork.mode, 'work');
  assert.equal(remainingTime(nextWork, rest.endsAt + 1000), WORK_DURATION);
});

test('休憩のリセットは休憩時間を初期状態に戻す', () => {
  const rest = transition(initialState('break'), 'toggle', 0, 'break-1');
  assert.deepEqual(transition(rest, 'reset', 1000), initialState('break'));
});

test('完了した作業だけを予定終了時刻で一度記録し、リセットでも保持する', () => {
  const work = transition(initialState(), 'toggle', 0, 'work-1');
  const completed = advanceTimer(work, WORK_DURATION + 100_000);
  assert.deepEqual(completed.records, [{ id: 'work-1', completedAt: WORK_DURATION, durationMs: WORK_DURATION }]);
  assert.equal(advanceTimer(completed, WORK_DURATION + 200_000).records.length, 1);
  const rest = transition(completed, 'toggle', WORK_DURATION + 100_000, 'break-1');
  const finishedRest = advanceTimer(rest, rest.endsAt);
  assert.deepEqual(finishedRest.records, completed.records);
  assert.deepEqual(transition(finishedRest, 'reset', rest.endsAt).records, completed.records);
});

test('終了直後にリセットしても完了した作業を記録する', () => {
  const work = transition(initialState(), 'toggle', 0, 'work-1');
  const reset = transition(work, 'reset', WORK_DURATION);
  assert.equal(reset.status, 'ready');
  assert.deepEqual(reset.records, [{ id: 'work-1', completedAt: WORK_DURATION, durationMs: WORK_DURATION }]);
});

test('日付をまたいだ作業はローカル時刻の完了日に集計する', () => {
  const midnight = new Date(2026, 0, 2).getTime();
  const work = transition(initialState(), 'toggle', midnight - 10 * 60_000, 'work-1');
  const completed = advanceTimer(work, midnight + WORK_DURATION);
  assert.deepEqual(progressForDay(completed.records, midnight - 1), { count: 0, durationMs: 0 });
  assert.deepEqual(progressForDay(completed.records, midnight), { count: 1, durationMs: WORK_DURATION });
  assert.deepEqual(progressForDay(completed.records, new Date(2026, 0, 3).getTime()), { count: 0, durationMs: 0 });
});

test('保存状態の不整合や重複した履歴を拒否する', () => {
  const running = transition(initialState(), 'toggle', 0, 'work-1');
  const completed = advanceTimer(running, WORK_DURATION);
  assert.equal(isValidState(running), true);
  assert.equal(isValidState(completed), true);
  assert.equal(isValidState({ ...running, endsAt: null }), false);
  assert.equal(isValidState({ ...completed, records: [] }), false);
  assert.equal(isValidState({ ...completed, records: [...completed.records, ...completed.records] }), false);
  assert.equal(isValidState({ ...running, remainingMs: -1 }), false);
});
