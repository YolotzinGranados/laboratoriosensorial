export const config = Object.freeze({
  api: 'https://44.196.22.143:8000',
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


export function connectionUrls(value) {
  const url = new URL(value.trim());
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash ||
      !['/', '/docs', '/health'].includes(url.pathname)) throw Error('Revisa la dirección HTTPS del servidor.');
  return { api: url.origin, ws: 'wss://' + url.host + '/ws/laboratorio-cv' };
}
