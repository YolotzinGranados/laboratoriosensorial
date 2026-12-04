import { worldVertical } from './orientation-engine.js';

export const sampleIsFresh = (sample, now, limit) =>
  Boolean(sample && now >= sample.time && now - sample.time <= limit);

export const fresh = (orientation, motion, now, limit) =>
  sampleIsFresh(orientation, now, limit) && sampleIsFresh(motion, now, limit);

export class SensorManager {
  orientation = null;
  motion = null;
  generation = 0;

  readOrientation = event => {
    const { alpha, beta, gamma } = event;
    const screen = window.screen.orientation?.angle ?? window.orientation ?? 0;
    this.orientation = [alpha, beta, gamma].every(Number.isFinite)
      ? { alpha, beta, gamma, screen, time: performance.now() } : null;
  };

  readMotion = event => {
    const time = performance.now();
    const vector = event.acceleration;
    const gravity = event.accelerationIncludingGravity;
    const valid = value => value && [value.x, value.y, value.z].every(Number.isFinite);
    const pose = this.orientation;
    if (!pose || time - pose.time > 150 || (!valid(vector) && !valid(gravity))) {
      this.motion = null;
      return;
    }
    const b = pose.beta * Math.PI / 180;
    const g = pose.gamma * Math.PI / 180;
    const acceleration = valid(vector) ? vector : {
      x: gravity.x + 9.80665 * Math.cos(b) * Math.sin(g),
      y: gravity.y - 9.80665 * Math.sin(b),
      z: gravity.z - 9.80665 * Math.cos(b) * Math.cos(g)
    };
    this.motion = { x: acceleration.x, y: acceleration.y, z: acceleration.z,
      vertical: worldVertical(acceleration, pose), time, estimated: !valid(vector) };
  };

  async start() {
    this.stop();
    const generation = this.generation;
    if (!window.isSecureContext) throw new Error('Se requiere HTTPS.');
    const sensors = [window.DeviceOrientationEvent, window.DeviceMotionEvent];
    if (sensors.some(sensor => !sensor)) throw new Error('Sensores no disponibles.');
    const permissions = await Promise.all(sensors.map(sensor =>
      typeof sensor.requestPermission === 'function' ? sensor.requestPermission() : 'granted'));
    if (generation !== this.generation) return false;
    if (permissions.some(value => value !== 'granted')) throw new Error('Permiso de sensores denegado.');
    window.addEventListener('deviceorientation', this.readOrientation);
    window.addEventListener('devicemotion', this.readMotion);
    return true;
  }

  stop() {
    this.generation++;
    window.removeEventListener('deviceorientation', this.readOrientation);
    window.removeEventListener('devicemotion', this.readMotion);
    this.orientation = this.motion = null;
  }
}
