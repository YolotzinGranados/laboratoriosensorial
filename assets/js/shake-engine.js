export function shakeStep(state, vertical, now, settings) {
  if (now < (state.lockUntil ?? 0)) return { ...state, intent: null };
  const value = vertical * settings.signs.vertical;
  if (!state.phase) {
    if (Math.abs(value) < settings.shake) return {};
    return { phase: Math.sign(value), started: now };
  }
  const elapsed = now - state.started;
  if (elapsed > settings.maxShake) return { lockUntil: now + settings.lock };
  if (value * state.phase <= -settings.shake) {
    return {
      lockUntil: now + settings.lock,
      intent: elapsed >= settings.minShake ? (state.phase > 0 ? 'ELEVAR' : 'BAJAR') : null
    };
  }
  return state;
}
