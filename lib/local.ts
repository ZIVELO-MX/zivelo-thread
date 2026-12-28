import { createHash } from "node:crypto"
import { ObjectId } from "mongodb"
import { person, type AgentNote, type AgentReport, type AgentStatus } from "./model"
import type { store } from "./store"

type Store = Awaited<ReturnType<typeof store>>

// Local mode replaces the login, so it needs an explicit opt-in and never runs on the hosted instance.
export const localMode = () => process.env.ZT_LOCAL === "1" && !process.env.VERCEL
export const localOwner = () => person.parse(process.env.ZT_LOCAL_OWNER || "benji")
// Rejecting other hosts keeps a website from reaching the app by pointing its domain at this computer.
export const loopbackHost = (request: Request) => {
  const host = request.headers.get("host") ?? ""
  return /^(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/.test(host) ? host : null
}
export const localAgentId = (name: string) => new ObjectId(createHash("sha256").update(name).digest("hex").slice(0, 24))

const silentAfter = 15 * 60_000
// A question nobody answered in a day no longer asks for attention.
const waitingExpires = 24 * 60 * 60_000
const notesPerRead = 5

export async function reportStatus(db: Store, proposed: string, report: AgentReport) {
  const { state, soft, collect, ...details } = report
  // A session keeps its first name even if it moves to another folder.
  const known = report.session ? await db.statuses.findOne({ session: report.session }) : null
  const name = known?.name ?? proposed
  await db.statuses.updateOne({ name }, {
    $set: { ...details, seenAt: new Date() },
    $setOnInsert: { state: "paused" },
    // The next message from the person resolves what the agent had declared.
    ...(known?.held && !soft && state === "working" && details.task === undefined && { $unset: { task: "" as const } }),
  }, { upsert: true })
  // Automatic reports are soft: they never replace a state the agent declared itself.
  if (state) {
    await db.statuses.updateOne({ name, ...(soft && { held: { $ne: true } }) }, {
      $set: { state, held: !soft && (state === "waiting" || state === "blocked") },
    })
  }
  const notes = collect ? await db.notes.find({ to: name, readAt: { $exists: false } }).sort({ _id: 1 }).limit(notesPerRead).toArray() : []
  if (notes.length) await db.notes.updateMany({ _id: { $in: notes.map(note => note._id) } }, { $set: { readAt: new Date() } })
  return { name, notes: notes.map(({ from, body }) => ({ from, body })) }
}

// Returns the recipients, empty when nobody matches.
export async function sendNote(db: Store, from: string, to: string, body: string) {
  const recipients = await db.statuses.distinct("name", to === "all"
    ? { name: { $ne: from }, state: { $ne: "done" }, seenAt: { $gt: new Date(Date.now() - 24 * 60 * 60_000) } }
    : { name: to })
  if (recipients.length) {
    await db.notes.insertMany(recipients.map(name => ({ _id: new ObjectId(), from, to: name, body, createdAt: new Date() })))
  }
  return recipients
}

export async function agentBoard(db: Store): Promise<{ agents: AgentStatus[]; notes: AgentNote[] }> {
  const [agents, notes] = await Promise.all([
    db.statuses.find().sort({ seenAt: -1 }).limit(100).toArray(),
    db.notes.find().sort({ _id: -1 }).limit(30).toArray(),
  ])
  return {
    agents: agents.map(({ name, state, title, project, task, prompt, seenAt }) => ({
      name, state: state === "waiting" && Date.now() - seenAt.getTime() > waitingExpires ? "paused" : state, title, project, task, prompt, seenAt: seenAt.toISOString(),
      silent: state === "working" && Date.now() - seenAt.getTime() > silentAfter,
    })),
    notes: notes.map(({ _id, from, to, body, createdAt, readAt }) => ({
      _id: _id.toHexString(), from, to, body, createdAt: createdAt.toISOString(), read: Boolean(readAt),
    })),
  }
}
