export class ApiClient {
  token = null;
  expires = 0;

  constructor(settings, fetcher = fetch) {
    this.settings = settings;
    this.fetcher = fetcher;
    const url = new URL(settings.api);
    if (url.protocol !== 'https:' || url.username || url.password) throw Error('API HTTPS requerida.');
  }

  get authorized() { return Boolean(this.token && Date.now() < this.expires); }

  async request(path, { method = 'GET', data, authenticated = true, keepalive = false } = {}) {
    if (authenticated && !this.authorized) throw Error('Sesión REST vencida o ausente.');
    const headers = { Accept: 'application/json' };
    if (authenticated) headers.Authorization = 'Bearer ' + this.token;
    if (data !== undefined) headers['Content-Type'] = 'application/json';
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const response = await this.fetcher(new URL(path, this.settings.api), {
        method, headers, body: JSON.stringify(data), signal: controller.signal, redirect: 'error', keepalive
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        const detail = typeof body?.detail === 'string' ? body.detail : body?.mensaje;
        throw new Error(`HTTP ${response.status}${detail ? ' · ' + detail : ''}`);
      }
      if (!body) throw Error('Respuesta JSON ausente.');
      return { status: response.status, body };
    } catch (error) {
      if (error.name === 'AbortError') throw new Error('La API no respondió dentro de 5 segundos.');
      if (error instanceof TypeError) {
        throw new Error(`No se pudo acceder a ${new URL(path, this.settings.api).origin}. Comprueba disponibilidad HTTPS, certificado y CORS del origen ${globalThis.location?.origin ?? 'actual'}.`);
      }
      throw error;
    } finally { clearTimeout(timer); }
  }

  async login(email, password, current = () => true) {
    const { body } = await this.request('/auth/login', {
      authenticated: false, method: 'POST', data: { email, password }
    });
    if (!current()) throw Error('La conexión cambió durante el inicio de sesión.');
    if (!body.access_token || !(body.expires_in > 0)) throw Error('Respuesta de sesión inesperada.');
    this.token = body.access_token;
    this.expires = Date.now() + body.expires_in * 1000;
  }

  async catalog() {
    const { body } = await this.request(`/vehiculos/${this.settings.vehicle}/comandos`);
    if (!Array.isArray(body)) throw Error('Respuesta de catálogo inesperada.');
    return body.filter(item => item.id_vehiculo === this.settings.vehicle);
  }

  health() { return this.request('/health', { authenticated: false }); }

  async send(command, stop) {
    const result = await this.request(`/vehiculos/${this.settings.vehicle}/movimientos`, {
      method: 'POST', data: { id_comando: command.id_comando, origen: this.settings.origin },
      keepalive: stop
    });
    if (result.status !== 201 || result.body.id_vehiculo !== this.settings.vehicle ||
        result.body.id_comando !== command.id_comando || result.body.codigo !== command.codigo) {
      throw Error('Respuesta HTTP incompatible con el contrato del movimiento.');
    }
    return result;
  }
}
