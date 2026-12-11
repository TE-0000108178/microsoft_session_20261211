import { advanceTimer, durationFor, initialState, isValidState, progressForDay, remainingTime, transition } from './timer.mjs';

const STORAGE_KEY = 'pomodoro.state.v1';

function createSessionId() {
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function mountApp(document, {
  now = () => Date.now(),
  schedule = (callback) => setInterval(callback, 250),
  cancel = (id) => clearInterval(id),
  createId = createSessionId,
  getStorage = () => document.defaultView.localStorage,
} = {}) {
  let state = initialState();
  let storage;
  let blocked = false;
  const status = document.querySelector('#timer-heading');
  const display = document.querySelector('.timer-display');
  const time = document.querySelector('.timer-time');
  const ring = document.querySelector('.timer-ring-progress');
  const primary = document.querySelector('.button-primary');
  const reset = document.querySelector('.button-secondary');
  const count = document.querySelector('#completed-count');
  const focusTime = document.querySelector('#focus-time');
  const errorMessage = document.querySelector('#storage-error');

  function showError(message, error) {
    console.error(message, error);
    errorMessage.textContent = message;
    errorMessage.hidden = false;
  }

  function save() {
    try {
      storage.setItem(STORAGE_KEY, JSON.stringify(state));
      errorMessage.hidden = true;
    } catch (error) {
      showError('データを保存できません。ブラウザのストレージ設定を確認してください。', error);
    }
  }

  try {
    storage = getStorage();
    const saved = storage.getItem(STORAGE_KEY);
    if (saved !== null) {
      const restored = JSON.parse(saved);
      if (!isValidState(restored)) throw new Error('Invalid saved timer state');
      state = restored;
    }
  } catch (error) {
    blocked = true;
    showError('データを復元できません。ブラウザのストレージ設定や保存データを確認し、再読み込みしてください。', error);
  }

  function render(currentTime) {
    const remaining = remainingTime(state, currentTime);
    const seconds = Math.ceil(remaining / 1000);
    const minutes = Math.floor(seconds / 60);
    const secondPart = seconds % 60;
    time.textContent = `${String(minutes).padStart(2, '0')}:${String(secondPart).padStart(2, '0')}`;
    display.setAttribute('aria-label', `残り時間 ${minutes}分${secondPart}秒`);
    ring.style.strokeDashoffset = String(100 * (1 - remaining / durationFor(state.mode)));
    const mode = state.mode === 'work' ? '作業' : '休憩';
    status.textContent = {
      ready: `${mode}の準備`,
      running: `${mode}中`,
      paused: `${mode}を一時停止中`,
      completed: `${mode}完了`,
    }[state.status];
    primary.textContent = state.status === 'running' ? '一時停止'
      : state.status === 'completed' ? (state.mode === 'work' ? '休憩を開始' : '作業を開始')
        : state.status === 'paused' ? '再開' : '開始';
    primary.disabled = blocked;
    reset.disabled = blocked;
    const progress = progressForDay(state.records, currentTime);
    const totalMinutes = Math.floor(progress.durationMs / 60_000);
    const hours = Math.floor(totalMinutes / 60);
    count.textContent = String(progress.count);
    focusTime.textContent = hours > 0 ? `${hours}時間${totalMinutes % 60}分` : `${totalMinutes}分`;
  }

  function tick() {
    const currentTime = now();
    if (!blocked) {
      const next = advanceTimer(state, currentTime);
      if (next !== state) {
        state = next;
        save();
      }
    }
    render(currentTime);
  }

  function act(action) {
    if (blocked) return;
    const currentTime = now();
    const needsId = action === 'toggle' && (state.status === 'ready' || state.status === 'completed');
    let id;
    if (needsId) {
      try {
        id = createId();
      } catch (error) {
        showError('タイマーを開始できません。ブラウザの設定を確認してください。', error);
        return;
      }
    }
    const next = transition(state, action, currentTime, id);
    if (next !== state) {
      state = next;
      save();
    }
    render(currentTime);
  }

  const onPrimary = () => act('toggle');
  const onReset = () => act('reset');
  primary.addEventListener('click', onPrimary);
  reset.addEventListener('click', onReset);
  tick();
  const interval = schedule(tick);

  return {
    tick,
    destroy() {
      cancel(interval);
      primary.removeEventListener('click', onPrimary);
      reset.removeEventListener('click', onReset);
    },
  };
}

if (typeof document !== 'undefined') {
  mountApp(document);
}
