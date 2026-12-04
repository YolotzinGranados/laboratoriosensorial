import test from 'node:test';
import assert from 'node:assert/strict';
import { config, connectionUrls, resolveCommand } from '../assets/js/config.js';
import { orientationStep, relative, worldVertical } from '../assets/js/orientation-engine.js';
import { shakeStep } from '../assets/js/shake-engine.js';
import { fresh, sampleIsFresh } from '../assets/js/sensor-manager.js';
import { CommandController } from '../assets/js/command-controller.js';
import { ApiClient } from '../assets/js/api-client.js';
import { WsClient } from '../assets/js/ws-client.js';

const neutral = { alpha: 359, beta: 0, gamma: 0, screen: 0 };
const pose = values => ({ ...neutral, ...values });

test('Neutral, ruido y cruce de 359° a 0°', () => {
  const initial = orientationStep(null, neutral, neutral, 0, config);
  const noisy = orientationStep(initial, pose({ alpha: 0, beta: 4, gamma: -3 }), neutral, 250, config);
  assert.equal(relative(pose({ alpha: 0 }), neutral).alpha, 1);
  assert.equal(noisy.neutral, true);
  assert.equal(noisy.intent, null);
});

test('Estabilidad, conflicto y normalización a 90 grados', () => {
  const first = orientationStep(null, pose({ beta: 20 }), neutral, 0, config);
  assert.equal(first.intent, null);
  assert.equal(orientationStep(first, pose({ beta: 20 }), neutral, 250, config).intent, 'AVANCE');
  const conflicting = orientationStep(first, pose({ beta: 20, gamma: 20 }), neutral, 250, config);
  assert.equal(conflicting.conflict, true);
  assert.equal(conflicting.intent, null);
  const rotated = relative(pose({ beta: 20, screen: 90 }), pose({ screen: 90 }));
  assert.ok(Math.abs(rotated.beta) < 1e-10);
  assert.equal(rotated.gamma, 20);
});

test('Proyección vertical con teléfono plano, vertical y girado lateralmente', () => {
  assert.equal(worldVertical({ x: 0, y: 0, z: 7 }, neutral), 7);
  assert.equal(worldVertical({ x: 0, y: 7, z: 0 }, pose({ beta: 90 })), 7);
  assert.equal(worldVertical({ x: -7, y: 0, z: 0 }, pose({ gamma: 90 })), 7);
});

test('Sacudidas bidireccionales, frenado, bloqueo y caducidad', () => {
  for (const [direction, intent] of [[1, 'ELEVAR'], [-1, 'BAJAR']]) {
    const first = shakeStep({}, direction * 7, 0, config);
    assert.equal(first.phase, direction);
    const brake = shakeStep(first, -direction * 7, 150, config);
    assert.equal(brake.intent, intent);
    assert.equal(shakeStep(brake, direction * 7, 250, config).intent, null);
    assert.equal(shakeStep(first, -direction * 7, 80, config).intent, null);
    assert.equal(shakeStep(first, -direction * 7, 301, config).intent, undefined);
  }
});

test('Datos ausentes, atrasados y futuros', () => {
  assert.equal(fresh(null, { time: 5 }, 10, 400), false);
  assert.equal(fresh({ time: 0 }, { time: 402 }, 403, 400), false);
  assert.equal(fresh({ time: 5 }, { time: 5 }, 4, 400), false);
  assert.equal(fresh({ time: 5 }, { time: 5 }, 10, 400), true);
});

test('Catálogo distingue código e ID y bloquea ambigüedad', () => {
  const stop = { activo: true, nombre: 'DETENER', id_comando: 3, codigo: 9 };
  assert.equal(resolveCommand([stop], 'STOP'), stop);
  assert.equal(resolveCommand([stop, { ...stop, id_comando: 4 }], 'STOP'), null);
  assert.equal(resolveCommand([{ ...stop, activo: false }], 'STOP'), null);
  assert.equal(resolveCommand([stop], 'CABINA_DER'), null);
});

test('Habilitación, deduplicación, pérdida de WSS, STOP y rearme', async () => {
  const commands = [];
  let available = true;
  let finish;
  const controller = new CommandController({
    now: () => 0, lookup: x => x, canMove: () => available, canStop: () => true,
    send: x => { commands.push(x); return x === 'STOP' ? Promise.resolve() :
      new Promise(done => { finish = done; }); }, report() {}, pulse: 500
  });
  controller.remote = true;
  assert.equal(controller.press(false), false);
  assert.equal(controller.press(true), false);
  controller.release();
  assert.equal(controller.press(true), true);
  controller.tick('AVANCE');
  controller.tick('AVANCE');
  await Promise.resolve();
  available = false;
  controller.tick('AVANCE');
  controller.tick('AVANCE');
  await Promise.resolve();
  assert.deepEqual(commands, ['AVANCE', 'STOP']);
  assert.equal(controller.armed, false);
  finish();
  await new Promise(done => setImmediate(done));
  available = true;
  assert.equal(controller.press(true), false);
  controller.release();
  assert.equal(controller.press(true), true);
});

test('Modo local mantiene pulso de 500 ms y nunca transmite', () => {
  let time = 0;
  const controller = new CommandController({
    now: () => time, lookup: () => null, canMove: () => false, canStop: () => false,
    send: () => assert.fail('El modo local intentó transmitir'), report() {}, pulse: 500
  });
  controller.press(true);
  controller.tick('ELEVAR', { pulse: true });
  time = 499;
  controller.tick(null, { neutral: true });
  assert.equal(controller.active.intent, 'ELEVAR');
  time = 500;
  controller.tick(null, { neutral: true });
  assert.equal(controller.armed, false);
});

test('Adaptador REST aplica Bearer, usa ID y conserva el rechazo 409', async () => {
  const api = new ApiClient(config, async (url, options) => {
    assert.equal(url.pathname, '/vehiculos/1/movimientos');
    assert.equal(options.method, 'POST');
    assert.equal(options.headers.Authorization, 'Bearer prueba');
    assert.deepEqual(JSON.parse(options.body), { id_comando: 3, origen: config.origin });
    return new Response('{"detail":"Placa ausente"}', { status: 409 });
  });
  api.token = 'prueba';
  api.expires = Date.now() + 1000;
  await assert.rejects(api.send({ id_comando: 3, codigo: 9 }, true), /HTTP 409/);
});

test('Adaptador WSS se autentica, filtra vehículo y deduplica', () => {
  let socket;
  class FakeSocket {
    protocol = 'bearer';
    constructor(url, protocols) {
      assert.equal(url, config.ws);
      assert.deepEqual(protocols, ['bearer', 'prueba']);
      socket = this;
    }
    close() {}
    message(body) { this.onmessage({ data: JSON.stringify(body) }); }
  }
  const events = [];
  const ws = new WsClient(config, { token: 'prueba', authorized: true },
    () => {}, event => events.push(event.tipo), FakeSocket);
  ws.start();
  assert.equal(ws.ready, false);
  socket.message({ tipo: 'estado_inicial', id_vehiculo: 2 });
  assert.equal(ws.ready, false);
  socket.message({ tipo: 'estado_inicial', id_vehiculo: 1 });
  assert.equal(ws.ready, true);
  const move = { tipo: 'movimiento', id_vehiculo: 1, event_id: 'único' };
  socket.message(move);
  socket.message(move);
  assert.deepEqual(events, ['estado_inicial', 'movimiento']);
  ws.stop();
  assert.equal(ws.ready, false);
});

test('Calibración puede usar orientación vigente mientras armar requiere ambas lecturas', () => {
  const pose = { time: 100, alpha: 0, beta: 0, gamma: 0 };
  assert.equal(sampleIsFresh(pose, 200, 400), true);
  assert.equal(fresh(pose, null, 200, 400), false);
});

test('Configuración deriva WSS y exige HTTPS sin ruta ni credenciales', () => {
  assert.deepEqual(connectionUrls('https://lab.example/', '', 1), {
    api: 'https://lab.example', ws: 'wss://lab.example/ws/vehiculos/1'
  });
  assert.throws(() => connectionUrls('https://lab.example/docs', '', 1), /origen/);
  assert.throws(() => connectionUrls('https://lab.example', 'ws://lab.example/ws', 1), /WSS/);
});

test('Un inicio de sesión invalidado no instala el JWT', async () => {
  const api = new ApiClient(config, async () =>
    new Response('{"access_token":"temporal","expires_in":60}'));
  await assert.rejects(api.login('test@example.invalid', 'prueba', () => false), /cambió/);
  assert.equal(api.token, null);
});
