export class ApiClient {
  constructor(settings, fetcher = fetch) {
    this.settings = settings;
    // fetch pertenece a Window. Al guardarlo sin bind el navegador rechaza la llamada.
    this.fetcher = fetcher.bind(globalThis);
  }

  async get(path) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const response = await this.fetcher(new URL(path, this.settings.api), {
        credentials: 'omit', redirect: 'error', signal: controller.signal
      });
      if (!response.ok) throw Error('HTTP ' + response.status);
      return await response.json();
    } finally { clearTimeout(timer); }
  }

  health() { return this.get('/health'); }
  async catalog() {
    const rows = await this.get('/laboratorio-cv/catalogo');
    if (!Array.isArray(rows)) throw Error('Catálogo inesperado');
    return rows.filter(row => row.id_vehiculo === this.settings.vehicle);
  }
}
