import { randomUUID } from "node:crypto"
import { MongoClient, MongoServerError, ObjectId } from "mongodb"
import { defaultColor, emails, people, sampleProjects, type Agent, type AgentState, type LoginProfile, type Message, type Person, type Profile, type Project, type ProjectThread, type Task } from "./model"
import { fidelityDiscussion, fidelityThreads } from "./fidelity-example"
import { demoMessages, demoTasks } from "./demo-records"
import { hashPassword } from "./auth"
import { mentionedPeople } from "./mentions"
import { localMode } from "./local"

type StoredAgent = Omit<Agent, "_id"> & { _id: ObjectId; owner: Person; digest: string; revokedAt?: Date }
export type StoredMessage = Omit<Message, "_id" | "mentions"> & { _id: ObjectId; project: string; thread?: string; agentId: ObjectId; requestKey?: string; mentions?: Person[] }
export type StoredTask = Omit<Task, "_id"> & { _id: ObjectId; project: string; thread?: string }

type StoredThreadState = {
  owner: Person
  project: string
  thread: string
  readThrough?: Date
  readBefore?: Date
  pinnedMessageId?: ObjectId | null
}

type StoredSubscription = { endpoint: string; keys: { p256dh: string; auth: string }; owner: Person; updatedAt: Date }

type StoredStatus = { name: string; state: AgentState; held?: boolean; title?: string; project?: string; task?: string; prompt?: string; session?: string; seenAt: Date }
type StoredNote = { _id: ObjectId; from: string; to: string; body: string; createdAt: Date; readAt?: Date }

export type Account = LoginProfile & { passwordHash: string; needsPassword: boolean; sessionVersion: number }

async function connect() {
  const uri = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017"
  const client = await new MongoClient(uri, { serverSelectionTimeoutMS: 4000 }).connect()
  try {
    const db = client.db(process.env.MONGODB_DB || "zivelo_thread")
    const seedExamples = process.env.SEED_EXAMPLES === "1"
    const projects = db.collection<Project & { deletedAt?: Date }>("projects")
    const threads = db.collection<ProjectThread & { project: string; deletedAt?: Date; closedAt?: Date; closedBy?: Person }>("threads")
    const threadStates = db.collection<StoredThreadState>("thread_states")
    const messages = db.collection<StoredMessage>("messages")
    const tasks = db.collection<StoredTask>("tasks")
    const agents = db.collection<StoredAgent>("agents")
    const accounts = db.collection<Account>("accounts")
    const profiles = db.collection<Profile>("profiles")
    const subscriptions = db.collection<StoredSubscription>("push_subscriptions")
    const statuses = db.collection<StoredStatus>("agent_statuses")
    const notes = db.collection<StoredNote>("agent_notes")
    await Promise.all([
      subscriptions.createIndex({ endpoint: 1 }, { unique: true }),
      projects.createIndex({ id: 1 }, { unique: true }),
      threads.createIndex({ project: 1, id: 1 }, { unique: true }),
      threadStates.createIndex({ project: 1, thread: 1, owner: 1 }, { unique: true }),
      messages.createIndex({ project: 1, thread: 1, _id: 1 }),
      messages.createIndex({ project: 1, thread: 1, createdAt: -1 }),
      messages.createIndex({ project: 1, mentions: 1, thread: 1 }),
      messages.createIndex({ project: 1, thread: 1, agentId: 1, requestKey: 1 }, {
        unique: true, partialFilterExpression: { requestKey: { $exists: true } },
      }),
      tasks.createIndex({ project: 1, thread: 1, _id: 1 }),
      agents.createIndex({ digest: 1 }, { unique: true }),
      profiles.createIndex({ owner: 1 }, { unique: true }),
      accounts.createIndex({ owner: 1 }, { unique: true }),
      accounts.createIndex({ email: 1 }, { unique: true }),
    ])
    if (localMode()) {
      const twoWeeks = 14 * 24 * 60 * 60
      await Promise.all([
        statuses.createIndex({ name: 1 }, { unique: true }),
        statuses.createIndex({ session: 1 }),
        statuses.createIndex({ seenAt: 1 }, { expireAfterSeconds: twoWeeks }),
        notes.createIndex({ to: 1, _id: 1 }),
        notes.createIndex({ createdAt: 1 }, { expireAfterSeconds: twoWeeks }),
      ])
    }
    const owners = Object.keys(people) as Person[]
    const existing = new Set(await accounts.distinct("owner"))
    const missing = owners.filter(owner => !existing.has(owner))
    if (missing.length) {
      const benji = process.env.BENJI_INITIAL_PASSWORD
      const raul = process.env.RAUL_INITIAL_PASSWORD
      // Nobody signs in with a password in local mode.
      const shared = localMode() ? randomUUID() : process.env.INITIAL_PASSWORD
      const individual = benji !== undefined || raul !== undefined
      if (individual && (!benji || !raul || benji === raul)) {
        throw new Error("Configura una contraseña inicial distinta para cada cuenta")
      }
      const secrets = { benji: individual ? benji : shared, raul: individual ? raul : shared }
      const accountsToSeed = await Promise.all(missing.map(async owner => {
        const password = secrets[owner]
        if (!password || password.length < 16) throw new Error("Configura contraseñas iniciales de al menos 16 caracteres")
        return {
          owner, name: people[owner], email: emails[owner], passwordHash: await hashPassword(password),
          needsPassword: true, sessionVersion: 1,
        }
      }))
      await accounts.bulkWrite(accountsToSeed.map(account => ({
        updateOne: { filter: { owner: account.owner }, update: { $setOnInsert: account }, upsert: true },
      })))
    }
    await accounts.updateOne(
      { owner: "benji", email: "benjamin.rodrigue@zivelo.dev" },
      { $set: { email: emails.benji } },
    )
    await profiles.bulkWrite(owners.map(owner => ({
      updateOne: { filter: { owner }, update: { $setOnInsert: { owner, photo: null } }, upsert: true },
    })))
    await projects.bulkWrite(sampleProjects.map(project => ({
      updateOne: { filter: { id: project.id }, update: { $setOnInsert: project }, upsert: true },
    })))
    await messages.dropIndex("project_1_agentId_1_requestKey_1").catch(error => {
      if (!(error instanceof MongoServerError && error.code === 27)) throw error
    })
    const fidelity = sampleProjects[1]
    await projects.updateOne({ id: fidelity.id, name: fidelity.name, $or: [{ color: defaultColor }, { color: { $exists: false } }] },
      { $set: { color: fidelity.color } })
    await Promise.all([
      messages.updateMany({ thread: { $exists: false } }, { $set: { thread: "general" } }),
      tasks.updateMany({ thread: { $exists: false } }, { $set: { thread: "general" } }),
      projects.updateMany({ color: { $exists: false } }, { $set: { color: defaultColor } }),
      projects.updateOne({ id: "fidelity", icon: "fidelity" }, { $set: { icon: "star" } }),
      projects.updateOne({ id: "menu", icon: "menu" }, { $set: { icon: "utensils" } }),
      projects.updateOne({ id: "fidelity", githubUrl: { $exists: false } }, { $set: { githubUrl: fidelity.githubUrl } }),
      threads.bulkWrite(fidelityThreads.map(thread => ({
        updateOne: { filter: { project: "fidelity", id: thread.id }, update: { $setOnInsert: { project: "fidelity", ...thread } }, upsert: true },
      }))),
    ])
    if (seedExamples) {
      await Promise.all([
        messages.bulkWrite([...fidelityDiscussion, ...demoMessages].map(message => ({
          updateOne: { filter: { _id: message._id }, update: { $setOnInsert: message }, upsert: true },
        }))),
        tasks.bulkWrite(demoTasks.map(task => ({
          updateOne: { filter: { _id: task._id }, update: { $setOnInsert: task }, upsert: true },
        }))),
      ])
    }
    // Messages saved before mentions existed. Storing an empty list keeps them out of the next start.
    const untagged = await messages.find({ mentions: { $exists: false }, body: { $regex: "@(benj|rau?|ra\u00fa)", $options: "i" } },
      { projection: { body: 1 } }).toArray()
    if (untagged.length) {
      await messages.bulkWrite(untagged.map(message => ({
        updateOne: { filter: { _id: message._id }, update: { $set: { mentions: mentionedPeople(message.body) } } },
      })))
    }
    return { projects, threads, threadStates, messages, tasks, agents, profiles, accounts, subscriptions, statuses, notes, ping: () => db.command({ ping: 1 }) }
  } catch (error) {
    await client.close()
    throw error
  }
}

const state = globalThis as typeof globalThis & { threadStore?: ReturnType<typeof connect> }
export function store() {
  return state.threadStore ??= connect().catch(error => {
    delete state.threadStore
    throw error
  })
}
