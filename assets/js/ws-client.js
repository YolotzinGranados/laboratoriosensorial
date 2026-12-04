// El canal público confirma cada gesto únicamente en la conexión que lo envió.
export class WsClient {
  ready = false;
  active = false;
  pending = new Map();
  constructor(settings, status, event, Socket = WebSocket) {
    Object.assign(this, { settings, status, event, Socket });
  }
  start() {
    this.stop();
    this.active = true;
    this.attempt = 0;
    this.open();
  }
  open() {
    const socket = this.socket = new this.Socket(this.settings.ws);
    this.status('Conectando');
    this.timer = setTimeout(() => socket.close(), 8000);
    socket.onopen = () => { if (socket === this.socket) this.status('Esperando al laboratorio'); };
    socket.onmessage = e => {
      if (socket !== this.socket) return;
      let data;
      try { data = JSON.parse(e.data); } catch { return; }
      if (data?.simulado !== true) return;
      if (data.tipo === 'laboratorio_listo') {
        clearTimeout(this.timer);
        this.ready = true;
        this.attempt = 0;
        this.status('Laboratorio conectado');
        this.event(data);
      }
      const item = this.pending.get(data.id);
      if (data.tipo === 'gesto_simulado' && item && item.name === data.comando) {
        this.pending.delete(data.id);
        clearTimeout(item.timer);
        item.resolve(data);
        this.event(data);
      }
    };
    socket.onerror = () => { if (socket === this.socket) socket.close(); };
    socket.onclose = e => {
      if (socket !== this.socket) return;
      this.clear();
      this.status('Laboratorio cerrado (' + e.code + '). Verifica el permiso de esta página.');
      const delay = this.settings.reconnect[this.attempt++];
      if (this.active && delay && e.code !== 1008) this.timer = setTimeout(() => this.open(), delay);
    };
  }
  async send(command) {
    const socket = this.socket;
    // El servidor exige al menos 50 ms entre mensajes, incluido DETENER.
    if (command.nombre === 'DETENER') await new Promise(done => setTimeout(done, 65));
    if (!this.ready || socket !== this.socket || socket.readyState !== 1) throw Error('Canal cerrado');
    const id = crypto.randomUUID();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(Error('Sin confirmación del laboratorio'));
      }, 4000);
      this.pending.set(id, { name: command.nombre, resolve, reject, timer });
      socket.send(JSON.stringify({ tipo: 'gesto_simulado', comando: command.nombre, id }));
    });
  }
  clear() {
    clearTimeout(this.timer);
    this.ready = false;
    for (const item of this.pending.values()) {
      clearTimeout(item.timer);
      item.reject(Error('Conexión interrumpida'));
    }
    this.pending.clear();
  }
  stop(label = 'Desconectado') {
    this.active = false;
    this.clear();
    const old = this.socket;
    this.socket = null;
    old?.close();
    this.status(label);
  }
}
