import { createHash, createHmac, randomBytes, scrypt, timingSafeEqual } from "node:crypto"
import { person, type Person } from "./model"

export const digest = (value: string) => createHash("sha256").update(value).digest("hex")
export const newToken = () => "zt_" + randomBytes(32).toString("base64url")
const equal = (left: string, right: string) => timingSafeEqual(Buffer.from(digest(left)), Buffer.from(digest(right)))
function derive(password: string, salt: string) {
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(password, salt, 64, (error, key) => {
      if (error) reject(error)
      else resolve(key)
    })
  })
}

export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex")
  const hash = (await derive(password, salt)).toString("hex")
  return salt + ":" + hash
}

export async function validPassword(password: string, encoded: string) {
  const [salt, expected] = encoded.split(":")
  const hash = (await derive(password, salt)).toString("hex")
  return equal(hash, expected)
}

export function signingSecret() {
  const secret = process.env.SESSION_SECRET
  if (!secret || secret.length < 32) throw new Error("Configura SESSION_SECRET con al menos 32 caracteres")
  return secret
}

function signature(value: string) {
  return createHmac("sha256", signingSecret()).update(value).digest("base64url")
}

const duration = 60 * 60 * 12
export function sessionCookie(account: { owner: Person; sessionVersion: number } | null) {
  const age = account ? duration : 0
  const expires = Math.floor(Date.now() / 1000) + age
  const value = account ? [account.owner, expires, account.sessionVersion].join(".") : ""
  const cookie = account ? value + "." + signature(value) : ""
  return `zt_session=${cookie}; Path=/; Max-Age=${age}; HttpOnly; SameSite=Strict${process.env.SECURE_COOKIE === "1" ? "; Secure" : ""}`
}

export function human(request: Request) {
  const cookie = request.headers.get("cookie")?.match(/(?:^|;\s*)zt_session=([^;]+)/)?.[1]
  if (!cookie) return null
  const [owner, expires, version, signed, ...rest] = cookie.split(".")
  const profile = person.safeParse(owner)
  if (!profile.success || !signed || rest.length || !/^\d+$/.test(expires) || !/^\d+$/.test(version) || Number(expires) <= Date.now() / 1000) return null
  return equal(signed, signature([owner, expires, version].join("."))) ? { owner: profile.data, sessionVersion: Number(version) } : null
}
