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
| `api-client.js` | Fetch, Bearer, validación de respuesta y timeout de 5 s. Comprueba la ruta y el ID del POST con el adaptador de pruebas. |
| `ws-client.js` | Autentica en el handshake, espera estado inicial, comprueba comunicación con ping/pong, filtra por vehículo y deduplica por ID. Reintenta con 1, 2, 4, 8 y 15 s tras fallos consecutivos. |
| `ui.js` | Coordina sensores, motores, interacción accesible, consola y resultado de cada etapa. Comprueba el flujo completo mediante el simulador. |

El flujo es **muestra → interpretación → habilitación → resolución de catálogo → solicitud REST → aceptación HTTP → observación WSS**. El simulador recorre hasta la interpretación y el control local. La consola conserva las últimas 60 entradas.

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

## REST, WSS y RDS

El perfil inicial corresponde a los ZIP revisados. Si cambia el host, pega el origen en **API HTTPS**, sin `/docs`, y pulsa **Aplicar y verificar conexión** antes de iniciar sesión. Deja WSS alternativa vacía para derivarla del origen. Usa únicamente el servidor del laboratorio que conoces. La URL aplicada dura hasta la recarga. Edita `assets/js/config.js` para cambiar el valor inicial o la unidad. Para un contrato diferente, adapta `api-client.js` y `ws-client.js` tras verificar el Swagger. TLS válido y CORS del origen de Pages son requisitos de la prueba real.

- `GET /health` indica API y RDS. Si no se confirma RDS aparece **Sin verificar**.
- `POST /auth/login` recibe correo y contraseña. El JWT temporal reside en memoria. `GET /vehiculos/1/comandos` obtiene los IDs y códigos.
- `POST /vehiculos/1/movimientos` envía `id_comando` y `origen: "SENSORES_52"`. El `201` se muestra como aceptación HTTP.
- WSS ofrece `bearer` y el JWT como subprotocolos y espera `estado_inicial`. Para el cliente independiente, configura en Postman o equivalente `Sec-WebSocket-Protocol: bearer, <JWT temporal>` y conecta al mismo WSS. Confirma `estado_inicial`, envía el texto `ping` y observa `pong`. El acceso al socket selecciona la unidad activa. Confirma placa desconectada y sesión de laboratorio aislada antes de conectar ambos clientes.
- Si llega `movimiento`, se filtra por unidad y se registra por separado del HTTP. La coincidencia temporal usa ID, código, origen y una ventana de 8 s, porque el `event_id` no figura en la respuesta REST. Un evento acredita una notificación del servidor.
- Con el backend de los ZIP y sin placa, el POST devuelve `409` antes de escribir y antes de emitir `movimiento`. Un entorno aislado ya existente que acepte órdenes sin placa permitiría completar la prueba positiva. La interfaz muestra el rechazo y conserva la evidencia de HTTP y WSS por separado.

## Pruebas

Ejecuta `npm test` con Node.js 20 o posterior. Las trece pruebas cubren neutral, ruido, cruce circular, estabilidad, conflicto, pantalla rotada, proyección, sacudida, pérdida de datos, catálogo, control y adaptadores con dobles de prueba.

| Caso funcional pendiente de ejecutar en teléfono o servicio real | Comprobación |
| --- | --- |
| Permisos iOS/Android, denegación y datos nulos | Ver ausencia de lectura y estado DESARMADO; volver a activar desde un clic. |
| Cada gesto y botón en local | Ver intención y DETENER al liberar; probar signos en retrato y paisaje tras recalibrar. |
| Ocultar, desenfocar, perder sensores o girar pantalla | Ver desarme; retornar a neutral y habilitar con una pulsación nueva. |
| TLS, CORS, JWT incorrecto, cierre WSS y red sin conexión | Ver error y desarme. La reconexión requiere rearme explícito antes de una nueva orden. |
| API/RDS y WSS en navegador más cliente independiente | Consultar diagnóstico, abrir ambos sockets y verificar estado inicial y pong. |
| Cada asociación real sin placa | Solicitar con habilitación mantenida, esperar rechazo 409 según el ZIP y comprobar ausencia de movimiento asociado en ambos clientes. |
| Orden aceptada en entorno aislado que la permita | Registrar solicitud, HTTP 201 y evento en ambos clientes con UTC y código; documentar la correlación aproximada. |

## Checklist de seguridad

- [x] Local y desarmado al iniciar. Simulador local sin transporte de órdenes.
- [x] JWT en memoria, URLs seguras, sin claves AWS, RDS o tokens en los archivos.
- [x] Datos remotos mediante `textContent`; no se envían muestras de sensores.
- [x] Neutral y habilitación mantenida, sin colas de reenvío ni rearme por reconexión.
- [x] DETENER puede solicitarse por REST tras perder WSS si hay sesión y catálogo válidos. El POST prioritario puede coincidir con otro ya en tránsito. El navegador no garantiza el orden de llegada, aceptación ni detención física.
- [ ] Verificar TLS, origen autorizado, catálogo vigente y doble cliente en el despliegue real.

## GitHub Pages

Publica en un repositorio nuevo de esta práctica. Desde la carpeta del proyecto, agrega los archivos a Git y sube `main`. En **Settings → Pages → Build and deployment** elige **Deploy from a branch**, `main` y `/(root)`. Abre la URL HTTPS que muestra Pages. Si el servidor conserva los ajustes del ZIP, acepta el origen `https://yolotzingranados.github.io`. Otro propietario cambiaría el origen y necesita autorización en el despliegue existente para REST y WSS. La publicación local sigue funcionando aunque el origen remoto no esté autorizado.

## Integración futura con CONTROL

Reutiliza `SensorManager`, `orientationStep` y `shakeStep`. Entrega las intenciones semánticas al controlador de órdenes de CONTROL e inyecta su reloj, catálogo, transporte y política de permisos. Mantén una sesión, un WebSocket y un árbitro de movimientos por vehículo. Gestiona alta y baja de listeners al entrar y salir de la vista. Conserva arriba la prioridad STOP y el rearme por neutral. Verifica el watchdog en firmware antes de habilitar motores.

Referencias: [permisos de movimiento](https://developer.mozilla.org/en-US/docs/Web/API/DeviceMotionEvent/requestPermission_static), [permisos de orientación](https://developer.mozilla.org/en-US/docs/Web/API/DeviceOrientationEvent/requestPermission_static), [fuente de publicación de GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site).
