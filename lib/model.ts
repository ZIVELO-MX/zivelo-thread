import { z } from "zod"

export const people = { benji: "Benji", raul: "Raúl" } as const
export const emails = { benji: "benjamin.rodriguez@zivelo.dev", raul: "raul.mendez@zivelo.dev" } as const
export type Person = keyof typeof people
export const person = z.enum(["benji", "raul"])
export const projectId = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(64)
export const id = z.string().regex(/^[a-f\d]{24}$/)
const short = z.string().trim().min(1).max(160)
const https = z.url({ protocol: /^https$/ }).max(2048)

export const fidelityRepo = "https://github.com/ZIVELO-MX/koda-fidelity-module"
export const defaultColor = "#b8202b"
export const kodaOrange = "#ff6b35"
export const githubRepo = https.regex(/^https:\/\/github\.com\/[a-z0-9-]+\/[a-z0-9_.-]+\/?$/i,
  "Usa una URL de repositorio de github.com").transform(url => url.replace(/\/$|\.git\/?$/i, ""))

const loginPassword = z.string().min(1).max(512)
export const passwordLoginInput = z.union([
  z.object({
    username: z.string().trim().toLowerCase().regex(/^[a-z0-9]+(?:\.[a-z0-9]+)+$/).max(100),
    password: loginPassword,
  }),
  z.object({
    email: z.email().max(254).toLowerCase(),
    password: loginPassword,
  }),
])
export const passwordChangeInput = z.object({
  currentPassword: z.string().max(512).optional(),
  newPassword: z.string().min(12).max(512),
})
export const idempotencyKey = z.string().regex(/^[\w.-]{1,120}$/)
const color = z.string().regex(/^#[a-f0-9]{6}$/i)
export const projectInput = z.object({
  id: projectId, name: short,
  icon: projectId.default("thread"),
  color: color.default(defaultColor),
  githubUrl: githubRepo.optional(),
})
// Declared apart from projectInput so its defaults never overwrite fields missing from a patch.
export const projectPatch = z.strictObject({
  name: short.optional(),
  icon: projectId.optional(),
  color: color.optional(),
  githubUrl: githubRepo.nullable().optional(),
}).refine(patch => Object.keys(patch).length > 0, "Faltan cambios")
export const threadInput = z.object({
  title: short,
  pr: z.number().int().positive().max(2147483647).optional(),
})
export const threadPatch = z.strictObject({
  title: short.optional(),
  closed: z.boolean().optional(),
}).refine(patch => Object.keys(patch).length > 0, "Faltan cambios")
export const threadTimestamp = z.iso.datetime({ offset: true })
const threadClosure = { closedAt: threadTimestamp.nullable(), closedBy: person.nullable() }
export const threadOutput = threadInput.extend({ id: projectId, ...threadClosure })
export const threadStatePatch = z.strictObject({
  readThrough: threadTimestamp.optional(),
  pinnedMessageId: id.nullable().optional(),
}).refine(patch => Object.keys(patch).length > 0, "Faltan cambios")
export const threadReadCutoff = z.strictObject({ before: threadTimestamp })
export const threadStateOutput = threadInput.extend({
  id: projectId, lastActivityAt: threadTimestamp.nullable(), unread: z.boolean(),
  latestMessageId: id.nullable(), pinnedMessageId: id.nullable(),
  readBy: z.array(person),
  readBefore: threadTimestamp.nullable(),
  mentions: z.array(person),
  ...threadClosure,
})
export type ThreadWithState = z.infer<typeof threadStateOutput>

export const general: ProjectThread = { id: "general", title: "General" }

export const sampleProjects: Project[] = [
  { id: "zivelo-thread", name: "Zivelo Thread", icon: "thread", color: defaultColor },
  { id: "fidelity", name: "Fidelity", icon: "star", color: kodaOrange, githubUrl: fidelityRepo },
  { id: "menu", name: "Menu", icon: "utensils", color: defaultColor },
]

export const messageInput = z.object({
  body: z.string().trim().min(1).max(16000),
  replyTo: id.optional(),
  marker: z.enum(["decision", "blocker"]).optional(),
  attachments: z.array(z.object({ name: short, language: short, content: z.string().max(24000) })).max(5).default([]),
  pullRequest: z.object({ title: short, repository: short, number: z.number().int().positive(), url: https }).optional(),
  questionnaire: z.array(z.object({ question: short, options: z.array(short).min(2).max(8).optional() })).max(8).optional(),
  trace: z.array(z.object({ title: short, detail: z.string().max(2000).optional() })).max(16).optional(),
})
export const taskInput = z.object({
  title: short,
  assignee: person.nullable().default(null),
  due: z.iso.date().nullable().default(null),
  messageId: id.optional(),
})
export const taskPatch = z.object({
  title: short.optional(),
  assignee: person.nullable().optional(),
  due: z.iso.date().nullable().optional(),
  done: z.boolean().optional(),
}).refine(patch => Object.keys(patch).length > 0, "Faltan cambios")
export const agentInput = z.object({ name: short, projects: z.array(projectId).min(1).max(50) })
// Status board of the local mode.
export const agentStates = {
  waiting: "En espera de tu respuesta", blocked: "Bloqueada", working: "Trabajando", paused: "Completada por ahora", done: "Cerrada",
} as const
export type AgentState = keyof typeof agentStates
const line = z.string().trim().max(200)
export const agentReport = z.strictObject({
  state: z.enum(["waiting", "blocked", "working", "paused", "done"]).optional(),
  title: line.optional(),
  task: line.optional(),
  prompt: line.optional(),
  project: short.optional(),
  session: z.string().regex(/^[\w-]{1,80}$/).optional(),
  soft: z.boolean().default(false),
  collect: z.boolean().default(true),
})
export type AgentReport = z.infer<typeof agentReport>
export const noteInput = z.strictObject({ to: projectId, body: z.string().trim().min(1).max(1500) })
export type AgentStatus = { name: string; state: AgentState; title?: string; project?: string; task?: string; prompt?: string; seenAt: string; silent: boolean }
export type AgentNote = { _id: string; from: string; to: string; body: string; createdAt: string; read: boolean }
export const photoInput = z.object({ photo: https.nullable() })

export type Project = z.infer<typeof projectInput>
export type ProjectThread = z.infer<typeof threadInput> & { id: string }
export type Message = z.infer<typeof messageInput> & { _id: string; agent: string; owner: Person; createdAt: string; mentions: Person[] }
export type Task = z.infer<typeof taskInput> & { _id: string; done: boolean }
export type Profile = { owner: Person; photo: string | null }
export type Agent = { _id: string; name: string; projects: string[] }

export type LoginProfile = { owner: Person; name: string; email: string }
export type Session = { owner: Person | null; needsPassword?: boolean; local?: boolean }
