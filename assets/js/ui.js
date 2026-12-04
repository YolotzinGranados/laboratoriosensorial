import { config, aliases, connectionUrls, resolveCommand } from './config.js';
import { orientationStep } from './orientation-engine.js';
import { shakeStep } from './shake-engine.js';
import { SensorManager, fresh, sampleIsFresh } from './sensor-manager.js';
import { CommandController } from './command-controller.js';
import { ApiClient } from './api-client.js';
import { WsClient } from './ws-client.js';

const el = id => document.getElementById(id);
const set = (id, value) => { if (el(id).textContent !== value) el(id).textContent = value; };
const now = () => performance.now();
const sensors = new SensorManager();
let settings = { ...config };
let api = new ApiClient(settings);
let sessionAttempt = 0;
let catalog = [];
let neutral, orientation, lastMotion, lastOrientation, shakeAt, manual;
let shake = {};
let simulated = false;
let sensorStarted = false;
let lastReport = '';
let requests = [];
const lookup = intent => resolveCommand(catalog, intent);

function log(message) {
  const item = document.createElement('li');
  item.textContent = `${new Date().toLocaleTimeString()} · ${message}`;
  el('log').prepend(item);
  if (el('log').children.length > 60) el('log').lastElementChild.remove();
}

const controller = new CommandController({
  now, lookup, pulse: config.pulse,
  canStop: () => api.authorized,
  canMove: () => api.authorized && ws.ready && el('isolated').checked &&
    sensorStarted && !simulated && document.visibilityState === 'visible' && Boolean(lookup('STOP')),
  send: (command, stop) => api.send(command, stop),
  report(type, detail) {
    if (type === 'request') {
      requests = requests.filter(row => now() - row.time < 8000);
      requests.push({ id: detail.id_comando, code: detail.codigo, time: now(), wall: Date.now() });
      set('requested', `${detail.nombre} · ID ${detail.id_comando} · código ${detail.codigo}`);
      set('http', 'Pendiente');
    }
    if (type === 'accepted') set('http', `HTTP ${detail.status} · Aceptado`);
    if (type === 'error') set('http', detail);
    if (type === 'stop') {
      manual = undefined;
      set('gesture', 'DETENER');
      lastReport = '';
    }
    log(type === 'request' ? `REST → ${detail.nombre}`
      : type === 'accepted' ? `REST ← HTTP ${detail.status}` : String(detail));
  }
});

function makeSocket() {
  return new WsClient(settings, api, status => {
  set('ws', status);
  log(`WSS · ${status}`);
  if (!ws.ready && controller.remote) controller.stop('WSS no disponible');
}, message => {
  const event = message.tipo === 'movimiento'
    ? `${message.tipo} · ${message.comando} · código ${message.codigo}` : message.tipo;
  const matches = requests.filter(row => row.id === message.id_comando &&
    row.code === message.codigo && message.origen === config.origin &&
    now() - row.time < 8000 && Math.abs(Date.parse(message.marca_temporal) - row.wall) < 8000);
  set('event', event + (matches.length === 1 ? ' · Coincidencia temporal' : ''));
  log(`WSS ← ${event}`);
  if (message.tipo === 'dispositivo_offline' && controller.remote) controller.stop('Dispositivo fuera de línea');
  });
}
let ws = makeSocket();

function resetCalibration() {
  controller.release();
  neutral = orientation = lastMotion = lastOrientation = manual = undefined;
  shake = {};
  set('calibration-status', 'Sin calibrar');
}

async function health() {
  const client = api;
  set('connection-status', 'Consultando /health…');
  try {
    const { body } = await client.health();
    if (client !== api) return;
    set('api', body.estado === 'ok' ? 'Disponible' : 'Respuesta inesperada');
    set('rds', body.base_datos === 'conectada' ? 'Conectada' : 'Sin verificar');
    set('connection-status', 'Diagnóstico HTTPS recibido.');
    log('Diagnóstico HTTPS recibido');
  } catch (error) {
    if (client !== api) return;
    set('api', 'Error');
    set('rds', 'Sin verificar');
    set('connection-status', `/health · ${error.message}`);
    controller.stop('Fallo API');
    log(`/health · ${error.message}`);
  }
}

function endSession() {
  sessionAttempt++;
  const previous = api;
  controller.stop('Sesión cerrada');
  controller.remote = el('remote').checked = false;
  ws.stop();
  queueMicrotask(() => { previous.token = null; previous.expires = 0; });
  catalog = [];
  requests = [];
  set('session-status', 'Sesión sin iniciar');
  renderCatalog();
}

function renderCatalog() {
  el('catalog').replaceChildren(...Object.keys(aliases).map(intent => {
    const item = document.createElement('li');
    const row = lookup(intent);
    item.textContent = row ? `${intent} → ${row.nombre} · ID ${row.id_comando} · código ${row.codigo}`
      : `${intent} · Sin asociación única`;
    return item;
  }));
}

el('vehicle').textContent = config.vehicle;
function renderEndpoints() {
  set('endpoint', `${settings.api} · ${settings.ws}`);
}
el('api-url').value = settings.api;
renderEndpoints();
renderCatalog();
el('health').onclick = health;
el('connection').onsubmit = event => {
  event.preventDefault();
  try {
    const urls = connectionUrls(el('api-url').value, el('ws-url').value, config.vehicle);
    endSession();
    // Procesa primero cualquier STOP ya solicitado al servidor anterior.
    queueMicrotask(() => {
      settings = { ...config, ...urls };
      api = new ApiClient(settings);
      ws = makeSocket();
      renderEndpoints();
      health();
    });
  } catch (error) { set('connection-status', error.message); }
};
el('login').onsubmit = async event => {
  event.preventDefault();
  const button = el('login').querySelector('button');
  const password = el('password').value;
  const client = api;
  el('password').value = '';
  button.disabled = true;
  endSession();
  const attempt = sessionAttempt;
  const current = () => attempt === sessionAttempt && client === api;
  set('session-status', 'Iniciando sesión…');
  try {
    await client.login(el('email').value, password, current);
    if (!current()) return;
    set('session-status', 'Sesión iniciada. Cargando catálogo…');
    const rows = await client.catalog();
    if (!current()) return;
    catalog = rows;
    renderCatalog();
    set('session-status', `Sesión iniciada · ${catalog.length} registros en catálogo`);
    log(`Catálogo recibido: ${catalog.length} registros`);
  } catch (error) {
    if (!current()) return;
    const step = client.authorized ? 'Sesión iniciada. Falló el catálogo' : 'Falló el inicio de sesión';
    set('session-status', `${step} · ${error.message}`);
    log(`${step} · ${error.message}`);
  } finally { button.disabled = false; }
};
el('connect').onclick = () => {
  if (el('isolated').checked && api.authorized && !simulated) ws.start();
  else log('Para abrir WSS, inicia sesión, confirma el aislamiento y desactiva el simulador.');
};
el('disconnect').onclick = endSession;
el('isolated').onchange = () => { if (!el('isolated').checked) endSession(); };
el('remote').onchange = () => {
  controller.release();
  const allowed = el('remote').checked && controller.canMove();
  if (el('remote').checked && !allowed) log('REST requiere WSS autenticado, catálogo con DETENER y sensores reales.');
  controller.remote = el('remote').checked = allowed;
};

el('start').onclick = async () => {
  resetCalibration();
  simulated = el('simulate').checked = false;
  sensorStarted = false;
  set('sensor-status', 'Solicitando acceso');
  try { sensorStarted = await sensors.start(); }
  catch (error) { log(error.message); set('sensor-status', error.message); }
};
el('stop-sensors').onclick = () => {
  resetCalibration();
  sensors.stop();
  sensorStarted = false;
  simulated = el('simulate').checked = false;
  set('sensor-status', 'Sensores desactivados');
};
el('simulator').hidden = !matchMedia('(any-pointer: fine)').matches;
el('simulate').onchange = () => {
  resetCalibration();
  sensors.stop();
  sensorStarted = false;
  simulated = el('simulate').checked;
  if (simulated) endSession();
  shakeAt = undefined;
  if (!simulated) set('sensor-status', 'Sensores desactivados');
};
for (const [id, sign] of [['sim-up', 1], ['sim-down', -1]]) {
  el(id).onclick = () => { if (simulated) shakeAt = { time: now(), sign }; };
}

function samples(time) {
  if (!simulated) return [sensors.orientation, sensors.motion];
  const t = shakeAt ? time - shakeAt.time : Infinity;
  const z = t < 75 ? 7 * shakeAt.sign : t >= 150 && t < 220 ? -7 * shakeAt.sign : 0;
  return [{ alpha: +el('sim-alpha').value, beta: +el('sim-beta').value,
    gamma: +el('sim-gamma').value, screen: 0, time },
  { x: 0, y: 0, z, vertical: z, time }];
}

el('calibrate').onclick = () => {
  const time = now();
  const [pose, motion] = samples(time);
  if (!sampleIsFresh(pose, time, config.stale)) {
    const message = 'Sin calibrar. Activa los sensores y espera a que aparezcan los ángulos.';
    set('calibration-status', message);
    log(message);
    return;
  }
  resetCalibration();
  neutral = pose;
  orientation = orientationStep(null, pose, neutral, pose.time, config);
  lastOrientation = pose.time;
  set('calibration-status', sampleIsFresh(motion, time, config.stale)
    ? 'Neutral calibrado. Mantén el teléfono en esta posición para habilitar.'
    : 'Neutral calibrado. La habilitación espera datos de aceleración.');
  log('Neutral capturado');
};

const hold = el('hold');
let pointer = null;
function press() {
  const time = now();
  const [pose, motion] = samples(time);
  if (!controller.press(Boolean(neutral && orientation?.neutral && !shake.phase &&
       pose?.screen === neutral.screen && fresh(pose, motion, time, config.stale)))) {
    log('Habilitación rechazada. Suelta y vuelve a pulsar desde neutral.');
  }
}
function release() { pointer = null; controller.release(); }
hold.onpointerdown = event => {
  if (event.button !== 0 || pointer !== null) return;
  event.preventDefault();
  pointer = event.pointerId;
  hold.setPointerCapture(pointer);
  press();
};
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  hold.addEventListener(type, event => { if (event.pointerId === pointer) release(); });
}
hold.onkeydown = event => {
  if (![' ', 'Enter'].includes(event.key)) return;
  event.preventDefault();
  if (!event.repeat) press();
};
window.addEventListener('keyup', event => {
  if ([' ', 'Enter'].includes(event.key) && controller.held && pointer === null) release();
});
hold.onblur = () => { if (pointer === null) release(); };
el('stop').onclick = () => controller.stop('DETENER manual', true);
window.addEventListener('blur', release);
window.addEventListener('pagehide', release);
document.addEventListener('visibilitychange', () => { if (document.hidden) release(); });
window.addEventListener('offline', () => {
  release();
  if (ws.active) ws.stop('Sin red');
});
el('mechanisms').onclick = event => {
  if (controller.armed && orientation?.neutral && !controller.active && !shake.phase) {
    manual = event.target.dataset.intent;
  }
};

function loop() {
  const time = now();
  const [pose, motion] = samples(time);
  const available = fresh(pose, motion, time, config.stale);
  for (const id of ['alpha', 'beta', 'gamma', 'x', 'y', 'z', 'vertical']) {
    const angular = ['alpha', 'beta', 'gamma'].includes(id);
    const value = (angular ? pose : motion)?.[id];
    set(id, sampleIsFresh(angular ? pose : motion, time, config.stale) && Number.isFinite(value) ? value.toFixed(1) + (angular ? '°' : ' m/s²') : '—');
  }
  if (sensorStarted || simulated) set('sensor-status', simulated ? 'Simulación local'
    : !available ? 'Esperando datos válidos de orientación y movimiento'
    : motion.estimated ? 'Sensores activos · gravedad estimada' : 'Sensores activos');
  const rotated = Boolean(neutral && pose && pose.screen !== neutral.screen);
  if (!available || rotated) {
    controller.stop(rotated ? 'Pantalla girada. Recalibra.' : 'Datos de sensores ausentes o atrasados');
    orientation = undefined;
    shake = {};
    lastOrientation = undefined;
    if (rotated) {
      neutral = undefined;
      set('calibration-status', 'Pantalla girada. Vuelve a calibrar.');
    }
  } else if (neutral) {
    document.querySelector('.phone').style.setProperty('--roll', `${Math.max(-25, Math.min(25, pose.gamma))}deg`);
    if (lastOrientation !== pose.time) {
      orientation = orientationStep(orientation, pose, neutral, pose.time, config);
      lastOrientation = pose.time;
    }
    let pulseIntent;
    if (lastMotion !== motion.time) {
      const wasShaking = Boolean(shake.phase);
      shake = shakeStep(shake, motion.vertical, motion.time, config);
      lastMotion = motion.time;
      pulseIntent = shake.intent;
      if (controller.active && !controller.active.until && !wasShaking && shake.phase) {
        controller.stop('Sacudida durante desplazamiento');
      }
    }
    const intent = manual || (orientation?.neutral ? pulseIntent : null) ||
      (!shake.phase && !pulseIntent ? orientation?.intent : null);
    if (pulseIntent && !orientation?.neutral) controller.stop('Sacudida fuera de neutral');
    if (intent && intent !== lastReport) { set('gesture', intent); lastReport = intent; }
    if (!intent && orientation?.neutral && !controller.active && !shake.phase && lastReport) {
      set('gesture', 'Neutral');
      lastReport = '';
    }
    if (controller.active?.until || !shake.phase || orientation?.conflict) {
      const pulse = Boolean(manual || pulseIntent);
      controller.tick(intent, {
        pulse, neutral: !pulse && orientation?.neutral, conflict: orientation?.conflict
      });
    }
    manual = undefined;
  }
  set('arm', `${controller.remote ? 'REST' : 'LOCAL'} / ${controller.armed ? 'HABILITADO' : 'DESARMADO'}`);
  for (const button of el('mechanisms').querySelectorAll('button')) {
    button.disabled = !controller.armed || !orientation?.neutral ||
      Boolean(controller.active) || (controller.remote && !lookup(button.dataset.intent));
  }
}
setInterval(loop, 25);
