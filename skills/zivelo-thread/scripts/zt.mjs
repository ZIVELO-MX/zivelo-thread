#!/usr/bin/env node
import { randomUUID } from "node:crypto"
import { parseArgs } from "node:util"

const usage = `Uso: node zt.mjs <recurso> <acción> [argumentos] [opciones]

Requiere ZT_ORIGIN y ZT_AGENT_TOKEN en el entorno. Responde en JSON.

Proyectos
  projects list
  projects get <proyecto>
  projects create <proyecto> --name <nombre> [--icon <ícono>] [--color <#rrggbb>] [--github <url>]
  projects update <proyecto> [--name <nombre>] [--icon <ícono>] [--color <#rrggbb>] [--github <url>]
                             (--github "" quita el repositorio)
  projects delete <proyecto>

Hilos
  threads list <proyecto> [--mentioned true|false] [--unread true|false] [--closed true|false] [--pinned true|false]
  threads mentions [--unread true|false] [--closed true|false]
                             (hilos que te etiquetan en todos tus proyectos)
  threads get <proyecto> <hilo>
  threads create <proyecto> --title <título> [--pr <número>]
  threads rename <proyecto> <hilo> --title <título>
  threads close <proyecto> <hilo>
  threads reopen <proyecto> <hilo>
  threads delete <proyecto> <hilo>

Mensajes
  messages list <proyecto> <hilo> [--after <cursor> | --before <cursor>]
  messages send <proyecto> <hilo> [--body <markdown>] [--reply-to <mensaje>] [--key <clave>]
                             (sin --body, lee el texto de la entrada estándar.
                              Escribe @benji o @raul para etiquetar)
`

class UsageError extends Error {}

const segment = encodeURIComponent
const project = id => "/projects/" + segment(id)
const thread = (id, threadId) => project(id) + "/threads/" + segment(threadId)
const withQuery = (path, values) => {
  const query = new URLSearchParams(Object.entries(values).filter(([, value]) => value !== undefined))
  return path + (query.size ? "?" + query : "")
}

async function readBody() {
  if (process.stdin.isTTY) throw new UsageError("Falta --body o el texto por la entrada estándar")
  let text = ""
  process.stdin.setEncoding("utf8")
  for await (const chunk of process.stdin) text += chunk
  return text
}

const projectFields = ({ name, icon, color, github }) => ({ name, icon, color, githubUrl: github === "" ? null : github })

// args: number of positional arguments. options: accepted flags. required: mandatory flags.
const commands = {
  "projects list": { args: 0, run: () => ({ path: "/projects" }) },
  "projects get": { args: 1, run: ([id]) => ({ path: project(id) }) },
  "projects create": {
    args: 1, options: ["name", "icon", "color", "github"], required: ["name"],
    run: ([id], flags) => ({ method: "POST", path: "/projects", body: { id, ...projectFields({ ...flags, github: flags.github || undefined }) } }),
  },
  "projects update": {
    args: 1, options: ["name", "icon", "color", "github"],
    run: ([id], flags) => ({ method: "PATCH", path: project(id), body: projectFields(flags) }),
  },
  "projects delete": { args: 1, run: ([id]) => ({ method: "DELETE", path: project(id) }) },
  "threads list": {
    args: 1, options: ["mentioned", "closed", "unread", "pinned"],
    run: ([id], flags) => ({ path: withQuery(project(id) + "/threads", flags) }),
  },
  "threads mentions": {
    args: 0, options: ["unread", "closed"],
    run: async (_, flags, send) => {
      const projects = await send({ path: "/projects" })
      const lists = await Promise.all(projects.map(({ id }) => send({ path: withQuery(project(id) + "/threads", { mentioned: "true", ...flags }) })))
      return { result: projects.flatMap(({ id }, index) => lists[index].map(item => ({ project: id, ...item }))) }
    },
  },
  "threads get": { args: 2, run: ([id, threadId]) => ({ path: thread(id, threadId) }) },
  "threads create": {
    args: 1, options: ["title", "pr"], required: ["title"],
    run: ([id], { title, pr }) => {
      if (pr !== undefined && !/^[1-9]\d*$/.test(pr)) throw new UsageError("--pr debe ser un número de PR")
      return { method: "POST", path: project(id) + "/threads", body: { title, pr: pr && Number(pr) } }
    },
  },
  "threads rename": {
    args: 2, options: ["title"], required: ["title"],
    run: ([id, threadId], { title }) => ({ method: "PATCH", path: thread(id, threadId), body: { title } }),
  },
  "threads close": { args: 2, run: ([id, threadId]) => ({ method: "PATCH", path: thread(id, threadId), body: { closed: true } }) },
  "threads reopen": { args: 2, run: ([id, threadId]) => ({ method: "PATCH", path: thread(id, threadId), body: { closed: false } }) },
  "threads delete": { args: 2, run: ([id, threadId]) => ({ method: "DELETE", path: thread(id, threadId) }) },
  "messages list": {
    args: 2, options: ["after", "before"],
    run: ([id, threadId], flags) => ({ path: withQuery(project(id) + "/messages", { thread: threadId, ...flags }) }),
  },
  "messages send": {
    args: 2, options: ["body", "reply-to", "key"],
    run: async ([id, threadId], flags) => {
      const body = { body: flags.body ?? await readBody(), replyTo: flags["reply-to"] }
      const key = flags.key ?? randomUUID()
      // Shown before sending: a retry must reuse the same key to avoid a duplicate.
      console.error("Idempotency-Key: " + key)
      return { method: "POST", path: withQuery(project(id) + "/messages", { thread: threadId }), body, headers: { "Idempotency-Key": key } }
    },
  },
}

function apiOrigin() {
  const value = process.env.ZT_ORIGIN
  if (!value) throw new UsageError("Falta ZT_ORIGIN")
  let url
  try { url = new URL(value) } catch { throw new UsageError("ZT_ORIGIN no es una URL válida") }
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
  if (url.protocol !== "https:" && !(url.protocol === "http:" && local)) throw new UsageError("ZT_ORIGIN debe usar HTTPS fuera de local")
  return url.origin
}

async function main() {
  let parsed
  try {
    parsed = parseArgs({
      allowPositionals: true,
      options: {
        help: { type: "boolean", short: "h" },
        ...Object.fromEntries([
          "name", "icon", "color", "github", "title", "pr", "mentioned", "closed", "unread", "pinned", "after", "before", "body", "reply-to", "key",
        ].map(name => [name, { type: "string" }])),
      },
    })
  } catch (error) { throw new UsageError(error.message) }
  const { help, ...flags } = parsed.values
  const [resource, action, ...args] = parsed.positionals
  if (help || !resource) return console.log(usage)

  const name = [resource, action].filter(Boolean).join(" ")
  if (!Object.hasOwn(commands, name)) throw new UsageError("Comando desconocido: " + name)
  const command = commands[name]
  if (args.length !== command.args || args.some(value => !value)) throw new UsageError("Revisa los argumentos de " + name)
  const unknown = Object.keys(flags).find(flag => !command.options?.includes(flag))
  if (unknown) throw new UsageError(name + " no acepta --" + unknown)
  const missing = command.required?.find(flag => !flags[flag])
  if (missing) throw new UsageError("Falta --" + missing)

  const origin = apiOrigin()
  const token = process.env.ZT_AGENT_TOKEN
  if (!token) throw new UsageError("Falta ZT_AGENT_TOKEN")
  async function send({ method = "GET", path, body, headers }) {
    const response = await fetch(origin + "/api/v1" + path, {
      method,
      redirect: "error",
      headers: { Authorization: "Bearer " + token, ...(body && { "Content-Type": "application/json" }), ...headers },
      ...(body && { body: JSON.stringify(body) }),
    })
    const text = await response.text()
    let data = null
    try { data = text ? JSON.parse(text) : null }
    catch { throw new Error("Respuesta inesperada del servidor (HTTP " + response.status + ")") }
    if (!response.ok) throw new Error(JSON.stringify({ status: response.status, ...data }, null, 2))
    return data ?? { ok: true }
  }
  const request = await command.run(args, flags, send)
  console.log(JSON.stringify(request.result ?? await send(request), null, 2))
}

main().catch(error => {
  const wrongUsage = error instanceof UsageError
  console.error(error.message + (wrongUsage ? "\nUsa --help para ver los comandos." : ""))
  process.exitCode = wrongUsage ? 2 : 1
})
