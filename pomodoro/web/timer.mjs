export const WORK_DURATION = 25 * 60 * 1000;
export const BREAK_DURATION = 5 * 60 * 1000;

export function durationFor(mode) {
  if (mode === 'work') return WORK_DURATION;
  if (mode === 'break') return BREAK_DURATION;
  throw new Error(`Unknown timer mode: ${mode}`);
}

export function initialState(mode = 'work', records = []) {
  return { mode, status: 'ready', remainingMs: durationFor(mode), endsAt: null, sessionId: null, records };
}

export function isValidState(state) {
  if (!state || typeof state !== 'object' || !['work', 'break'].includes(state.mode)
    || !['ready', 'running', 'paused', 'completed'].includes(state.status)
    || !Array.isArray(state.records)) return false;

  const duration = durationFor(state.mode);
  const validTime = (value) => Number.isSafeInteger(value) && !Number.isNaN(new Date(value).getTime());
  if (!Number.isSafeInteger(state.remainingMs) || state.remainingMs < 0 || state.remainingMs > duration) return false;
  if (state.status === 'ready') {
    if (state.remainingMs !== duration || state.sessionId !== null || state.endsAt !== null) return false;
  } else {
    if (typeof state.sessionId !== 'string' || state.sessionId.length === 0) return false;
    if (state.status === 'running') {
      if (!validTime(state.endsAt) || state.remainingMs === 0) return false;
    } else if (state.endsAt !== null) return false;
    if (state.status === 'paused' && state.remainingMs === 0) return false;
    if (state.status === 'completed' && state.remainingMs !== 0) return false;
  }

  const ids = new Set();
  for (const record of state.records) {
    if (!record || typeof record.id !== 'string' || record.id.length === 0 || ids.has(record.id)
      || !validTime(record.completedAt) || record.durationMs !== WORK_DURATION) return false;
    ids.add(record.id);
  }
  if (state.mode === 'work' && state.status === 'completed' && !ids.has(state.sessionId)) return false;
  if (state.mode === 'work' && ['running', 'paused'].includes(state.status) && ids.has(state.sessionId)) return false;
  return true;
}

export function remainingTime(state, now) {
  return state.status === 'running'
    ? Math.max(0, Math.min(durationFor(state.mode), state.endsAt - now))
    : state.remainingMs;
}

export function advanceTimer(state, now) {
  if (state.status === 'running' && now >= state.endsAt) {
    const records = state.mode === 'work' && !state.records.some((record) => record.id === state.sessionId)
      ? [...state.records, { id: state.sessionId, completedAt: state.endsAt, durationMs: WORK_DURATION }]
      : state.records;
    return { ...state, status: 'completed', remainingMs: 0, endsAt: null, records };
  }
  return state;
}

export function transition(state, action, now, newSessionId) {
  const current = advanceTimer(state, now);
  if (action === 'reset') {
    return initialState(current.mode, current.records);
  }
  if (action !== 'toggle') {
    throw new Error(`Unknown timer action: ${action}`);
  }
  if (current !== state) {
    return current;
  }
  if (current.status === 'running') {
    return { ...current, status: 'paused', remainingMs: remainingTime(current, now), endsAt: null };
  }
  if (current.status === 'paused') {
    return { ...current, status: 'running', endsAt: now + current.remainingMs };
  }
  if (current.status === 'ready' || current.status === 'completed') {
    if (typeof newSessionId !== 'string' || newSessionId.length === 0) {
      throw new Error('A session ID is required to start a timer');
    }
    const next = current.status === 'completed'
      ? initialState(current.mode === 'work' ? 'break' : 'work', current.records)
      : current;
    return { ...next, status: 'running', endsAt: now + next.remainingMs, sessionId: newSessionId };
  }
  return current;
}

export function progressForDay(records, now) {
  const today = new Date(now);
  const todaysRecords = records.filter((record) => {
    const completed = new Date(record.completedAt);
    return completed.getFullYear() === today.getFullYear()
      && completed.getMonth() === today.getMonth()
      && completed.getDate() === today.getDate();
  });
  return {
    count: todaysRecords.length,
    durationMs: todaysRecords.reduce((total, record) => total + record.durationMs, 0),
  };
}
