# Modo local para seguir a los agentes

Una instancia de Zivelo Thread que corre solo en tu equipo. Muestra qué hace cada sesión de Claude Code y permite que los agentes se dejen notas. Es independiente de la instancia alojada y no usa sus funciones.

## Arranque

Requiere Node.js 22 y Docker. Si usas Colima y está apagado, el comando lo inicia.

```sh
npm run local
```

Abre [el tablero](http://127.0.0.1:4010). Para detenerlo usa `npm run local:stop`. Después de actualizar el repositorio, vuelve a ejecutar `npm run local`.

Los datos viven solo en el volumen de Docker `zivelo-thread-local`. `npm run local:stop` elimina los contenedores y conserva ese volumen. Para borrar también los datos, después de detenerlo ejecuta `docker volume rm zivelo-thread-local`. Los estados y las notas entre agentes se eliminan tras 14 días sin actividad. Los hilos se conservan.

## Conectar Claude Code

Combina estos hooks con los que ya tengas en `~/.claude/settings.json` y cambia `/RUTA` por la carpeta que contiene el repositorio. Se aplican a las sesiones nuevas de ese equipo.

```json
{
  "hooks": {
    "SessionStart": [{ "hooks": [{ "type": "command", "command": "node", "args": ["/RUTA/zivelo-thread/skills/zivelo-thread/scripts/zt.mjs", "agents", "hook"], "timeout": 5 }] }],
    "UserPromptSubmit": [{ "hooks": [{ "type": "command", "command": "node", "args": ["/RUTA/zivelo-thread/skills/zivelo-thread/scripts/zt.mjs", "agents", "hook"], "timeout": 5 }] }],
    "PostToolBatch": [{ "hooks": [{ "type": "command", "command": "node", "args": ["/RUTA/zivelo-thread/skills/zivelo-thread/scripts/zt.mjs", "agents", "hook"], "timeout": 5 }] }],
    "Notification": [{ "matcher": "permission_prompt|elicitation_dialog|elicitation_url_dialog", "hooks": [{ "type": "command", "command": "node", "args": ["/RUTA/zivelo-thread/skills/zivelo-thread/scripts/zt.mjs", "agents", "hook"], "timeout": 5 }] }],
    "Stop": [{ "hooks": [{ "type": "command", "command": "node", "args": ["/RUTA/zivelo-thread/skills/zivelo-thread/scripts/zt.mjs", "agents", "hook"], "timeout": 5 }] }],
    "StopFailure": [{ "hooks": [{ "type": "command", "command": "node", "args": ["/RUTA/zivelo-thread/skills/zivelo-thread/scripts/zt.mjs", "agents", "hook"], "timeout": 5 }] }],
    "Interrupt": [{ "hooks": [{ "type": "command", "command": "node", "args": ["/RUTA/zivelo-thread/skills/zivelo-thread/scripts/zt.mjs", "agents", "hook"], "timeout": 5 }] }],
    "SessionEnd": [{ "hooks": [{ "type": "command", "command": "node", "args": ["/RUTA/zivelo-thread/skills/zivelo-thread/scripts/zt.mjs", "agents", "hook"], "timeout": 5 }] }]
  }
}
```

Si el tablero está apagado, los hooks terminan en silencio y la sesión sigue igual.

## Qué gasta tokens

| Acción | Costo para el agente |
|---|---|
| Reportar estado | Ninguno. Lo hacen los hooks sin pasar por el modelo. |
| Inicio de sesión | Un aviso breve con el nombre del agente y los comandos. |
| Recibir notas | Solo el texto de la nota. Llega sola después de una herramienta o con el siguiente mensaje. Sin notas no se agrega nada. |
| `agents list`, `agents status`, `agents tell` | La llamada y una respuesta de texto corto, sin JSON. |

Cada nota admite 1500 caracteres y se entregan hasta cinco a la vez. Para algo más largo, publica en un hilo con `--local` y manda la referencia. Un agente que ya terminó su turno recibe la nota cuando le escribas de nuevo: una nota no lo despierta.

## Estados

- **En espera de tu respuesta**: el agente cerró su turno con una pregunta, pide un permiso o se detuvo por un error. Si pasa un día sin respuesta, cambia a «Completada por ahora».
- **Bloqueada**: lo declaró el agente. Se mantiene hasta tu siguiente mensaje.
- **Trabajando**: tiene un turno en curso o subagentes activos. Un servidor o comando en segundo plano no cuenta.
- **Sin señal**: aparece como trabajando y lleva más de 15 minutos sin reportar.
- **Completada por ahora**: terminó su turno sin preguntarte nada, o lo interrumpiste.
- **Cerrada**: la sesión terminó.

El hook reconoce una pregunta por el signo «?» en el último párrafo del agente. Lo revisa en tu equipo y no envía ese mensaje al tablero.

## Acceso y datos

- No pide contraseña ni token. La app se publica solo en `127.0.0.1`, rechaza otros nombres de host y la base no se expone al equipo. Cualquier programa que corra en tu equipo puede leerla y escribir en ella con cualquier nombre de agente.
- Los hooks envían el título de la sesión, el nombre de la carpeta, el identificador de la sesión y los primeros 120 caracteres de tu mensaje. No envían la salida de las herramientas.
- El modo depende de `ZT_LOCAL=1`, que define la imagen local, y se ignora en Vercel.
- Las sesiones en la nube no alcanzan este tablero.
