export class ApiClient {
  token = null;
  expiresAt = 0;

  constructor(settings, fetcher = globalThis.fetch) {
    this.settings = settings;
    this.fetcher = fetcher.bind(globalThis);
  }

  get authorized() {
    return Boolean(this.token && Date.now() < this.expiresAt);
  }

  async request(path, { method = 'GET', body, authenticated = true } = {}) {
    if (authenticated && !this.authorized) throw Error('Inicia sesión primero.');
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), 8000);
    const headers = { Accept: 'application/json' };
    if (authenticated) headers.Authorization = 'Bearer ' + this.token;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    try {
      const response = await this.fetcher(new URL(path, this.settings.api), {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: abort.signal,
        redirect: 'error',
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        const detail = data?.detail ?? data?.error?.mensaje;
        throw Error('HTTP ' + response.status + (detail ? ' · ' + detail : ''));
      }
      return { status: response.status, data };
    } catch (error) {
      if (error.name === 'AbortError') throw Error('La API tardó más de 8 segundos.');
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }

  async login(email, password) {
    const { data } = await this.request('/auth/login', {
      authenticated: false,
      method: 'POST',
      body: { email, password },
    });
    if (!data?.access_token || !(data.expires_in > 0)) {
      throw Error('La respuesta de inicio de sesión no contiene una sesión válida.');
    }
    this.token = data.access_token;
    this.expiresAt = Date.now() + data.expires_in * 1000;
  }

  health() {
    return this.request('/health', { authenticated: false });
  }

  async catalog() {
    const { data } = await this.request('/vehiculos/' + this.settings.vehicle + '/comandos');
    if (!Array.isArray(data)) throw Error('El catálogo recibido no es una lista.');
    return data.filter(command => command.id_vehiculo === this.settings.vehicle);
  }

  async send(command) {
    const { status, data } = await this.request('/vehiculos/' + this.settings.vehicle + '/movimientos', {
      method: 'POST',
      body: { id_comando: command.id_comando, origen: 'SENSORES_52' },
    });
    if (status !== 201 || data?.id_comando !== command.id_comando || data?.id_vehiculo !== this.settings.vehicle) {
      throw Error('La API devolvió una respuesta de movimiento no válida.');
    }
    return { status, data };
  }

  clear() {
    this.token = null;
    this.expiresAt = 0;
  }
}
