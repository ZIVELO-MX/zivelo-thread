import { after } from "next/server"
import { MongoServerError, ObjectId } from "mongodb"
import { z } from "zod"
import { agentInput, agentReport, general, id, idempotencyKey, messageInput, noteInput, passwordChangeInput, passwordLoginInput, people, photoInput, projectId, projectInput, projectPatch, taskInput, taskPatch, threadInput, threadPatch, threadReadCutoff, threadStatePatch, type Message, type Person } from "@/lib/model"
import { digest, hashPassword, human, newToken, sessionCookie, signingSecret, validPassword } from "@/lib/auth"
import { agentBoard, localAgentId, localMode, localOwner, loopbackHost, reportStatus, sendNote } from "@/lib/local"
import { mentionedPeople } from "@/lib/mentions"
import { notifyNewThread, pushConfig, pushInput } from "@/lib/push"
import { store, type StoredMessage } from "@/lib/store"

export const runtime = "nodejs"
type Context = { params: Promise<{ path: string[] }> }
class HttpError extends Error {
  constructor(public status: number, message: string) { super(message) }
}

const requireValue = <T,>(value: T | null | undefined, status: number, message: string): T => {
  if (value == null) throw new HttpError(status, message)
  return value
}
const json = (value: unknown, status = 200, headers?: HeadersInit) => {
  const response = Response.json(value, { status, headers })
  response.headers.set("Cache-Control", "no-store")
  return response
}

async function input<T>(request: Request, schema: z.ZodType<T>) {
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") throw new HttpError(415, "Usa application/json")
  const reader = request.body?.getReader()
  if (!reader) throw new HttpError(400, "Falta el cuerpo JSON")
  const decoder = new TextDecoder()
  let size = 0
  let body = ""
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > 200000) {
      await reader.cancel()
      throw new HttpError(413, "El cuerpo supera 200 KB")
    }
    body += decoder.decode(value, { stream: true })
  }
  let data: unknown
  try { data = JSON.parse(body + decoder.decode()) }
  catch { throw new HttpError(400, "JSON inválido") }
  return schema.parse(data)
}

function objectId(value: string) { return new ObjectId(id.parse(value)) }
function publicMessage(entry: StoredMessage): Message {
  const { _id, project: _project, thread: _thread, agentId: _agentId, requestKey: _requestKey, ...message } = entry
  return { ...message, mentions: message.mentions ?? [], _id: _id.toHexString() }
}

async function route(request: Request, context: Context) {
  const path = (await context.params).path
  const [resource, key, section, item] = path
  const method = request.method
  if (resource === "ready" && path.length === 1 && method === "GET") {
    if (!localMode()) signingSecret()
    await (await store()).ping()
    return json({ status: "ready" })
  }
  const local = localMode()
  const localHost = local ? loopbackHost(request) : null
  if (local && !localHost) throw new HttpError(403, "El modo local solo acepta conexiones de este equipo")
  const browser = local ? null : human(request)
  const authorization = request.headers.get("authorization")
  const credential = authorization?.match(/^Bearer (zt_[a-zA-Z0-9_-]{43})$/i)?.[1]
  if (authorization && !credential) throw new HttpError(401, "Token inválido")
  if (!authorization && method !== "GET") {
    const origin = request.headers.get("origin")
    const expected = localHost ? "http://" + localHost : process.env.APP_ORIGIN || new URL(request.url).origin
    if (origin && origin !== expected) throw new HttpError(403, "Origen inválido")
  }

  if (!local && !browser && !authorization && resource !== "session") throw new HttpError(401, "Inicia sesión o presenta un token")
  const db = await store()
  const account = browser ? await db.accounts.findOne(browser)
    : local && !authorization ? await db.accounts.findOne({ owner: localOwner() }).then(found => found && { ...found, needsPassword: false })
    : null

  if (resource === "session") {
    if (authorization) throw new HttpError(403, "La sesión humana no admite tokens de agente")
    if (key === "profiles" && path.length === 2 && method === "GET") {
      return json([])
    }
    if (path.length === 1) {
      if (method === "POST") {
        const login = await input(request, passwordLoginInput)
        const email = "username" in login ? login.username + "@zivelo.dev" : login.email
        const signedIn = await db.accounts.findOne({ email })
        if (!signedIn || !await validPassword(login.password, signedIn.passwordHash)) throw new HttpError(401, "Credenciales inválidas")
        return json({ owner: signedIn.owner, needsPassword: signedIn.needsPassword }, 200, { "Set-Cookie": sessionCookie(signedIn) })
      }
      if (method === "DELETE") return json({}, 200, { "Set-Cookie": sessionCookie(null) })
      if (method === "GET") return json({ owner: account?.owner ?? null, needsPassword: account?.needsPassword ?? false, ...(local && { local }) })
      if (method === "PATCH") {
        const signedIn = requireValue(account, 401, "Inicia sesión para actualizar tu contraseña")
        const { currentPassword, newPassword } = await input(request, passwordChangeInput)
        if (!signedIn.needsPassword && (!currentPassword || !await validPassword(currentPassword, signedIn.passwordHash))) {
          throw new HttpError(401, "La contraseña actual no coincide")
        }
        if (await validPassword(newPassword, signedIn.passwordHash)) throw new HttpError(400, "Elige una contraseña distinta")
        const updated = await db.accounts.findOneAndUpdate(
          { owner: signedIn.owner, sessionVersion: signedIn.sessionVersion },
          { $set: { passwordHash: await hashPassword(newPassword), needsPassword: false }, $inc: { sessionVersion: 1 } },
          { returnDocument: "after" },
        )
        const session = requireValue(updated, 409, "La contraseña cambió. Inicia sesión nuevamente")
        return json({ owner: session.owner, needsPassword: false }, 200, { "Set-Cookie": sessionCookie(session) })
      }
    }
    throw new HttpError(404, "Ruta no encontrada")
  }

  if (!credential) {
    if (!account) throw new HttpError(401, "Inicia sesión")
    if (account.needsPassword) throw new HttpError(403, "Actualiza la contraseña inicial para continuar")
  }
  // Local agents identify themselves by name instead of a token.
  const localHeader = local && !credential ? request.headers.get("x-zt-agent") : null
  const localName = localHeader === null ? null : projectId.parse(localHeader)
  const agent = credential
    ? requireValue(await db.agents.findOne({ digest: digest(credential), revokedAt: { $exists: false } }), 401, "Token inválido")
    : localName ? { _id: localAgentId(localName), name: localName, projects: await db.projects.distinct("id"), owner: localOwner() }
    : null
  const owner = agent ? null : account?.owner ?? null

  if (local && resource === "local" && path.length === 2) {
    if (key === "agents" && method === "GET") return json(await agentBoard(db))
    if (key === "agents" && method === "POST") {
      const name = requireValue(localName, 403, "Falta el nombre del agente")
      return json(await reportStatus(db, name, await input(request, agentReport)))
    }
    if (key === "notes" && method === "POST") {
      const from = requireValue(localName, 403, "Falta el nombre del agente")
      const { to, body } = await input(request, noteInput)
      const recipients = await sendNote(db, from, to, body)
      if (!recipients.length) throw new HttpError(404, "No hay agentes con ese nombre")
      return json({ to: recipients }, 201)
    }
  }

  if (resource === "push" && path.length === 1) {
    const profile = requireValue(owner, 403, "Solo perfiles humanos")
    if (method === "GET") return json({ publicKey: pushConfig()?.publicKey ?? null })
    if (method === "POST" || method === "PATCH" || method === "DELETE") {
      const subscription = await input(request, pushInput)
      const proof = {
        endpoint: subscription.endpoint,
        "keys.auth": subscription.keys.auth,
        "keys.p256dh": subscription.keys.p256dh,
      }
      if (method === "PATCH") {
        const match = await db.subscriptions.findOne({ ...proof, owner: profile }, { projection: { _id: 1 } })
        return json({ enabled: Boolean(match) })
      }
      if (method === "DELETE") {
        await db.subscriptions.deleteOne({ ...proof, owner: profile })
        return json({})
      }
      if (!pushConfig()) throw new HttpError(503, "Las notificaciones push todavía no están configuradas")
      await db.subscriptions.updateOne(
        proof, { $set: { ...subscription, owner: profile, updatedAt: new Date() } }, { upsert: true },
      )
      return json({})
    }
  }

  if (resource === "profiles" && path.length === 1) {
    requireValue(owner, 403, "Solo perfiles humanos")
    if (method === "GET") return json(await db.profiles.find({}, { projection: { _id: 0 } }).toArray())
    if (method === "PATCH" && owner) {
      const { photo } = await input(request, photoInput)
      await db.profiles.updateOne({ owner }, { $set: { photo } }, { upsert: true })
      return json({ owner, photo })
    }
  }

  if (resource === "agents" && path.length <= 2) {
    const profile = requireValue(owner, 403, "Solo perfiles humanos")
    if (!key && method === "GET") return json(await db.agents.find({ owner: profile, revokedAt: { $exists: false } }, { projection: { name: 1, projects: 1 } }).toArray())
    if (!key && method === "POST") {
      const { name, projects } = await input(request, agentInput)
      const uniqueProjects = [...new Set(projects)]
      if (await db.projects.countDocuments({ id: { $in: uniqueProjects }, deletedAt: { $exists: false } }) !== uniqueProjects.length) {
        throw new HttpError(400, "Algún proyecto no existe")
      }
      const token = newToken()
      const { insertedId } = await db.agents.insertOne({ _id: new ObjectId(), name, projects: uniqueProjects, owner: profile, digest: digest(token) })
      return json({ _id: insertedId, name, projects: uniqueProjects, token }, 201)
    }
    if (key && method === "DELETE") {
      const result = await db.agents.updateOne({ _id: objectId(key), owner: profile }, { $set: { revokedAt: new Date() } })
      if (!result.matchedCount) throw new HttpError(404, "Agente no encontrado")
      return json({})
    }
  }

  if (resource === "projects" && path.length <= 4) {
    if (!key && method === "GET") {
      return json(await db.projects.find({
        deletedAt: { $exists: false }, ...(agent && { id: { $in: agent.projects } }),
      }, { projection: { _id: 0 } }).sort({ name: 1 }).toArray())
    }
    if (!key && method === "POST") {
      const project = await input(request, projectInput)
      await db.projects.insertOne({ ...project })
      // The token that creates a project needs access to keep working in it.
      if (agent) await db.agents.updateOne({ _id: agent._id }, { $addToSet: { projects: project.id } })
      return json(project, 201)
    }
    if (key) {
      projectId.parse(key)
      if (agent && !agent.projects.includes(key)) throw new HttpError(403, "El token no tiene acceso al proyecto")
      const activeProject = { id: key, deletedAt: { $exists: false } }
      const project = requireValue(await db.projects.findOne(activeProject, { projection: { _id: 0 } }), 404, "Proyecto no encontrado")
      if (!section) {
        if (method === "GET") return json(project)
        if (method === "PATCH") {
          const { githubUrl, ...values } = await input(request, projectPatch)
          const updated = await db.projects.findOneAndUpdate(activeProject, {
            // Restating the id keeps $set valid when the patch only removes githubUrl.
            $set: { id: key, ...values, ...(githubUrl && { githubUrl }) },
            ...(githubUrl === null && { $unset: { githubUrl: "" as const } }),
          }, { projection: { _id: 0 }, returnDocument: "after" })
          return json(requireValue(updated, 404, "Proyecto no encontrado"))
        }
        if (method === "DELETE") {
          const result = await db.projects.updateOne(activeProject, { $set: { deletedAt: new Date() } })
          if (!result.matchedCount) throw new HttpError(404, "Proyecto no encontrado")
          return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } })
        }
        throw new HttpError(404, "Ruta no encontrada")
      }
      if ((section === "threads" && method === "GET") || (section === "thread-state" && method === "PATCH")) {
        const profile = requireValue(agent?.owner ?? owner, 403, "Perfil no disponible")
        const params = new URL(request.url).searchParams
        const flags = z.enum(["true", "false"]).optional()
        const unread = flags.parse(params.get("unread") ?? undefined)
        const pinned = flags.parse(params.get("pinned") ?? undefined)
        const closed = flags.parse(params.get("closed") ?? undefined)
        const mentioned = flags.parse(params.get("mentioned") ?? undefined)
        const threadId = item ? projectId.parse(item) : undefined
        const threadFilter = { project: key, deletedAt: { $exists: false }, ...(threadId && { id: threadId }) }
        const named = threadId === general.id ? [] : await db.threads.find(threadFilter, {
          projection: { project: 0 },
        }).sort({ title: 1 }).toArray()
        const threads = [
          ...(!threadId || threadId === general.id ? [{ ...general, _id: null, closedAt: undefined, closedBy: undefined }] : []),
          ...named,
        ]
        if (threadId && !threads.length) throw new HttpError(404, "Hilo no encontrado")
        const stateFilter = { owner: profile, project: key }
        if (section === "thread-state" && method === "PATCH") {
          if (threadId) {
            const { readThrough, pinnedMessageId } = await input(request, threadStatePatch)
            if (readThrough && new Date(readThrough) > new Date()) throw new HttpError(400, "La fecha de lectura no puede ser futura")
            const personalThread = { ...stateFilter, thread: threadId }
            if (pinnedMessageId) {
              const [newest, personal] = await Promise.all([
                db.messages.findOne({ project: key, thread: threadId }, { sort: { _id: -1 }, projection: { _id: 1 } }),
                db.threadStates.findOne(personalThread),
              ])
              if (!newest?._id.equals(pinnedMessageId) && !personal?.pinnedMessageId?.equals(pinnedMessageId)) {
                throw new HttpError(409, "Solo se puede fijar el último mensaje del hilo")
              }
            }
            await db.threadStates.updateOne(personalThread, {
              ...(readThrough && { $max: { readThrough: new Date(readThrough) } }),
              ...(pinnedMessageId !== undefined && { $set: { pinnedMessageId: pinnedMessageId ? objectId(pinnedMessageId) : null } }),
            }, { upsert: true })
          } else {
            const { before } = await input(request, threadReadCutoff)
            if (new Date(before) > new Date()) throw new HttpError(400, "El corte no puede ser futuro")
            await db.threadStates.updateOne({ ...stateFilter, thread: "" }, {
              $max: { readBefore: new Date(before) },
            }, { upsert: true })
          }
        }
        const ids = threads.map(thread => thread.id)
        const [states, latest, tagged] = await Promise.all([
          db.threadStates.find({ project: key, thread: { $in: ["", ...ids] } }).toArray(),
          db.messages.aggregate<{ _id: string; createdAt: Date; messageId: ObjectId }>([
            { $match: { project: key, thread: { $in: ids } } },
            { $group: { _id: "$thread", createdAt: { $max: { $toDate: "$createdAt" } }, messageId: { $max: "$_id" } } },
          ]).toArray(),
          db.messages.aggregate<{ _id: string; people: Person[] }>([
            { $match: { project: key, thread: { $in: ids }, mentions: { $in: Object.keys(people) } } },
            { $unwind: "$mentions" },
            { $group: { _id: "$thread", people: { $addToSet: "$mentions" } } },
          ]).toArray(),
        ])
        const stateByProfileAndThread = new Map(states.map(state => [state.owner + ":" + state.thread, state]))
        const messageByThread = new Map(latest.map(message => [message._id, message]))
        const taggedByThread = new Map(tagged.map(item => [item._id, item.people]))
        const readers = Object.keys(people) as Person[]
        const items = threads.map(({ _id, closedAt, closedBy, ...thread }) => {
          const latestMessage = messageByThread.get(thread.id)
          const activity = Math.max(_id?.getTimestamp().getTime() ?? -Infinity, latestMessage?.createdAt.getTime() ?? -Infinity)
          const hasActivity = Number.isFinite(activity)
          const readBy = hasActivity ? readers.filter(reader => {
            const readBefore = stateByProfileAndThread.get(reader + ":")?.readBefore?.getTime() ?? -Infinity
            const readThrough = stateByProfileAndThread.get(reader + ":" + thread.id)?.readThrough?.getTime() ?? -Infinity
            return activity < readBefore || activity <= readThrough
          }) : []
          const personal = stateByProfileAndThread.get(profile + ":" + thread.id)
          const readBefore = Math.max(
            stateByProfileAndThread.get(profile + ":")?.readBefore?.getTime() ?? -Infinity,
            (personal?.readThrough?.getTime() ?? -Infinity) + 1,
          )
          return {
            ...thread,
            readBy,
            readBefore: Number.isFinite(readBefore) ? new Date(readBefore).toISOString() : null,
            lastActivityAt: Number.isFinite(activity) ? new Date(activity).toISOString() : null,
            unread: hasActivity && !readBy.includes(profile),
            latestMessageId: latestMessage?.messageId.toHexString() ?? null,
            pinnedMessageId: personal?.pinnedMessageId?.toHexString() ?? null,
            mentions: readers.filter(reader => taggedByThread.get(thread.id)?.includes(reader)),
            closedAt: closedAt?.toISOString() ?? null,
            closedBy: closedBy ?? null,
          }
        })
        if (threadId) return json(items[0])
        return json(items.filter(thread =>
          (unread === undefined || thread.unread === (unread === "true")) &&
          (pinned === undefined || Boolean(thread.pinnedMessageId) === (pinned === "true")) &&
          (closed === undefined || Boolean(thread.closedAt) === (closed === "true")) &&
          (mentioned === undefined || thread.mentions.includes(profile) === (mentioned === "true")) &&
          (method !== "PATCH" || thread.unread),
        ))
      }
      if (section === "threads" && !item) {
        if (method === "POST") {
          const values = await input(request, threadInput)
          if (values.pr && !project.githubUrl) throw new HttpError(400, "El proyecto necesita una URL de GitHub para vincular un PR")
          const thread = { ...values, id: values.pr ? "pr-" + values.pr : "tema-" + new ObjectId().toHexString() }
          await db.threads.insertOne({ project: key, ...thread })
          const creator = agent?.owner ?? owner
          if (creator && pushConfig()) {
            after(() => notifyNewThread({
              owner: creator, agent: agent?.name, projectId: project.id, projectName: project.name,
              threadId: thread.id, title: thread.title,
            }).catch(() => console.error("No se pudo procesar la notificación de hilo")))
          }
          return json(thread, 201)
        }
      }
      if (section === "threads" && item) {
        const threadId = projectId.parse(item)
        if (threadId === general.id) throw new HttpError(403, "El hilo General no se puede modificar, cerrar ni eliminar")
        const activeThread = { project: key, id: threadId, deletedAt: { $exists: false } }
        const projection = { _id: 0, project: 0 }
        if (method === "PATCH") {
          const { title, closed } = await input(request, threadPatch)
          const closedBy = requireValue(agent?.owner ?? owner, 403, "Perfil no disponible")
          // Closing again keeps the original date and author.
          if (closed) await db.threads.updateOne({ ...activeThread, closedAt: { $exists: false } }, { $set: { closedAt: new Date(), closedBy } })
          const updated = requireValue(await db.threads.findOneAndUpdate(activeThread, {
            // Restating the id keeps $set valid when the patch only changes the closed state.
            $set: { id: threadId, ...(title && { title }) },
            ...(closed === false && { $unset: { closedAt: "" as const, closedBy: "" as const } }),
          }, { projection, returnDocument: "after" }), 404, "Hilo no encontrado")
          return json({ ...updated, closedAt: updated.closedAt ?? null, closedBy: updated.closedBy ?? null })
        }
        if (method === "DELETE") {
          const result = await db.threads.updateOne(activeThread, { $set: { deletedAt: new Date() } })
          if (!result.matchedCount) throw new HttpError(404, "Hilo no encontrado")
          return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } })
        }
      }
      if (section === "activity" && !item && method === "GET") {
        const threads = await db.threads.find({ project: key, deletedAt: { $exists: false } }).project<{ id: string }>({ id: 1 }).toArray()
        const recent = await db.messages.find({ project: key, thread: { $in: [general.id, ...threads.map(thread => thread.id)] } })
          .sort({ _id: -1 }).limit(8).toArray()
        return json(recent.map(message => ({ ...publicMessage(message), thread: message.thread })))
      }
      const params = new URL(request.url).searchParams
      const thread = projectId.parse(params.get("thread") ?? general.id)
      if (thread !== general.id) {
        requireValue(await db.threads.findOne({ project: key, id: thread, deletedAt: { $exists: false } }), 404, "Hilo no encontrado")
      }
      const filter = { project: key, thread }
      if (section === "messages" && !item) {
        if (method === "GET") {
          const after = params.get("after")
          const before = params.get("before")
          if (after && before) throw new HttpError(400, "Usa un solo cursor")
          const range = after ? { _id: { $gt: objectId(after) } } : before ? { _id: { $lt: objectId(before) } } : {}
          const rows = await db.messages.find({ ...filter, ...range }).sort({ _id: after ? 1 : -1 }).limit(101).toArray()
          const hasMore = rows.length > 100
          const page = rows.slice(0, 100)
          const messages = (after ? page : page.reverse()).map(publicMessage)
          return json({ messages, hasMore, nextCursor: messages.at(-1)?._id ?? after, previousCursor: messages[0]?._id })
        }
        if (method === "POST") {
          const author = requireValue(agent, 403, "Solo los agentes pueden publicar mensajes")
          const requestKey = idempotencyKey.optional().parse(request.headers.get("idempotency-key") ?? undefined)
          const message = await input(request, messageInput)
          if (message.replyTo) requireValue(await db.messages.findOne({ ...filter, _id: objectId(message.replyTo) }), 404, "Mensaje de origen no encontrado")
          const entry = { ...filter, ...message, mentions: mentionedPeople(message.body), _id: new ObjectId(), agentId: author._id, agent: author.name, owner: author.owner, createdAt: new Date().toISOString() }
          try {
            await db.messages.insertOne(requestKey ? { ...entry, requestKey } : entry)
          } catch (error) {
            if (!requestKey || !(error instanceof MongoServerError && error.code === 11000)) throw error
            const match = { ...filter, agentId: author._id, requestKey }
            const saved = requireValue(await db.messages.findOne(match), 409, "Conflicto de idempotencia")
            const previous = messageInput.parse(saved)
            if (JSON.stringify(previous) !== JSON.stringify(message)) {
              throw new HttpError(409, "La clave de idempotencia ya se usó con un mensaje diferente")
            }
            return json(publicMessage(saved))
          }
          // A new message reopens the thread so the reply is not hidden among the closed ones.
          if (thread !== general.id) {
            await db.threads.updateOne({ project: key, id: thread }, { $unset: { closedAt: "", closedBy: "" } })
          }
          return json(publicMessage(entry), 201)
        }
      }
      if (section === "tasks") {
        if (!item && method === "GET") return json(await db.tasks.find(filter, { projection: { project: 0, thread: 0 } }).sort({ _id: 1 }).toArray())
        if (!item && method === "POST") {
          const task = await input(request, taskInput)
          if (task.messageId) requireValue(await db.messages.findOne({ ...filter, _id: objectId(task.messageId) }), 404, "Mensaje no encontrado")
          const entry = { ...task, _id: new ObjectId(), done: false }
          await db.tasks.insertOne({ ...filter, ...entry })
          return json(entry, 201)
        }
        if (item && method === "PATCH") {
          const patch = await input(request, taskPatch)
          const updated = await db.tasks.findOneAndUpdate({ ...filter, _id: objectId(item) }, { $set: patch }, { returnDocument: "after", projection: { project: 0, thread: 0 } })
          return json(requireValue(updated, 404, "Pendiente no encontrado"))
        }
      }
    }
  }
  throw new HttpError(404, "Ruta no encontrada")
}

async function handle(request: Request, context: Context) {
  try { return await route(request, context) }
  catch (error) {
    if (error instanceof HttpError) {
      const bearerChallenge = error.status === 401 && !/^\/api\/(?:v1\/)?session(?:\/|$)/.test(new URL(request.url).pathname)
        ? { "WWW-Authenticate": 'Bearer realm="Zivelo Thread"' }
        : undefined
      return json({ error: error.message }, error.status, bearerChallenge)
    }
    if (error instanceof z.ZodError) return json({ error: "Datos inválidos", fields: error.issues.map(issue => issue.path.join(".")) }, 400)
    if (error instanceof MongoServerError && error.code === 11000) return json({ error: "El registro ya existe" }, 409)
    console.error("Zivelo Thread:", error instanceof Error ? error.name : "Request error")
    return json({ error: "Servicio temporalmente no disponible" }, 503)
  }
}
export { handle as GET, handle as POST, handle as PATCH, handle as DELETE }
