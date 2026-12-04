# Práctica 5.2 · Electrónica sensorial IoT

Aplicación independiente de control inercial para el vehículo 1. Inicia en **LOCAL / DESARMADO**. Las lecturas permanecen en el navegador. Incluye Bootstrap 5.3.3 fijado con SRI, CSS propio y JavaScript ES6+ sin dependencias de ejecución adicionales.

## Arranque

1. Extrae el proyecto. Ejecuta `python -m http.server 5500` en la carpeta de `index.html`.
2. Abre `http://localhost:5500` para usar el simulador de escritorio. Activa las muestras sintéticas, deja los tres controles en cero y calibra.
3. Mantén **Habilitar** con el puntero o con la barra espaciadora cuando el botón tiene foco. Para arrastrar los controles del simulador mientras habilitas, usa la barra espaciadora y el puntero. Cada pulso o salida de un gesto desarma la sesión de control. Suelta, vuelve a neutral y pulsa de nuevo.
4. Para teléfono, abre la publicación HTTPS como página de nivel superior. Pulsa **Activar sensores**, concede los permisos y captura neutral con el teléfono quieto y cerca de horizontal. La calibración requiere ángulos vigentes y muestra su resultado junto al botón. Para habilitar se requieren orientación y aceleración vigentes. En iOS Safari la solicitud, cuando está disponible, se dispara dentro del clic. En Android Chrome se comprueba que ambos eventos produzcan datos finitos. Navegador, permisos y dispositivo determinan la disponibilidad. Girar entre retrato y paisaje invalida la calibración.

## Arquitectura

```text
index.html
assets/
  css/main.css
  favicon/sensores.svg
  js/
    config.js
    sensor-manager.js
    orientation-engine.js
    shake-engine.js
    command-controller.js
    api-client.js
    ws-client.js
    ui.js
test/lab.test.js
package.json
.nojekyll
README.md
```

| Módulo | Responsabilidad y verificación |
| --- | --- |
| `config.js` | Endpoint, unidad, signos y umbrales. Resuelve una sola coincidencia activa del catálogo por acción. Comprueba la tabla de asociaciones tras iniciar sesión. |
| `sensor-manager.js` | Pide permisos, registra y retira listeners, valida unidades y proyecta la aceleración lineal al eje vertical del mundo. Comprueba que los valores se borren al desactivar. |
| `orientation-engine.js` | Motor puro con neutral, rotación de ejes beta/gamma por ángulo de pantalla, diferencia angular circular y suavizado exponencial de 65 ms. Comprueba cruce 359°/0° y conflictos en las pruebas unitarias. |
| `shake-engine.js` | Motor puro que exige impulso y frenado de signo contrario, con bloqueo posterior. Comprueba ambos sentidos y el rechazo de frenados fuera de ventana. |
| `command-controller.js` | Arma desde neutral, mantiene una sola orden activa, desarma y prioriza STOP. Inyecta reloj, catálogo y transporte. Comprueba pérdida de WSS y ausencia de reenvíos con las pruebas unitarias. |
| `api-client.js` | Consulta pública de salud y catálogo con espera máxima de 8 segundos. |
| `ws-client.js` | Espera laboratorio_listo y relaciona cada gesto con su confirmación por ID. Reintenta con 1, 2, 4, 8 y 15 s tras fallos consecutivos. |
| `ui.js` | Coordina sensores, motores, interacción accesible, consola y resultado de cada etapa. Comprueba el flujo completo mediante el simulador. |

El flujo es **muestra → interpretación → habilitación → resolución de catálogo → envío de prueba por WSS → confirmación por ID**. El simulador recorre hasta la interpretación y el control local. La consola conserva las últimas 60 entradas.

## Gestos

| Entrada relativa a neutral | Intención | Asociación por nombre en catálogo | Umbral inicial |
| --- | --- | --- | --- |
| Beta positivo / negativo | Avanzar / retroceder | AVANZAR / RETROCEDER | ±10°, 250 ms |
| Gamma positivo / negativo | Orugas a derecha / izquierda | GIRAR_DERECHA / GIRAR_IZQUIERDA, con alias en configuración | ±10°, 250 ms |
| Alpha positivo / negativo | Cabina a derecha / izquierda | GIRAR_CABINA_DERECHA / GIRAR_CABINA_IZQUIERDA, sujetos a catálogo | ±15°, 250 ms |
| Primera fase vertical positiva / negativa y frenado contrario | Elevar / bajar pala | SUBIR_PALA / BAJAR_PALA, con alias en configuración | 5 m/s² por fase, 100–300 ms, bloqueo de 800 ms |
| Botones | Abrir/cerrar pala, subir/bajar brazo, luz y sonido | Nombres consultados en el catálogo | Pulso de 500 ms |
| Neutral, conflicto, pérdida de datos o liberación | DETENER | DETENER | Inmediato al detectar la condición |

Los códigos e IDs vigentes aparecen en la interfaz al cargar el catálogo. El dump histórico trae DETENER con ID 3 y código 9, dato que la aplicación nunca usa como respaldo. Si una asociación es ambigua o falta, se bloquea su envío. Brazo y pala tienen asociaciones distintas. Los signos de la tabla son iniciales. Verifica en cada teléfono con inclinaciones cortas y una sacudida desde neutral y ajusta `signs` en `config.js`. Alpha representa una intención direccional, sin equivalencia a grados de giro físico.

Para la sacudida se prefiere `acceleration`. Cuando faltan sus componentes se resta a `accelerationIncludingGravity` la proyección de 9.80665 m/s² calculada con la orientación. El método asume la convención de ejes del navegador y una orientación próxima en el tiempo. Las pruebas de proyección cubren tres poses conocidas. La estimación puede degradarse durante giros rápidos y necesita validación en los teléfonos de la entrega. Las muestras que superan 400 ms provocan desarme. Los pulsos de 500 ms son decisiones del navegador. El temporizador y el watchdog de motores corresponden al futuro firmware.


## Conexión sin credenciales

Pulsa Conectar al laboratorio. La pantalla consulta /health y /laboratorio-cv/catalogo y deriva /ws/laboratorio-cv de la misma dirección HTTPS. Puedes cambiar el servidor en el desplegable. El envío de gestos requiere sensores reales y habilitación explícita. El canal confirma simulaciones solo al emisor. Los gestos de cabina y elevación de pala quedan disponibles en local porque ese canal carece de esos nombres. Los códigos se muestran únicamente si hay catálogo.

El servidor debe tener HTTPS válido y admitir el origen de Pages en el canal de laboratorio y en el catálogo. La versión revisada solo admite la página de visión de Vercel en esas dos rutas. Requiere además CV_LAB_ENABLED y CV_LAB_PUBLIC_CATALOG activos. Las rutas de movimiento real siguen protegidas. Para utilizar el contrato original de movimientos autenticados se necesita la versión anterior. El canal de simulación carece de difusión a un segundo observador y de POST de movimientos.

## Verificación y publicación

Ejecuta npm test. Comprueba después en el teléfono los permisos, signos, pérdida de datos, liberación y recepción de cada confirmación. Publica el contenido en la raíz de main del repositorio laboratoriosensorial y selecciona esa raíz en Pages. Para integrar después en CONTROL reutiliza los motores puros e inyecta su controlador y sesión compartida. Mantén las lecturas en el navegador y el watchdog futuro en hardware.
