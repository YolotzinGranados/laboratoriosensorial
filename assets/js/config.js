export const config = Object.freeze({
  api: 'https://44.196.22.143:8000',
  ws: 'wss://44.196.22.143:8000/ws/vehiculos/1',
  vehicle: 1,
  origin: 'SENSORES_52',
  stale: 400,
  tracks: 10, cabin: 15, stable: 250,
  shake: 5, minShake: 100, maxShake: 300, lock: 800, pulse: 500,
  signs: { beta: 1, gamma: 1, alpha: 1, vertical: 1 },
  reconnect: [1000, 2000, 4000, 8000, 15000]
});

export const aliases = {
  AVANCE: ['AVANZAR'], RETROCESO: ['RETROCEDER'],
  IZQUIERDA: ['GIRAR_IZQUIERDA', 'IZQUIERDA'],
  DERECHA: ['GIRAR_DERECHA', 'DERECHA'],
  CABINA_IZQ: ['GIRAR_CABINA_IZQUIERDA'], CABINA_DER: ['GIRAR_CABINA_DERECHA'],
  ELEVAR: ['SUBIR_PALA', 'PALA_ARRIBA'],
  BAJAR: ['BAJAR_PALA', 'PALA_ABAJO'],
  BRAZO_SUBIR: ['SUBIR_BRAZO'], BRAZO_BAJAR: ['BAJAR_BRAZO'],
  ABRIR: ['ABRIR_PALA'], CERRAR: ['CERRAR_PALA'],
  LUZ: ['LUZ', 'LUCES'], SONIDO: ['SONIDO'], STOP: ['DETENER']
};

export function resolveCommand(catalog, intent) {
  const matches = catalog.filter(row => row.activo === true &&
    Number.isInteger(row.id_comando) && Number.isInteger(row.codigo) &&
    aliases[intent]?.includes(String(row.nombre).trim().toUpperCase()));
  return matches.length === 1 ? matches[0] : null;
}


// El perfil admite otro host del mismo backend; conserva las rutas revisadas.
export function connectionUrls(apiValue, wsValue, vehicle) {
  const api = new URL(apiValue.trim());
  if (api.protocol !== 'https:' || api.username || api.password ||
      api.pathname !== '/' || api.search || api.hash) {
    throw new Error('API HTTPS requiere solo el origen, sin /docs ni credenciales.');
  }
  const wss = new URL(wsValue.trim() || `/ws/vehiculos/${vehicle}`, api);
  if (!wsValue.trim()) wss.protocol = 'wss:';
  if (wss.protocol !== 'wss:' || wss.username || wss.password || wss.hash) {
    throw new Error('Introduce una URL WSS válida sin credenciales.');
  }
  return { api: api.origin, ws: wss.href };
}
