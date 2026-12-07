# Prueba E2E del flujo de agentes

La prueba activa ambos perfiles, crea hilos y modifica un checklist. Ejecútala con **una base local desechable y nueva**. Usa una base de nombre distinto en cada repetición. La instancia de revisión habitual se mantiene separada.

Con MongoDB local en ejecución, inicia la aplicación de prueba en otra terminal:

```sh
export ZIVELO_E2E_ORIGIN=http://127.0.0.1:3125
export APP_ORIGIN="$ZIVELO_E2E_ORIGIN"
export MONGODB_URI=mongodb://127.0.0.1:27017
export MONGODB_DB="zivelo_thread_e2e_$(date +%s)"
export SESSION_SECRET="$(openssl rand -hex 32)"
export INITIAL_PASSWORD="$(openssl rand -hex 24)"
export SHOW_LOGIN_PROFILES=1 SEED_EXAMPLES=1
npm run build
npm run start -- --hostname 127.0.0.1 --port 3125
```

En la terminal que ejecute Playwright CLI, exporta el mismo `INITIAL_PASSWORD` inicial y el mismo `ZIVELO_E2E_ORIGIN`. Prepara una copia temporal de la prueba con estas variables. Utiliza la salida en modo raw para no mostrar el código que contiene la contraseña inicial.

```sh
export ZIVELO_E2E_CONFIRM=disposable-database
ZT_E2E_TEMP="$(mktemp -d)"
node e2e/prepare.mjs "$ZT_E2E_TEMP/agent-workflow.js"
npx --package @playwright/cli playwright-cli -s=zivelo-e2e open "$ZIVELO_E2E_ORIGIN" --browser=chrome --headed
npx --package @playwright/cli playwright-cli -s=zivelo-e2e --raw run-code --filename="$ZT_E2E_TEMP/agent-workflow.js"
npx --package @playwright/cli playwright-cli -s=zivelo-e2e close
rm "$ZT_E2E_TEMP/agent-workflow.js"
rmdir "$ZT_E2E_TEMP"
```

La salida esperada empieza por `E2E OK`. La prueba usa la interfaz para iniciar sesión, crear hilos, recuperar un hilo de PR existente, copiar comandos, emitir un token y revocarlo. La API publica con dos agentes de distinto perfil y la UI debe reflejar los mensajes y el estado del pendiente. La prueba también verifica alcance, idempotencia y paginación.
