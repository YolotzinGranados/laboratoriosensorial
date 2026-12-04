export class WsClient {
  ready = false;
  active = false;
  attempt = 0;
  seen = new Set();

  constructor(settings, session, onStatus, onEvent, Socket = WebSocket) {
    Object.assign(this, { settings, session, onStatus, onEvent, Socket });
    const url = new URL(settings.ws);
    if (url.protocol !== 'wss:' || url.username || url.password) throw Error('WSS requerido.');
  }

  start() {
    this.stop();
    this.active = true;
    this.attempt = 0;
    this.connect();
  }

  connect() {
    if (!this.active || !this.session.authorized) return this.stop();
    this.onStatus('Conectando');
    let socket;
    try { socket = new this.Socket(this.settings.ws, ['bearer', this.session.token]); }
    catch { return this.stop('WSS inválido'); }
    this.socket = socket;
    const current = () => this.socket === socket;
    let last = performance.now();
    const transportFailed = () => {
      this.ready = false;
      this.onStatus('Sin comunicación');
      socket.close();
    };
    this.watchdog = setInterval(() => {
      if (!current()) return;
      if (performance.now() - last > 9000 || !this.session.authorized) transportFailed();
      else if (socket.readyState === 1) socket.send('ping');
    }, 3000);
    socket.onopen = () => { if (current()) this.onStatus('Esperando estado inicial'); };
    socket.onmessage = event => {
      if (!current()) return;
      let message;
      try { message = JSON.parse(event.data); } catch { return; }
      if (message?.id_vehiculo !== this.settings.vehicle) return;
      const { tipo, event_id } = message;
      if (!['estado_inicial', 'pong', 'movimiento', 'error', 'dispositivo_offline'].includes(tipo)) return;
      if (tipo === 'estado_inicial' || tipo === 'pong') last = performance.now();
      if (tipo === 'estado_inicial' && socket.protocol === 'bearer') {
        this.ready = true;
        this.attempt = 0;
        this.onStatus('Autenticado');
      }
      if (tipo === 'error') transportFailed();
      if (event_id) {
        if (this.seen.has(event_id)) return;
        this.seen.add(event_id);
        if (this.seen.size > 128) this.seen.delete(this.seen.values().next().value);
      }
      if (tipo !== 'pong') this.onEvent(message);
    };
    socket.onerror = () => { if (current()) transportFailed(); };
    socket.onclose = ({ code }) => {
      if (!current()) return;
      clearInterval(this.watchdog);
      this.ready = false;
      const delay = this.settings.reconnect[this.attempt++];
      this.onStatus(`Cerrado (${code})`);
      if (this.active && this.session.authorized && delay && ![4401, 4403, 4404].includes(code)) {
        this.retry = setTimeout(() => this.connect(), delay);
      }
    };
  }

  stop(label = 'Desconectado') {
    this.active = this.ready = false;
    clearTimeout(this.retry);
    clearInterval(this.watchdog);
    const socket = this.socket;
    this.socket = null;
    socket?.close();
    this.onStatus(label);
  }
}
