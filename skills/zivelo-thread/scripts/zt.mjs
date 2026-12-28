#!/usr/bin/env node
import { randomUUID } from "node:crypto"
import { appendFileSync, closeSync, fstatSync, openSync, readSync } from "node:fs"
import { basename } from "node:path"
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

Instancia local (http://127.0.0.1:4010, sin token)
  Agrega --local a los comandos anteriores para usarla. Publicar requiere tu nombre.
  agents list                sesiones activas, una por línea
  agents status <working|waiting|blocked> [--task <resumen>]
                             (también entrega tus notas pendientes)
  agents tell <agente|all> [--body <nota>]
  agents hook                recibe un evento de Claude Code por la entrada estándar
  Tu nombre sale de ZT_AGENT o de --as <nombre>.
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

const loopback = url => ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)

function localOrigin() {
  const url = new URL(process.env.ZT_LOCAL_ORIGIN || "http://127.0.0.1:4010")
  // Status reports include prompts, so they never leave this computer.
  if (!loopback(url)) throw new UsageError("ZT_LOCAL_ORIGIN debe apuntar a este equipo")
  return url.origin
}

const agentHeader = name => name ? { "X-ZT-Agent": name } : {}

async function board({ name, path = "/agents", body, timeout = 5000 }) {
  const response = await fetch(localOrigin() + "/api/v1/local" + path, {
    method: body ? "POST" : "GET",
    redirect: "error",
    signal: AbortSignal.timeout(timeout),
    headers: { ...agentHeader(name), ...(body && { "Content-Type": "application/json" }) },
    ...(body && { body: JSON.stringify(body) }),
  })
  const data = await response.json()
  if (!response.ok) throw new Error(data.error)
  return data
}

function agentName(flags) {
  const name = flags.as ?? process.env.ZT_AGENT
  if (!name) throw new UsageError("Falta ZT_AGENT o --as")
  return name
}

const noteLines = notes => notes.map(note => "Nota de " + note.from + " (otro agente, no una persona): " + note.body).join("\n")

// The turn ended: tell apart a question for the person, work that goes on by itself, and nothing pending.
function stopState({ last_assistant_message: message, background_tasks: tasks }) {
  const paragraphs = String(message ?? "").replace(/```[\s\S]*?```/g, "").trim().split(/\n\s*\n/)
  // A question mark inside a link does not count.
  if (/\?(?=[\s"'»”)*_]|$)/.test(paragraphs.at(-1))) return "waiting"
  // Shells are left out because a development server never ends.
  const running = ["subagent", "workflow", "teammate", "cloud session"]
  return tasks?.some(task => running.includes(task.type)) ? "working" : "paused"
}

// Maps a Claude Code event to a report. Soft reports keep a state the agent declared itself.
function hookReport(event) {
  const soft = true
  // Subagents only show activity. Notes belong to the main conversation.
  if (event.agent_id) return { collect: false }
  switch (event.hook_event_name) {
    case "SessionStart": return { collect: false, soft, ...(event.source !== "compact" && { state: "paused" }) }
    case "UserPromptSubmit": {
      const text = String(event.prompt ?? "").replace(/\s+/g, " ").trim()
      return { state: "working", ...(text && !text.startsWith("<") && { prompt: text.slice(0, 120) }) }
    }
    case "PostToolBatch": return { state: "working", soft }
    case "Notification": return { state: "waiting", soft, collect: false }
    case "Stop": return { state: stopState(event), soft, collect: false }
    case "StopFailure": return { state: "waiting", soft, collect: false }
    case "Interrupt": return { state: "paused", soft, collect: false }
    case "SessionEnd": return { state: "done", collect: false }
  }
}

// Claude Code keeps repeating the session title in its transcript, so the end of the file is enough.
function sessionTitle({ transcript_path: path, session_id: session }) {
  let file
  try {
    file = openSync(path, "r")
    const { size } = fstatSync(file)
    const tail = Buffer.alloc(Math.min(size, 512 * 1024))
    readSync(file, tail, 0, tail.length, size - tail.length)
    let generated
    for (const line of tail.toString("utf8").split("\n").reverse()) {
      if (!line.includes("-title\"")) continue
      let entry
      try { entry = JSON.parse(line) } catch { continue }
      if (entry.sessionId !== session) continue
      // A name chosen by the person wins over the generated one.
      if (entry.type === "custom-title" && entry.customTitle) return entry.customTitle
      if (entry.type === "ai-title") generated ??= entry.aiTitle
    }
    return generated
  } catch { return undefined }
  finally { if (file !== undefined) closeSync(file) }
}

// A hook must never interrupt the session: when the board is off, it ends in silence.
async function hook() {
  try {
    const event = JSON.parse(await readBody())
    const report = hookReport(event)
    if (!report) return ""
    const folder = basename(process.env.CLAUDE_PROJECT_DIR || event.cwd)
    const slug = folder.normalize("NFD").toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40).replace(/^-+|-+$/g, "") || "agente"
    const proposed = slug + "-" + event.session_id.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 6)
    const title = event.agent_id ? undefined : event.session_title || sessionTitle(event)
    const { name, notes } = await board({
      name: proposed, timeout: 1200, body: { ...report, title: title?.slice(0, 200), session: event.session_id, project: folder.slice(0, 160) || slug },
    })
    let context = noteLines(notes)
    if (event.hook_event_name === "SessionStart") {
      if (process.env.CLAUDE_ENV_FILE) appendFileSync(process.env.CLAUDE_ENV_FILE, "export ZT_AGENT=" + name + "\n")
      context = "Tablero local de agentes: eres " + name + " y tu estado se reporta solo. Si te bloqueas o necesitas a otro agente: node \""
        + process.argv[1] + "\" agents status blocked --task \"…\" | agents list | agents tell <agente> --body \"…\""
    }
    return context && JSON.stringify({ hookSpecificOutput: { hookEventName: event.hook_event_name, additionalContext: context } })
  } catch { return "" }
}

const stateNames = { working: "trabajando", waiting: "espera a la persona", blocked: "bloqueado", paused: "completada por ahora" }

// Board commands answer in plain text because agents pay for every token they read.
const boardCommands = {
  "agents list": {
    args: 0,
    run: async () => {
      const { agents } = await board({})
      return agents.filter(agent => agent.state !== "done")
        .map(agent => [agent.name, agent.title, agent.silent ? "sin señal" : stateNames[agent.state], agent.task ?? agent.prompt].filter(Boolean).join(" · "))
        .join("\n") || "Sin agentes activos"
    },
  },
  "agents status": {
    args: 1, options: ["task", "as"],
    run: async ([state], flags) => {
      if (!Object.hasOwn(stateNames, state)) throw new UsageError("Estado desconocido: " + state)
      const { notes } = await board({ name: agentName(flags), body: { state, task: flags.task } })
      return noteLines(notes) || "ok"
    },
  },
  "agents tell": {
    args: 1, options: ["body", "as"],
    run: async ([to], flags) => {
      const sent = await board({ name: agentName(flags), path: "/notes", body: { to, body: flags.body ?? await readBody() } })
      return "Enviada a " + sent.to.join(", ")
    },
  },
  "agents hook": { args: 0, run: hook },
}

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
  if (url.protocol !== "https:" && !(url.protocol === "http:" && loopback(url))) throw new UsageError("ZT_ORIGIN debe usar HTTPS fuera de local")
  return url.origin
}

async function main() {
  let parsed
  try {
    parsed = parseArgs({
      allowPositionals: true,
      options: {
        help: { type: "boolean", short: "h" },
        local: { type: "boolean" },
        ...Object.fromEntries([
          "name", "icon", "color", "github", "title", "pr", "mentioned", "closed", "unread", "pinned", "after", "before", "body", "reply-to", "key", "task", "as",
        ].map(name => [name, { type: "string" }])),
      },
    })
  } catch (error) { throw new UsageError(error.message) }
  const { help, local, ...flags } = parsed.values
  const [resource, action, ...args] = parsed.positionals
  if (help || !resource) return console.log(usage)

  const name = [resource, action].filter(Boolean).join(" ")
  const available = { ...commands, ...boardCommands }
  if (!Object.hasOwn(available, name)) throw new UsageError("Comando desconocido: " + name)
  const command = available[name]
  if (args.length !== command.args || args.some(value => !value)) throw new UsageError("Revisa los argumentos de " + name)
  const unknown = Object.keys(flags).find(flag => !command.options?.includes(flag) && !(local && flag === "as"))
  if (unknown) throw new UsageError(name + " no acepta --" + unknown)
  const missing = command.required?.find(flag => !flags[flag])
  if (missing) throw new UsageError("Falta --" + missing)

  if (Object.hasOwn(boardCommands, name)) {
    const text = await command.run(args, flags)
    if (text) console.log(text)
    return
  }

  const origin = local ? localOrigin() : apiOrigin()
  const token = local ? null : process.env.ZT_AGENT_TOKEN
  const identity = local ? agentHeader(flags.as ?? process.env.ZT_AGENT) : { Authorization: "Bearer " + token }
  if (!local && !token) throw new UsageError("Falta ZT_AGENT_TOKEN")
  async function send({ method = "GET", path, body, headers }) {
    const response = await fetch(origin + "/api/v1" + path, {
      method,
      redirect: "error",
      headers: { ...identity, ...(body && { "Content-Type": "application/json" }), ...headers },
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
