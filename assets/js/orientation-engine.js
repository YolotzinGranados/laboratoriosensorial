export const wrap = angle => ((angle + 180) % 360 + 360) % 360 - 180;
const rad = Math.PI / 180;

// Fila Z de Rz(alpha) · Rx(beta) · Ry(gamma), en ejes físicos del sensor.
export function worldVertical(vector, { beta, gamma }) {
  const b = beta * rad;
  const g = gamma * rad;
  return -Math.cos(b) * Math.sin(g) * vector.x +
    Math.sin(b) * vector.y + Math.cos(b) * Math.cos(g) * vector.z;
}

export function relative(sample, neutral) {
  const angle = sample.screen * rad;
  const beta = wrap(sample.beta - neutral.beta);
  const gamma = wrap(sample.gamma - neutral.gamma);
  return {
    alpha: wrap(sample.alpha - neutral.alpha),
    beta: beta * Math.cos(angle) - gamma * Math.sin(angle),
    gamma: beta * Math.sin(angle) + gamma * Math.cos(angle)
  };
}

export function orientationStep(state, sample, neutral, now, settings) {
  const input = relative(sample, neutral);
  const weight = state ? 1 - Math.exp(-Math.max(0, now - state.time) / 65) : 1;
  const filtered = Object.fromEntries(Object.entries(input).map(([key, value]) => {
    const previous = state?.filtered[key] ?? value;
    return [key, wrap(previous + weight * wrap(value - previous))];
  }));
  const beta = filtered.beta * settings.signs.beta;
  const gamma = filtered.gamma * settings.signs.gamma;
  const alpha = filtered.alpha * settings.signs.alpha;
  const active = [
    Math.abs(beta) >= settings.tracks && (beta > 0 ? 'AVANCE' : 'RETROCESO'),
    Math.abs(gamma) >= settings.tracks && (gamma > 0 ? 'DERECHA' : 'IZQUIERDA'),
    Math.abs(alpha) >= settings.cabin && (alpha > 0 ? 'CABINA_DER' : 'CABINA_IZQ')
  ].filter(Boolean);
  const outside = Math.abs(input.beta) >= settings.tracks ||
    Math.abs(input.gamma) >= settings.tracks || Math.abs(input.alpha) >= settings.cabin;
  const candidate = active.length === 1 ? active[0] : null;
  const since = state?.candidate === candidate ? state.since : now;
  return { filtered, time: now, candidate, since, neutral: !outside && active.length === 0,
    conflict: active.length > 1,
    intent: candidate && outside && now - since >= settings.stable ? candidate : null };
}
