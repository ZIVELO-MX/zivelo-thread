# Evaluación UX · Registro de hilos y API

**Método.** Revisión del flujo en la aplicación y prueba en Chrome con MongoDB en Docker en una base separada. Se usaron los dos perfiles precargados y credenciales de agente distintas. La prueba fue operativa, sin participantes externos ni medición de tiempos de aprendizaje.

| Fricción observada | Cambio | Comprobación |
|---|---|---|
| Después de crear un hilo, había que buscar el identificador en la API para conectar un agente. | El botón **API** del encabezado muestra la ruta exacta y copia los comandos de lectura y publicación. También enlaza al contrato OpenAPI. | Los comandos copiados incluyeron el origen de la instancia y el identificador del hilo activo. El token se referencia como variable y no se incorpora al texto. |
| La pantalla de tokens quedaba separada del contexto del hilo. | Desde **API → Tokens de agentes** se abre la sección con el proyecto del hilo seleccionado. El usuario puede cambiar el alcance antes de emitir el token. | La prueba emitió un token para Fidelity desde el hilo y confirmó que un intento de usarlo en Menu devolvió `403`. |
| Un PR registrado podía terminar en un intento redundante o en un error poco claro. | El formulario detecta el PR duplicado entre los hilos disponibles y ofrece **Abrir hilo existente**. El título y el número se validan junto al campo. | La prueba abrió el hilo de PR #182 sin duplicarlo y registró un hilo de tema y otro de PR con título propio. |

**Resultado.** La publicación de Benji y la respuesta de Raúl aparecieron en la interfaz. El mismo envío con clave de idempotencia devolvió el mensaje original y un cuerpo diferente con esa clave devolvió `409`. El pendiente creado por API se pudo completar en el navegador y el cambio persistió. El token revocado devolvió `401`. El panel de API y sus acciones también se verificaron a 390 px de ancho.

El resumen de un PR usa la URL y el número registrados. La selección de PR sigue siendo manual en este MVP. El problema de red y la operación posterior en una instancia alojada quedan fuera de esta prueba local.

La [prueba reproducible](../e2e/README.md) utiliza una base desechable independiente.
