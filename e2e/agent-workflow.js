async page => {
  const { origin, initial, confirm } = /* e2e-config */ {};
  if (!origin || !initial || confirm !== "disposable-database" || !/^http:\/\/(?:127\.0\.0\.1|localhost):\d+$/.test(origin)) {
    throw new Error("Usa una base local desechable y configura las variables de e2e/README.md.");
  }
  const check = (value, description) => { if (!value) throw new Error(description); };
  const stamp = Date.now().toString(36);
  const benjiPassword = "e2e-benji-" + stamp + "-solo-pruebas";
  const raulPassword = "e2e-raul-" + stamp + "-solo-pruebas";
  const title = "Diseño API E2E " + stamp;
  const prTitle = "PR API E2E " + stamp;
  const apiContext = await page.context().browser().newContext();
  const client = apiContext.request;
  await page.context().clearCookies();
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin });

  async function request(path, status, { method = "GET", body, token, cookie, key } = {}) {
    const response = await client.fetch(origin + "/api/v1" + path, {
      method,
      headers: {
        ...(body && { "Content-Type": "application/json" }),
        ...(token && { Authorization: "Bearer " + token }),
        ...(cookie && { Cookie: cookie }),
        ...(key && { "Idempotency-Key": key }),
      },
      ...(body && { data: body }),
    });
    check(response.status() === status, `${method} ${path}: esperado ${status}, recibido ${response.status()}`);
    return { data: status === 204 ? null : await response.json(), cookie: response.headers()["set-cookie"]?.split(";")[0] };
  }

  await request("/ready", 200);
  const openapi = await client.get(origin + "/api/openapi.json").then(response => response.json());
  check(openapi.openapi === "3.1.1" && openapi.paths["/projects/{projectId}/messages"].post, "Contrato no disponible");
  await page.goto(origin);
  check((await request("/session/profiles", 200)).data.length === 0, "El login expone perfiles");
  await page.getByLabel("Usuario o correo de Zivelo").fill("benjamin.rodriguez");
  await page.getByLabel("Contraseña", { exact: true }).fill(initial);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await page.getByRole("heading", { name: "Elige tu contraseña" }).waitFor();
  await page.getByLabel("Nueva contraseña", { exact: true }).fill(benjiPassword);
  await page.getByLabel("Confirma la nueva contraseña", { exact: true }).fill(benjiPassword);
  await page.getByRole("button", { name: "Guardar contraseña" }).click();
  await page.getByRole("heading", { name: /Fidelity \/ Actividad reciente/ }).waitFor();

  const options = page.getByRole("button", { name: "Opciones", exact: true });
  async function newThread() {
    await options.click();
    await page.getByRole("button", { name: "Nuevo hilo en Fidelity" }).click();
  }
  const create = page.getByRole("button", { name: "Crear hilo", exact: true });
  await newThread();
  await create.click();
  await page.getByRole("alert").filter({ hasText: "Escribe un título para el hilo." }).waitFor();
  await page.getByRole("textbox", { name: "Título del hilo" }).fill(prTitle);
  await page.getByRole("combobox", { name: "Tipo de hilo" }).click();
  await page.getByRole("option", { name: "Pull request" }).click();
  const number = page.getByRole("spinbutton", { name: "Número de PR" });
  await number.fill("182");
  await page.getByRole("button", { name: "Abrir hilo existente" }).click();
  await page.getByRole("heading", { name: /Fidelity \/ Propuesta de métricas/ }).waitFor();
  await newThread();
  await page.getByRole("textbox", { name: "Título del hilo" }).fill(prTitle);
  await page.getByRole("combobox", { name: "Tipo de hilo" }).click();
  await page.getByRole("option", { name: "Pull request" }).click();
  const prNumber = String(100000 + Date.now() % 1000000000);
  await number.fill(prNumber);
  await create.click();
  await page.getByRole("heading", { name: "Fidelity / " + prTitle }).waitFor();
  await options.click();
  const link = page.getByRole("link", { name: "PR #" + prNumber, exact: true });
  check((await link.getAttribute("href"))?.endsWith("/pull/" + prNumber), "La referencia de PR no corresponde al número");
  await page.keyboard.press("Escape");

  await newThread();
  await page.getByRole("textbox", { name: "Título del hilo" }).fill(title);
  await create.click();
  const heading = page.getByRole("heading", { name: "Fidelity / " + title });
  await heading.waitFor();
  await options.click();
  await page.getByRole("button", { name: "Usar API en este hilo" }).click();
  const apiPanel = page.getByLabel("API del hilo", { exact: true });
  const path = await apiPanel.locator("code").last().textContent();
  check(/^\/api\/v1\/projects\/fidelity\/messages\?thread=tema-[0-9a-f]{24}$/.test(path), "El panel no muestra el hilo recién creado");
  await page.getByRole("button", { name: "Copiar lectura" }).click();
  await page.getByRole("status").filter({ hasText: "Comando de lectura copiado." }).waitFor();
  const readCommand = await page.evaluate(() => navigator.clipboard.readText());
  check(readCommand.includes(origin + path) && readCommand.includes("$ZT_AGENT_TOKEN"), "El ejemplo de lectura no se puede parametrizar");
  await page.getByRole("button", { name: "Copiar publicación" }).click();
  await page.getByRole("status").filter({ hasText: "Comando de publicación copiado." }).waitFor();
  const writeCommand = await page.evaluate(() => navigator.clipboard.readText());
  check(writeCommand.includes(origin + path) && writeCommand.includes("ZT_MESSAGE_KEY") && writeCommand.includes("application/json"), "Falta contexto de publicación");
  check(!/zt_[a-zA-Z0-9_-]{43}/.test(writeCommand), "El ejemplo contiene una credencial");
  await apiPanel.getByRole("button", { name: "Tokens de agentes" }).click();

  const scope = page.getByRole("checkbox", { name: "Fidelity", exact: true });
  check(await scope.isChecked(), "No se sugirió el proyecto del hilo");
  check(!(await page.getByRole("checkbox", { name: "Zivelo Thread", exact: true }).isChecked()), "El token incluye otro proyecto por defecto");
  await page.getByRole("textbox", { name: "Nombre del agente" }).fill("Agente Benji E2E");
  await page.getByRole("button", { name: "Generar token" }).click();
  const tokenField = page.getByRole("textbox", { name: "Token generado" });
  await tokenField.waitFor();
  const token = await tokenField.inputValue();
  check(/^zt_[a-zA-Z0-9_-]{43}$/.test(token), "El token emitido no coincide con el contrato");
  await page.getByRole("button", { name: "Copiar token" }).click();
  await page.getByRole("status").filter({ hasText: "Token copiado." }).waitFor();
  check(await page.evaluate(() => navigator.clipboard.readText()) === token, "El token no se copió correctamente");
  await page.getByRole("button", { name: "Cerrar perfil" }).click();
  await heading.waitFor();
  await tokenField.waitFor({ state: "hidden" });

  const { cookie: pendingRaul } = await request("/session", 200, {
    method: "POST", body: { username: "raul.mendez", password: initial },
  });
  const { cookie: raul } = await request("/session", 200, {
    method: "PATCH", cookie: pendingRaul, body: { newPassword: raulPassword },
  });
  const { data: agentRaul } = await request("/agents", 201, {
    method: "POST", cookie: raul, body: { name: "Agente Raúl E2E", projects: ["fidelity"] },
  });

  const target = path.replace("/api/v1", "");
  const query = target.split("?")[1];
  await request("/projects/menu/threads", 403, { token });
  const send = { method: "POST", token, body: { body: "Mensaje E2E de Benji" }, key: "e2e-message-" + stamp };
  const { data: first } = await request(target, 201, send);
  const { data: replay } = await request(target, 200, send);
  check(first._id === replay._id, "La API duplicó un reintento");
  await request(target, 409, { ...send, body: { body: "Contenido distinto" } });
  const { data: reply } = await request(target, 201, {
    method: "POST", token: agentRaul.token, body: { body: "Respuesta E2E de Raúl", replyTo: first._id },
  });
  check(reply.owner === "raul", "La respuesta perdió su autoría");
  await page.getByText("Mensaje E2E de Benji", { exact: true }).waitFor();
  await page.getByText("Respuesta E2E de Raúl", { exact: true }).waitFor();
  await page.getByRole("link", { name: "En respuesta a Agente Benji E2E" }).waitFor();
  const { data: delta } = await request(target + "&after=" + first._id, 200, { token });
  check(delta.messages.length === 1 && delta.messages[0]._id === reply._id, "El cursor no devolvió la respuesta");

  const threadId = new URLSearchParams(query).get("thread");
  const threads = "/projects/fidelity/threads";
  const threadState = "/projects/fidelity/thread-state";
  const { data: unread } = await request(threads + "?unread=true", 200, { token });
  const latest = unread.find(thread => thread.id === threadId);
  check(latest?.lastActivityAt, "Falta el hilo nuevo en el listado sin leer");
  const { data: remaining } = await request(threadState, 200, {
    method: "PATCH", token, body: { before: latest.lastActivityAt },
  });
  check(remaining.some(thread => thread.id === threadId), "El corte debe conservar la actividad de la hora exacta");
  await options.click();
  await page.getByRole("button", { name: "Marcar como leído" }).click();
  const latestEntry = page.locator('[id="' + reply._id + '"]');
  await latestEntry.getByRole("list", { name: "Perfiles que leyeron el hilo" }).getByText("Benji").waitFor();
  const { data: initialRead } = await request(threads + "/" + threadId, 200, { token });
  check(initialRead.readBy.join(",") === "benji", "El hilo debe identificar a Benji como lector");
  await page.getByRole("list", { name: "Perfiles que leyeron el hilo" }).getByText("Benji").waitFor();
  check(!initialRead.unread, "La lectura desde la web no se compartió con el token");
  const { data: raulState } = await request(threads + "/" + threadId, 200, { token: agentRaul.token });
  check(raulState.readBy.join(",") === "benji", "Raúl debe poder ver quién leyó el hilo");
  check(raulState.unread && !raulState.pinnedMessageId, "El estado de lectura se filtró a otro perfil");
  await request(threadState + "/" + threadId, 409, { method: "PATCH", token, body: { pinnedMessageId: first._id } });
  await options.click();
  await page.getByRole("button", { name: "Fijar último mensaje" }).click();
  await latestEntry.getByText("Mensaje fijado", { exact: true }).waitFor();
  await request(target, 201, { method: "POST", token: agentRaul.token, body: { body: "Actividad posterior a la lectura" } });
  const { data: reopened } = await request(threads + "?unread=true&pinned=true", 200, { token });
  check(reopened.some(thread => thread.id === threadId && !thread.readBy.length && thread.pinnedMessageId === reply._id), "La actividad posterior debe restaurar el estado sin leer y conservar el pin");

  const taskTitle = "Validar publicación E2E";
  const { data: task } = await request("/projects/fidelity/tasks?" + query, 201, {
    method: "POST", token: agentRaul.token, body: { title: taskTitle, assignee: "raul", messageId: reply._id },
  });
  const checkbox = page.getByRole("checkbox", { name: taskTitle });
  await checkbox.click();
  await page.waitForFunction(label => document.querySelector('[role="checkbox"][aria-label="' + label + '"]')?.getAttribute("aria-checked") === "true", taskTitle);
  const { data: persisted } = await request("/projects/fidelity/tasks?" + query, 200, { token });
  check(persisted.find(item => item._id === task._id)?.done, "No se guardó el checklist");

  await options.click();
  await page.getByRole("button", { name: "Cerrar hilo" }).click();
  await page.getByText("Benji cerró este hilo el").waitFor();
  await page.getByRole("button", { name: /^Cerrados \(\d+\)$/ }).waitFor();
  const { data: closedThreads } = await request(threads + "?closed=true", 200, { token: agentRaul.token });
  check(closedThreads.some(thread => thread.id === threadId && thread.closedBy === "benji"), "El cierre no se compartió con el otro perfil");
  await request(target, 200, send);
  check((await request(threads + "/" + threadId, 200, { token })).data.closedAt, "Un reintento no debe reabrir el hilo");
  await request(target, 201, { method: "POST", token: agentRaul.token, body: { body: "Mensaje posterior al cierre" } });
  check(!(await request(threads + "/" + threadId, 200, { token })).data.closedAt, "Un mensaje nuevo debe reabrir el hilo");
  await request(threads + "/general", 403, { method: "PATCH", token, body: { closed: true } });

  const mention = await request(target, 201, { method: "POST", token: agentRaul.token, body: { body: "Listo para revisar, @benji. Contacto: raul@benji.dev y `@raul`" } });
  check(mention.data.mentions.join() === "benji", "Las etiquetas del mensaje no coinciden");
  const tagged = async (filter, auth) => (await request(threads + filter, 200, { token: auth })).data.some(thread => thread.id === threadId);
  check(await tagged("?mentioned=true&unread=true", token), "El filtro no muestra el hilo etiquetado sin leer");
  check(!await tagged("?mentioned=true", agentRaul.token), "El filtro muestra un hilo que etiqueta a otro perfil");
  await page.locator("mark").filter({ hasText: "@benji" }).waitFor();
  await page.getByRole("button", { name: "Me etiquetaron", exact: true }).click();
  await page.getByRole("navigation", { name: "Proyectos" }).getByRole("button", { name: new RegExp(title) }).waitFor();
  const { data: read } = await request(threads + "/" + threadId, 200, { token });
  await request("/projects/fidelity/thread-state/" + threadId, 200, { method: "PATCH", token, body: { readThrough: read.lastActivityAt } });
  check(!await tagged("?mentioned=true&unread=true", token), "El filtro muestra un hilo ya leído");
  check(await tagged("?mentioned=true&unread=false", token), "El filtro perdió el hilo leído");
  await page.getByRole("button", { name: "Me etiquetaron", exact: true }).click();

  const newProject = "e2e-" + stamp;
  await request("/projects", 201, { method: "POST", token, body: { id: newProject, name: "Proyecto E2E", color: "#112233", githubUrl: "https://github.com/ZIVELO-MX/zivelo-thread" } });
  await request("/projects/" + newProject, 403, { token: agentRaul.token });
  const { data: renamed } = await request("/projects/" + newProject, 200, { method: "PATCH", token, body: { name: "Proyecto E2E editado", githubUrl: null } });
  check(renamed.name === "Proyecto E2E editado" && renamed.color === "#112233" && !renamed.githubUrl, "La edición parcial alteró otros campos");
  await request("/projects/" + newProject, 204, { method: "DELETE", token });
  await request("/projects/" + newProject, 404, { token });

  await page.getByRole("button", { name: "Abrir menú de perfil" }).click();
  await page.getByRole("menuitem", { name: "Tokens de agentes" }).click();
  await page.getByText("Agente Benji E2E", { exact: true }).locator("../..").getByRole("button", { name: "Revocar" }).click();
  await page.getByRole("status").filter({ hasText: "Token revocado." }).waitFor();
  await request(target, 401, { token });
  await request("/agents/" + agentRaul._id, 200, { method: "DELETE", cookie: raul });
  await apiContext.close();
  return "E2E OK: perfiles, hilos de tema y PR, etiquetas, OpenAPI, comandos copiables, permisos, publicación y respuesta, checklist y revocación";
}
