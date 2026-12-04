export class WsClient {
  ready = false;
  active = false;
  attempt = 0;

  constructor(settings, session, status, event, Socket = WebSocket) {
    Object.assign(this, { settings, session, status, event, Socket });
  }

  start() {
    this.stop();
    if (!this.session.authorized) {
      this.status('Inicia sesión antes de abrir WSS');
      return;
    }
    this.active = true;
    this.attempt = 0;
    this.open();
  }

  open() {
    const socket = this.socket = new this.Socket(this.settings.ws, ['bearer', this.session.token]);
    this.status('Conectando al vehículo');
    socket.onopen = () => {
      if (socket === this.socket) this.status('Esperando estado del vehículo');
    };
    socket.onmessage = event => {
      if (socket !== this.socket) return;
      let data;
      try { data = JSON.parse(event.data); } catch { return; }
      if (data?.id_vehiculo !== this.settings.vehicle) return;
      if (!['estado_inicial', 'movimiento', 'pong', 'error'].includes(data.tipo)) return;
      if (data.tipo === 'estado_inicial') {
        this.ready = true;
        this.attempt = 0;
        this.status('WebSocket original conectado');
      }
      this.event(data);
    };
    socket.onerror = () => { if (socket === this.socket) this.status('Error de WebSocket'); };
    socket.onclose = event => {
      if (socket !== this.socket) return;
      this.ready = false;
      this.status('WebSocket cerrado (' + event.code + ')');
      const delay = this.settings.reconnect[this.attempt++];
      if (this.active && this.session.authorized && delay && ![4401, 4403, 4404].includes(event.code)) {
        this.timer = setTimeout(() => this.open(), delay);
      }
    };
  }

  stop(label = 'Desconectado') {
    this.active = false;
    this.ready = false;
    clearTimeout(this.timer);
    const socket = this.socket;
    this.socket = null;
    socket?.close();
    this.status(label);
  }
}
