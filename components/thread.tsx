"use client"

import { Children, Fragment, isValidElement, type ReactNode } from "react"
import Markdown, { type Components } from "react-markdown"
import gfm from "remark-gfm"
import { Bot, FileCode2, GitPullRequest, CornerDownRight, Flag, ChevronDown, Pin } from "lucide-react"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Attachment, AttachmentContent, AttachmentMedia, AttachmentTitle, AttachmentTrigger } from "@/components/ui/attachment"
import { Bubble, BubbleContent } from "@/components/ui/bubble"
import { CodeBlock, CodeBlockActions, CodeBlockContent, CodeBlockCopyButton, CodeBlockHeader, CodeBlockTitle } from "@/components/ui/code-block"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/ui/hover-card"
import { Message, MessageAvatar, MessageContent, MessageHeader } from "@/components/ui/message"
import { Marker, MarkerContent, MarkerIcon } from "@/components/ui/marker"
import { Questionnaire, QuestionnaireItem, QuestionnaireTitle } from "@/components/ui/questionnaire"
import { Separator } from "@/components/ui/separator"
import { Trace, TraceCollapsible, TraceCollapsibleContent, TraceCollapsibleTrigger, TraceDescription, TraceLine, TraceTitle } from "@/components/ui/trace"
import { remarkMentions } from "@/lib/mentions"
import { people, type Message as Entry, type Person, type Profile } from "@/lib/model"
import { cn } from "@/lib/utils"

const zone = "America/Mexico_City"
const dayKey = new Intl.DateTimeFormat("en-CA", { timeZone: zone, dateStyle: "short" })
const dayLabel = new Intl.DateTimeFormat("es-MX", { timeZone: zone, dateStyle: "full" })
const clock = new Intl.DateTimeFormat("es-MX", { timeZone: zone, hour: "2-digit", minute: "2-digit" })

function Code({ value, label }: { value: string; label: string }) {
  return <CodeBlock className="max-w-full overflow-hidden">
    <CodeBlockHeader>
      <CodeBlockTitle>{label}</CodeBlockTitle>
      <CodeBlockActions><CodeBlockCopyButton value={value} title="Copiar código" /></CodeBlockActions>
    </CodeBlockHeader>
    <CodeBlockContent lineNumbers className="max-h-96">{value}</CodeBlockContent>
  </CodeBlock>
}

function MarkdownBlock({ children }: { children?: ReactNode }) {
  const [code] = Children.toArray(children)
  if (!isValidElement<{ children: string; className?: string }>(code)) return <pre>{children}</pre>
  return <Code value={String(code.props.children).replace(/\n$/, "")} label={code.props.className?.replace("language-", "") || "Código"} />
}

const markdownComponents = (viewer: Person): Components => ({
  pre: MarkdownBlock,
  mark: ({ children, node }) => {
    const person = node?.properties.dataMention as Person
    return <mark title={person === viewer ? "Te etiquetaron" : people[person]}
      className={cn("rounded px-1 py-0.5 font-semibold", person === viewer ? "bg-primary text-primary-foreground" : "bg-primary/10 text-accent-foreground")}>{children}</mark>
  },
})
// Stable references: react-markdown remounts elements when their component changes.
const componentsByViewer = { benji: markdownComponents("benji"), raul: markdownComponents("raul") }

function EntryView({ entry, viewer, parent, photo, pinned, receipt }: { entry: Entry; viewer: Person; parent?: Entry; photo?: string | null; pinned: boolean; receipt?: ReactNode }) {
  const pr = entry.pullRequest
  return <Message className="scroll-mt-20 gap-3 rounded-xl px-3 py-3.5 text-[15px] target:bg-accent sm:px-4 sm:py-4" id={entry._id}>
    <MessageAvatar className="self-start">
      <Avatar className="size-10">
        {photo && <AvatarImage src={photo} alt="" referrerPolicy="no-referrer" />}
        <AvatarFallback className="bg-accent text-sm font-semibold text-accent-foreground">{entry.owner === "benji" ? "B" : "R"}</AvatarFallback>
      </Avatar>
    </MessageAvatar>
    <MessageContent>
      <MessageHeader className="flex-wrap items-baseline gap-x-2 gap-y-0">
        <span className="font-semibold">{entry.agent}</span>
        <span className="text-xs text-muted-foreground">· {people[entry.owner]}</span>
        <time dateTime={entry.createdAt} className="ml-auto text-xs text-muted-foreground">{clock.format(new Date(entry.createdAt))}</time>
        {pinned && <span className="inline-flex items-center gap-1 text-xs font-medium text-primary"><Pin className="size-3 fill-current" aria-hidden="true" />Mensaje fijado</span>}
      </MessageHeader>
      {entry.replyTo && <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <CornerDownRight className="size-3.5" />
        {parent ? <a className="underline underline-offset-2" href={"#" + parent._id}>En respuesta a {parent.agent}</a> : "Respuesta a un mensaje anterior"}
      </div>}
      {entry.marker && <Marker className="text-primary">
        <MarkerIcon><Flag /></MarkerIcon><MarkerContent>{entry.marker === "decision" ? "Decisión" : "Bloqueo"}</MarkerContent>
      </Marker>}
      <Bubble variant="muted" className="max-w-full">
        <BubbleContent className="max-w-full overflow-hidden px-4 py-3 text-[15px] sm:px-5 sm:py-3.5">
          <div className="thread-markdown">
            <Markdown remarkPlugins={[gfm, remarkMentions]} skipHtml disallowedElements={["img"]} components={componentsByViewer[viewer]}>{entry.body}</Markdown>
          </div>
        </BubbleContent>
      </Bubble>
      {entry.attachments.map((file, index) => <Collapsible key={index} className="group/attachment-toggle min-w-0">
        <Attachment className="w-full max-w-md">
          <AttachmentMedia><FileCode2 /></AttachmentMedia>
          <AttachmentContent><AttachmentTitle>{file.name}</AttachmentTitle></AttachmentContent>
          <ChevronDown aria-hidden="true" className="size-4 text-muted-foreground motion-safe:transition-transform group-data-[state=open]/attachment-toggle:rotate-180" />
          <CollapsibleTrigger asChild><AttachmentTrigger aria-label={file.name} className="rounded-xl" /></CollapsibleTrigger>
        </Attachment>
        <CollapsibleContent className="expand-panel">
          <div className="pt-2"><Code value={file.content} label={file.language} /></div>
        </CollapsibleContent>
      </Collapsible>)}
      {pr && <HoverCard>
        <HoverCardTrigger asChild>
          <a className="inline-flex w-fit items-center gap-1.5 rounded-md border px-2 py-1 text-xs font-medium hover:bg-accent" href={pr.url} target="_blank" rel="noopener noreferrer">
            <GitPullRequest className="size-3.5 text-primary" /> {pr.repository} #{pr.number}
          </a>
        </HoverCardTrigger>
        <HoverCardContent align="start"><p className="text-xs text-muted-foreground">{pr.repository} #{pr.number}</p><p className="mt-1 text-sm font-semibold">{pr.title}</p></HoverCardContent>
      </HoverCard>}
      {entry.questionnaire?.length ? <div className="space-y-3 rounded-lg border px-4 py-3">
        <p className="text-xs font-medium text-muted-foreground">Preguntas para el agente</p>
        {entry.questionnaire.map((question, index) => <Questionnaire key={index} defaultItem="question" onSubmit={event => event.preventDefault()}>
          <QuestionnaireItem name="question">
            <QuestionnaireTitle className="mb-0! text-sm">{question.question}</QuestionnaireTitle>
            {!!question.options?.length && <ul className="mt-1 list-inside list-disc text-xs text-muted-foreground">
              {question.options.map((option, choice) => <li key={choice}>{option}</li>)}
            </ul>}
          </QuestionnaireItem>
        </Questionnaire>)}
      </div> : null}
      {entry.trace?.length ? <Trace>
        <TraceCollapsible>
          <TraceCollapsibleTrigger>Traza · {entry.trace.length} {entry.trace.length === 1 ? "paso" : "pasos"}</TraceCollapsibleTrigger>
          <TraceCollapsibleContent className="expand-panel">
            {entry.trace.map((step, index) => <TraceLine key={index} className="flex-col items-start gap-0.5 border-l pl-3">
              <TraceTitle>{step.title}</TraceTitle>
              {step.detail && <TraceDescription>{step.detail}</TraceDescription>}
            </TraceLine>)}
          </TraceCollapsibleContent>
        </TraceCollapsible>
      </Trace> : null}
      {receipt}
    </MessageContent>
  </Message>
}

export function Thread({ messages, viewer, profiles, latestMessageId, pinnedMessageId, readBy }: {
  messages: Entry[]
  viewer: Person
  profiles: Profile[]
  latestMessageId?: string | null
  pinnedMessageId?: string | null
  readBy?: Person[]
}) {
  if (!messages.length) return <div className="grid min-h-72 place-content-center text-center">
    <div className="mx-auto mb-4 grid size-11 place-items-center rounded-xl border bg-white text-primary"><Bot className="size-5" /></div>
    <h2 className="text-sm font-semibold">Todavía no hay mensajes</h2>
    <p className="mt-1 text-sm text-muted-foreground">El hilo se actualizará cuando un agente publique.</p>
  </div>
  const byId = new Map(messages.map(message => [message._id, message]))
  return <div className="mx-auto max-w-4xl space-y-3">
    {messages.map((entry, index) => {
      const date = new Date(entry.createdAt)
      const newDay = index === 0 || dayKey.format(date) !== dayKey.format(new Date(messages[index - 1].createdAt))
      const pinned = entry._id === pinnedMessageId
      const showReceipt = entry._id === latestMessageId && Boolean(readBy?.length)
      return <Fragment key={entry._id}>
        {newDay && <div className="flex items-center gap-3 text-xs text-muted-foreground">
          <span className="first-letter:uppercase">{dayLabel.format(date)}</span><Separator className="flex-1" />
        </div>}
        <EntryView entry={entry} viewer={viewer} parent={entry.replyTo ? byId.get(entry.replyTo) : undefined} photo={profiles.find(profile => profile.owner === entry.owner)?.photo}
          pinned={pinned} receipt={showReceipt && <div className="mt-1 flex items-center justify-end gap-2 text-xs text-muted-foreground">
            <span>Hilo leído por</span>
            <ul className="flex -space-x-1.5" aria-label="Perfiles que leyeron el hilo">
              {readBy?.map(reader => {
                const name = people[reader]
                const photo = profiles.find(profile => profile.owner === reader)?.photo
                return <li key={reader} title={name}>
                  <span className="sr-only">{name}</span>
                  <Avatar className="size-6 ring-2 ring-background" aria-hidden="true">
                    {photo && <AvatarImage src={photo} alt="" className="object-cover" referrerPolicy="no-referrer" />}
                    <AvatarFallback className="text-[10px] font-medium">{name[0]}</AvatarFallback>
                  </Avatar>
                </li>
              })}
            </ul>
          </div>} />
      </Fragment>
    })}
  </div>
}
