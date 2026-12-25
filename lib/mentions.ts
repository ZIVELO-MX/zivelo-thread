import type { Root, Text } from "mdast"
import { fromMarkdown } from "mdast-util-from-markdown"
import { SKIP, visit } from "unist-util-visit"
import { people, type Person } from "./model"

// Accepts the short handle and the login user. Emails, URLs and package names are not mentions.
const pattern = /(?<![\p{L}\p{N}_.@/-])@(benjamin\.rodriguez|benji|raul\.mendez|ra(?:ú|u\u0301?)l)(?![\p{L}\p{N}_@/-]|\.[\p{L}\p{N}])/giu
const personFor = (handle: string): Person => handle.toLowerCase().startsWith("benj") ? "benji" : "raul"

/** Profiles tagged in a Markdown body, ignoring code. */
export function mentionedPeople(body: string): Person[] {
  const found = new Set<Person>()
  visit(fromMarkdown(body), "text", node => {
    for (const match of node.value.matchAll(pattern)) found.add(personFor(match[1]))
  })
  return (Object.keys(people) as Person[]).filter(person => found.has(person))
}

/** Remark plugin that renders each mention as <mark data-mention="…">. */
export function remarkMentions() {
  return (tree: Root) => visit(tree, "text", (node, index, parent) => {
    if (!parent || index === undefined) return
    const parts: Text[] = []
    let end = 0
    for (const match of node.value.matchAll(pattern)) {
      if (match.index > end) parts.push({ type: "text", value: node.value.slice(end, match.index) })
      parts.push({
        type: "text", value: match[0],
        data: { hName: "mark", hProperties: { dataMention: personFor(match[1]) } },
      })
      end = match.index + match[0].length
    }
    if (!end) return
    if (end < node.value.length) parts.push({ type: "text", value: node.value.slice(end) })
    parent.children.splice(index, 1, ...parts)
    return [SKIP, index + parts.length]
  })
}
