"use client"

import { useEffect, useRef, useState } from "react"
import { Archive, ArchiveRestore, ArrowDown, ArrowLeft, AtSign, Bell, Bot, Check, ChevronDown, Code2, GitPullRequest, ExternalLink, KeyRound, LogOut, Menu, MessageSquare, MoreHorizontal, PanelLeftClose, PanelLeftOpen, Pin, Plus, Share, X } from "lucide-react"
import { AgentBoard } from "@/components/agent-board"
import { DashboardShell } from "@/components/dashboard/dashboard-shell"
import { SidebarProfile } from "@/components/dashboard/sidebar-profile"
import { Button } from "@/components/ui/button"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { DropdownMenuItem } from "@/components/ui/dropdown-menu"
import { Item, ItemContent, ItemTitle } from "@/components/ui/item"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Separator } from "@/components/ui/separator"
import { ProjectIcon } from "@/components/project-icon"
import { ProjectForm, ThreadForm } from "@/components/project-forms"
import { SidebarTooltip } from "@/components/sidebar-tooltip"
import { InitialPassword, SignIn } from "@/components/sign-in"
import { ZiveloBrand, ZiveloMark } from "@/components/zivelo-mark"
import { Settings } from "@/components/settings"
import { TaskTable } from "@/components/task-table"
import { ThreadApi } from "@/components/thread-api"
import { Thread } from "@/components/thread"
import { api, errorText } from "@/lib/client"
import { emails, general, people, type Message, type Person, type Profile, type Project, type ProjectThread, type Session, type Task, type ThreadWithState } from "@/lib/model"
import { cn } from "@/lib/utils"

type MessagePage = { messages: Message[]; hasMore: boolean; nextCursor?: string; previousCursor?: string }

function ProjectWorkspace({ owner, project, thread, profiles }: {
  owner: Person
  project: Project
  thread: ProjectThread & Partial<ThreadWithState>
  profiles: Profile[]
}) {
  const [messages, setMessages] = useState<Message[]>([])
  const [tasks, setTasks] = useState<Task[]>([])
  const [older, setOlder] = useState(false)
  const [loadingOlder, setLoadingOlder] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [connectionError, setConnectionError] = useState("")
  const [actionError, setActionError] = useState("")
  const [jumpTarget, setJumpTarget] = useState<string | null>(null)
  const threadEnd = useRef<HTMLDivElement>(null)
  const readBefore = thread.readBefore ? Date.parse(thread.readBefore) : -Infinity
  const firstUnread = thread.unread ? messages.find(message => Date.parse(message.createdAt) >= readBefore) : undefined
  const base = "projects/" + project.id
  const query = "?thread=" + thread.id
  useEffect(() => {
    let stopped = false
    let timeout: ReturnType<typeof setTimeout>
    let currentCursor: string | undefined
    let initial = true
    async function poll() {
      try {
        const following = Boolean(currentCursor)
        const [page, items] = await Promise.all([
          api<MessagePage>(base + "/messages" + query + (currentCursor ? "&after=" + currentCursor : "")),
          api<Task[]>(base + "/tasks" + query),
        ])
        if (stopped) return
        setMessages(current => {
          const ids = new Set(current.map(message => message._id))
          return [...current, ...page.messages.filter(message => !ids.has(message._id))]
        })
        if (initial) setOlder(page.hasMore)
        initial = false
        currentCursor = page.nextCursor || currentCursor
        setTasks(items)
        setConnectionError("")
        setLoaded(true)
        timeout = setTimeout(poll, following && page.hasMore ? 100 : 4000)
      } catch (error) {
        if (!stopped) {
          setConnectionError(errorText(error))
          timeout = setTimeout(poll, 5000)
        }
      }
    }
    void poll()
    return () => { stopped = true; clearTimeout(timeout) }
  }, [base, query])

  useEffect(() => {
    if (!jumpTarget) return
    const destination = jumpTarget === "end" ? threadEnd.current : document.getElementById(jumpTarget)
    destination?.scrollIntoView({
      block: jumpTarget === "end" ? "end" : "start",
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    })
    setJumpTarget(null)
  }, [jumpTarget])

  async function loadOlder(jumpToUnread = false) {
    if (!messages.length) return
    setLoadingOlder(true)
    setActionError("")
    try {
      let first = messages[0]
      let hasMore = older
      let earlier: Message[] = []
      do {
        const page = await api<MessagePage>(base + "/messages" + query + "&before=" + first._id)
        hasMore = page.hasMore
        earlier = [...page.messages, ...earlier]
        first = page.messages[0] ?? first
      } while (jumpToUnread && hasMore && Date.parse(first.createdAt) >= readBefore)
      setMessages(current => [...earlier, ...current])
      setOlder(hasMore)
      if (jumpToUnread) {
        const target = earlier.find(message => Date.parse(message.createdAt) >= readBefore) ?? firstUnread
        setJumpTarget(target?._id ?? "end")
      }
    } catch (error) { setActionError(errorText(error)) }
    finally { setLoadingOlder(false) }
  }

  async function toggle(task: Task) {
    setActionError("")
    try {
      const update = await api<Task>(base + "/tasks/" + task._id + query, "PATCH", { done: !task.done })
      setTasks(items => items.map(item => item._id === update._id ? update : item))
    } catch (error) { setActionError(errorText(error)) }
  }
  return <div className="grid min-h-full items-start lg:grid-cols-[minmax(0,1fr)_18rem]">
    <section aria-label="Hilo del proyecto" className="min-w-0 px-4 py-5 sm:px-7">
      {thread.closedAt && <p role="status" className="mx-auto mb-4 flex max-w-4xl items-start gap-2 rounded-lg border bg-muted p-3 text-sm text-muted-foreground">
        <Archive className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <span>{thread.closedBy ? people[thread.closedBy] + " cerró este hilo el " : "Hilo cerrado el "}
          <time dateTime={thread.closedAt}>{new Date(thread.closedAt).toLocaleDateString("es-MX", { day: "numeric", month: "long", year: "numeric" })}</time>.
          {" "}Se reabre si llega un mensaje nuevo.</span>
      </p>}
      {messages.length > 0 && <div className="mx-auto mb-4 flex max-w-4xl justify-center">
        <Button type="button" variant="outline" size="sm" disabled={loadingOlder} onClick={() => {
          if (firstUnread && older && firstUnread === messages[0]) void loadOlder(true)
          else setJumpTarget(firstUnread?._id ?? "end")
        }}><ArrowDown aria-hidden="true" />{firstUnread ? "Llévame a lo que no he leído" : "Llévame al final"}</Button>
      </div>}
      {(connectionError || actionError) && <p role="alert" className="mb-5 rounded-lg border bg-accent p-3 text-sm text-destructive">{actionError || connectionError}</p>}
      {older && <div className="mb-5 text-center"><Button variant="outline" size="sm" onClick={() => void loadOlder()} disabled={loadingOlder}>Cargar mensajes anteriores</Button></div>}
      {loaded ? <Thread messages={messages} viewer={owner} profiles={profiles} latestMessageId={thread.latestMessageId}
        pinnedMessageId={thread.pinnedMessageId} readBy={thread.readBy} /> : !connectionError && <p role="status" className="text-sm text-muted-foreground">Cargando hilo…</p>}
      <div ref={threadEnd} />
    </section>
    <aside className="min-w-0 border-t bg-[#fbfafa] p-4 lg:sticky lg:top-0 lg:h-[calc(100dvh-3.5rem)] lg:overflow-y-auto lg:border-t-0 lg:border-l">
      <TaskTable tasks={tasks} toggle={toggle} />
    </aside>
  </div>
}

function RecentActivity({ projectId, threads, openThread }: {
  projectId: string
  threads: ProjectThread[]
  openThread: (id: string) => void
}) {
  const [messages, setMessages] = useState<Array<Message & { thread: string }>>()
  const [error, setError] = useState("")

  useEffect(() => {
    let active = true
    let timer: ReturnType<typeof setTimeout>
    async function refresh() {
      try {
        const items = await api<Array<Message & { thread: string }>>("projects/" + projectId + "/activity")
        if (active) { setMessages(items); setError("") }
      } catch (error) {
        if (active) setError(errorText(error))
      } finally {
        if (active) timer = setTimeout(refresh, 5000)
      }
    }
    void refresh()
    return () => { active = false; clearTimeout(timer) }
  }, [projectId])

  return <section aria-label="Actividad reciente" className="mx-auto max-w-3xl px-4 py-5 sm:px-7">
    {error && <p role="alert" className="mb-3 text-sm text-destructive">{error}</p>}
    {!messages && !error && <p role="status" className="text-sm text-muted-foreground">Cargando actividad…</p>}
    {messages?.length === 0 && <p className="text-sm text-muted-foreground">Sin actividad reciente.</p>}
    {messages && messages.length > 0 && <ul className="divide-y rounded-lg border bg-white">
      {messages.map(message => {
        const thread = threads.find(item => item.id === message.thread)
        return <li key={message._id}>
          <button type="button" className="block w-full min-w-0 px-4 py-3 text-left hover:bg-muted focus-visible:outline focus-visible:-outline-offset-2"
            onClick={() => openThread(message.thread)}>
            <span className="flex flex-wrap items-baseline gap-x-2 text-xs text-muted-foreground">
              <span className="font-semibold text-foreground">{thread?.title ?? message.thread}</span>
              <span>{message.agent}</span>
              <time className="ml-auto" dateTime={message.createdAt}>
                {new Date(message.createdAt).toLocaleString("es-MX", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
              </time>
            </span>
            <span className="mt-1 block truncate text-sm">{message.body}</span>
          </button>
        </li>
      })}
    </ul>}
  </section>
}

function ShareThread({ project, thread }: { project: Project; thread: ProjectThread }) {
  const [status, setStatus] = useState("")
  const [manualUrl, setManualUrl] = useState("")

  async function share() {
    const url = new URL("/", window.location.origin)
    url.search = new URLSearchParams({ project: project.id, thread: thread.id }).toString()
    const data = { title: project.name + " / " + thread.title, url: url.href }
    setStatus("")
    setManualUrl("")
    if (navigator.share && (!navigator.canShare || navigator.canShare(data))) {
      try {
        await navigator.share(data)
        return
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return
      }
    }
    try {
      await navigator.clipboard.writeText(data.url)
      setStatus("Enlace copiado")
    } catch {
      setManualUrl(data.url)
    }
  }

  return <div>
    <Button type="button" variant="ghost" className="w-full justify-start" onClick={share}><Share />Compartir hilo</Button>
    <span role="status" className={status ? "block px-3 text-xs text-muted-foreground" : "sr-only"}>{status}</span>
    {manualUrl && <div className="px-3 pb-2">
      <label className="block text-xs font-medium" htmlFor="thread-share-url">Copia el enlace del hilo</label>
      <input id="thread-share-url" className="mt-1 w-full rounded border px-1 text-xs" readOnly value={manualUrl} onFocus={event => event.currentTarget.select()} />
    </div>}
  </div>
}

function SignedIn({ owner, local, signedOut }: { owner: Person; local?: boolean; signedOut: () => void }) {
  const [projects, setProjects] = useState<Project[]>([])
  const [profiles, setProfiles] = useState<Profile[]>([])
  const [active, setActive] = useState("fidelity")
  const [activeThread, setActiveThread] = useState<string>()
  const [threads, setThreads] = useState<(ProjectThread & Partial<ThreadWithState>)[]>([])
  const [projectsOpen, setProjectsOpen] = useState(true)
  const [folderOpen, setFolderOpen] = useState(true)
  const [closedOpen, setClosedOpen] = useState(false)
  const [onlyMentioned, setOnlyMentioned] = useState(false)
  const [onlyUnread, setOnlyUnread] = useState(false)
  const [collapsed, setCollapsed] = useState(false)
  const [mobile, setMobile] = useState(false)
  const [panel, setPanel] = useState<"thread" | "profile" | "project" | "new-thread" | "agents">(local ? "agents" : "thread")
  const [error, setError] = useState("")
  const [tokenProject, setTokenProject] = useState<string>()
  const [revision, setRevision] = useState(0)
  const [threadRevision, setThreadRevision] = useState(0)
  const [savingThread, setSavingThread] = useState(false)
  const [optionsOpen, setOptionsOpen] = useState(false)
  const [showApi, setShowApi] = useState(false)
  const project = projects.find(item => item.id === active) ?? projects[0]
  const thread = threads.find(item => item.id === activeThread)
  const visibleThreads = threads.filter(item => (!onlyMentioned || item.mentions?.includes(owner)) && (!onlyUnread || item.unread))
  const openThreads = visibleThreads.filter(item => !item.closedAt)
  const closedThreads = visibleThreads.filter(item => item.closedAt)
  const projectKey = project?.id
  const photo = profiles.find(profile => profile.owner === owner)?.photo || null

  useEffect(() => {
    let alive = true
    const target = new URLSearchParams(window.location.search)
    const targetProject = target.get("project")
    const targetThread = target.get("thread")
    Promise.all([api<Project[]>("projects"), api<Profile[]>("profiles")]).then(([projects, profiles]) => {
      if (!alive) return
      setProjects(projects)
      setProfiles(profiles)
      setError("")
      if (targetProject) {
        if (projects.some(project => project.id === targetProject)) {
          setActive(targetProject)
          setActiveThread(targetThread ?? undefined)
          setPanel("thread")
        }
        target.delete("project")
        target.delete("thread")
        const query = target.toString()
        window.history.replaceState(window.history.state, "", window.location.pathname + (query ? "?" + query : "") + window.location.hash)
      }
    }).catch(error => { if (alive) setError(errorText(error)) })
    return () => { alive = false }
  }, [revision])

  useEffect(() => {
    if (!projectKey) return
    let alive = true
    let timer: ReturnType<typeof setTimeout>
    async function refresh(initial = false) {
      try {
        const items = await api<ThreadWithState[]>("projects/" + projectKey + "/threads")
        if (alive) setThreads(items)
      } catch (error) {
        if (initial && alive) setError(errorText(error))
      } finally {
        if (alive) timer = setTimeout(refresh, 5000)
      }
    }
    void refresh(true)
    return () => { alive = false; clearTimeout(timer) }
  }, [projectKey, threadRevision])

  const updateThreadState = (patch: { readThrough?: string; pinnedMessageId?: string | null }) => saveThread("thread-state", patch)

  async function saveThread(resource: "thread-state" | "threads", patch: object) {
    if (!project || !thread) return
    setSavingThread(true)
    setError("")
    try {
      await api("projects/" + project.id + "/" + resource + "/" + thread.id, "PATCH", patch)
      setThreadRevision(value => value + 1)
    } catch (error) {
      setError(errorText(error))
    } finally {
      setSavingThread(false)
    }
  }

  function selectFolder(item: Project) {
    setError("")
    if (item.id !== active) {
      setThreads([general])
      setActive(item.id)
      setFolderOpen(true)
      setClosedOpen(false)
    } else if (collapsed || panel !== "thread") {
      setFolderOpen(true)
    }
    setActiveThread(undefined)
    setCollapsed(false)
    setPanel("thread")
  }

  function threadItem(channel: (typeof threads)[number]) {
    const label = channel.pr ? "PR #" + channel.pr + " · " + channel.title : channel.title
    return <li key={channel.id}>
      <SidebarTooltip label={label}>
        <button type="button" aria-current={panel === "thread" && activeThread === channel.id ? "page" : undefined}
          className="flex w-full min-w-0 items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs text-muted-foreground hover:bg-muted motion-safe:transition-colors aria-[current=page]:bg-[#f1f0f0] aria-[current=page]:font-semibold aria-[current=page]:text-foreground"
          onClick={() => { setActiveThread(channel.id); setPanel("thread"); setMobile(false); setError("") }}>
          {channel.pr ? <GitPullRequest className="size-3.5 shrink-0" /> : <MessageSquare className="size-3.5 shrink-0" />}
          <span className={cn("truncate", channel.unread && "font-semibold text-foreground")}>{label}</span>
          {channel.mentions?.includes(owner) && <AtSign className={cn("size-3 shrink-0", channel.unread && "text-primary")} aria-label="Te etiquetaron" />}
          {channel.unread && <span className="size-1.5 shrink-0 rounded-full bg-primary"><span className="sr-only">Sin leer</span></span>}
          {channel.lastActivityAt && !channel.unread && <Check className="size-3 shrink-0" aria-label="Leído" />}
        </button>
      </SidebarTooltip>
    </li>
  }

  const sidebar = <aside id="project-navigation" className={cn(
    "z-20 flex shrink-0 flex-col border-r bg-white motion-safe:transition-[width] motion-safe:duration-200 lg:sticky lg:top-0 lg:h-dvh",
    collapsed ? "lg:w-16" : "lg:w-64",
    mobile ? "max-lg:fixed max-lg:inset-0 max-lg:w-full max-lg:border-0 max-lg:pb-[env(safe-area-inset-bottom)] max-lg:sidebar-mobile-entry" : "hidden lg:flex",
  )}>
    <div className={cn("flex h-14 shrink-0 items-center gap-2 px-3",
      collapsed && !mobile ? "justify-center px-1" : "justify-between")}>
      {collapsed && !mobile ? <SidebarTooltip label="Expandir navegación">
        <button type="button" className="group/logo relative shrink-0 rounded-lg"
          aria-label="Expandir navegación" aria-expanded={false} aria-controls="project-navigation" onClick={() => setCollapsed(false)}>
          <span className="block motion-safe:transition-opacity group-hover/logo:opacity-0 group-focus-visible/logo:opacity-0"><ZiveloMark /></span>
          <span aria-hidden="true" className="absolute inset-0 grid place-items-center rounded-lg bg-muted text-foreground opacity-0 motion-safe:transition-opacity group-hover/logo:opacity-100 group-focus-visible/logo:opacity-100">
            <PanelLeftOpen className="size-4" />
          </span>
        </button>
      </SidebarTooltip> : <>
        <ZiveloBrand />
        <SidebarTooltip label={mobile ? "Cerrar proyectos" : "Colapsar navegación"}>
          <Button type="button" variant="ghost" size="icon" aria-label={mobile ? "Cerrar proyectos" : "Colapsar navegación"}
            aria-expanded aria-controls="project-navigation" onClick={() => mobile ? setMobile(false) : setCollapsed(true)}>
            {mobile ? <X /> : <PanelLeftClose />}
          </Button>
        </SidebarTooltip>
      </>}
    </div>
    <Separator />
    <nav className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 py-4" aria-label="Proyectos">
      {local && <SidebarTooltip label="Agentes">
        <button type="button" aria-label="Agentes" aria-current={panel === "agents" ? "page" : undefined}
          className={cn("mb-4 flex min-h-10 w-full items-center gap-3 rounded-lg px-2 text-left text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground motion-safe:transition-colors aria-[current=page]:bg-[#f1f0f0] aria-[current=page]:font-semibold aria-[current=page]:text-foreground",
            collapsed && !mobile && "justify-center")}
          onClick={() => { setPanel("agents"); setMobile(false); setError("") }}>
          <span className="grid size-6 shrink-0 place-items-center"><Bot className="size-4" /></span>
          {(!collapsed || mobile) && "Agentes"}
        </button>
      </SidebarTooltip>}
      <Collapsible open={projectsOpen || (collapsed && !mobile)} onOpenChange={setProjectsOpen}>
      <div className={cn("mb-2 flex items-center justify-between px-2", collapsed && "lg:justify-center lg:px-0")}>
        <CollapsibleTrigger asChild>
          <button type="button" className={cn("flex min-h-7 flex-1 items-center gap-2 rounded-md text-left text-xs font-medium text-muted-foreground hover:text-foreground motion-safe:transition-colors", collapsed && "lg:hidden")}>
            Proyectos
            <ChevronDown aria-hidden="true" className={cn("size-3 shrink-0 motion-safe:transition-transform", !projectsOpen && "-rotate-90")} />
          </button>
        </CollapsibleTrigger>
        <SidebarTooltip label="Nuevo proyecto">
          <Button variant="ghost" size="icon" className="hidden size-7 lg:inline-flex" aria-label="Nuevo proyecto" onClick={() => { setPanel("project"); setMobile(false) }}><Plus /></Button>
        </SidebarTooltip>
      </div>
      <CollapsibleContent className="expand-panel">
      <div className="space-y-3">
        {projects.map(item => {
          const current = item.id === project?.id
          const compact = collapsed && !mobile
          const expanded = current && folderOpen && !compact
          return <Collapsible key={item.id} open={expanded} onOpenChange={open => {
            if (current && !compact && (mobile || (panel === "thread" && !activeThread))) setFolderOpen(open)
          }}>
            <SidebarTooltip label={item.name}>
              <CollapsibleTrigger asChild>
                <Item asChild size="sm" className={cn("min-h-10 w-full flex-nowrap gap-3 rounded-lg px-2 text-left text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:border-transparent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground focus-visible:ring-0",
                  compact && "justify-center", current && "text-foreground")}>
                  <button type="button" aria-label={item.name} onClick={() => selectFolder(item)}>
                    <ProjectIcon project={item} />
                    {!compact && <><ItemContent className="min-w-0"><ItemTitle className={cn("block truncate", current && "font-semibold")}>{item.name}</ItemTitle></ItemContent>
                      <ChevronDown aria-hidden="true" className={cn("size-3 shrink-0 text-muted-foreground motion-safe:transition-transform", !expanded && "-rotate-90")} /></>}
                  </button>
                </Item>
              </CollapsibleTrigger>
            </SidebarTooltip>
            {current && !compact && <CollapsibleContent className="expand-panel">
              <div role="group" aria-label="Filtrar hilos" className="mt-1.5 ml-5 flex flex-wrap gap-1 pl-2">
                {[
                  { label: "Me etiquetaron", active: onlyMentioned, toggle: setOnlyMentioned },
                  { label: "Sin leer", active: onlyUnread, toggle: setOnlyUnread },
                ].map(filter => <button key={filter.label} type="button" aria-pressed={filter.active} onClick={() => filter.toggle(!filter.active)}
                  className="rounded-full border px-2 py-0.5 text-xs text-muted-foreground hover:bg-muted motion-safe:transition-colors aria-pressed:border-primary aria-pressed:bg-accent aria-pressed:text-accent-foreground">{filter.label}</button>)}
              </div>
              <ul className="my-1.5 ml-5 space-y-1 border-l pl-2">
                {openThreads.map(threadItem)}
                {!visibleThreads.length && threads.length > 0 && <li className="px-2 py-1.5 text-xs text-muted-foreground">Ningún hilo coincide con el filtro.</li>}
                {closedThreads.length > 0 && <li>
                  <Collapsible open={closedOpen} onOpenChange={setClosedOpen}>
                    <CollapsibleTrigger asChild>
                      <button type="button" className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs text-muted-foreground hover:bg-muted motion-safe:transition-colors">
                        <Archive className="size-3.5 shrink-0" aria-hidden="true" />
                        <span className="flex-1">Cerrados ({closedThreads.length})</span>
                        <ChevronDown aria-hidden="true" className={cn("size-3 shrink-0 motion-safe:transition-transform", !closedOpen && "-rotate-90")} />
                      </button>
                    </CollapsibleTrigger>
                    <CollapsibleContent className="expand-panel">
                      <ul aria-label="Hilos cerrados" className="mt-1 space-y-1">{closedThreads.map(threadItem)}</ul>
                    </CollapsibleContent>
                  </Collapsible>
                </li>}
              </ul>
            </CollapsibleContent>}
          </Collapsible>
        })}
      </div>
      </CollapsibleContent>
      </Collapsible>
    </nav>
    <div className="border-t p-2">
      <SidebarProfile name={people[owner]} businessName={people[owner]} email={emails[owner]} color="#b8202b" photo={photo}
        collapsed={collapsed && !mobile}>
        <DropdownMenuItem onSelect={() => { setTokenProject(undefined); setPanel("profile"); setMobile(false) }}><KeyRound className="size-4" /> Tokens de agentes</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => { setTokenProject(undefined); setPanel("profile"); setMobile(false) }}><Bell className="size-4" /> Notificaciones</DropdownMenuItem>
        {!local && <DropdownMenuItem onSelect={async () => {
          try { await api("session", "DELETE"); signedOut() }
          catch (error) { setError(errorText(error)) }
        }}><LogOut className="size-4" /> Cerrar sesión</DropdownMenuItem>}
      </SidebarProfile>
    </div>
  </aside>

  return <DashboardShell sidebar={sidebar} mobileNavigationOpen={mobile}
    header={<header className="sticky top-0 z-10 flex h-14 shrink-0 items-center gap-3 border-b bg-white px-4 sm:px-6">
      <Button className="lg:hidden" variant="ghost" size="icon" aria-label="Abrir proyectos" aria-expanded={mobile}
        aria-controls="project-navigation" onClick={() => setMobile(true)}><Menu /></Button>
      {panel === "thread" && project ? <>
        <span className="hidden lg:inline-flex"><ProjectIcon project={project} /></span>
        <h1 className="min-w-0 flex-1 truncate text-sm font-semibold">{project.name}<span className="font-normal text-muted-foreground"> / {thread?.title ?? "Actividad reciente"}</span></h1>
        <Popover open={optionsOpen} onOpenChange={open => { setOptionsOpen(open); setShowApi(false) }}>
          <PopoverTrigger asChild>
            <Button type="button" variant="ghost" size="icon" aria-label="Opciones"><MoreHorizontal /></Button>
          </PopoverTrigger>
          <PopoverContent align="end" className={showApi ? "w-[min(23rem,calc(100vw-2rem))]" : "w-60 p-1.5"} aria-label="Opciones">
            {showApi && thread ? <>
              <Button type="button" variant="ghost" size="sm" onClick={() => setShowApi(false)} className="-ml-2 mb-2"><ArrowLeft />Volver a opciones</Button>
              <ThreadApi key={thread.id} project={project} thread={thread} openTokens={() => {
                setOptionsOpen(false)
                setTokenProject(project.id)
                setPanel("profile")
              }} />
            </> : <>
              {thread && <div role="group" aria-label="Hilo">
                <p className="px-3 py-1 text-xs font-semibold text-muted-foreground">Hilo</p>
                {thread.unread && thread.lastActivityAt && <Button type="button" variant="ghost" className="w-full justify-start"
                  disabled={savingThread} onClick={() => {
                    setOptionsOpen(false)
                    void updateThreadState({ readThrough: thread.lastActivityAt ?? undefined })
                  }}><Check />Marcar como leído</Button>}
                {thread.latestMessageId && thread.latestMessageId !== thread.pinnedMessageId && <Button type="button" variant="ghost"
                  className="w-full justify-start" disabled={savingThread} onClick={() => {
                    setOptionsOpen(false)
                    void updateThreadState({ pinnedMessageId: thread.latestMessageId })
                  }}><Pin />Fijar último mensaje</Button>}
                {thread.pinnedMessageId && <Button type="button" variant="ghost" className="w-full justify-start"
                  disabled={savingThread} onClick={() => {
                    setOptionsOpen(false)
                    void updateThreadState({ pinnedMessageId: null })
                  }}><Pin />Desfijar mensaje</Button>}
                {thread.id !== general.id && <Button type="button" variant="ghost" className="w-full justify-start"
                  disabled={savingThread} onClick={() => {
                    setOptionsOpen(false)
                    void saveThread("threads", { closed: !thread.closedAt })
                  }}>{thread.closedAt ? <><ArchiveRestore />Reabrir hilo</> : <><Archive />Cerrar hilo</>}</Button>}
                <ShareThread key={project.id + "/" + thread.id} project={project} thread={thread} />
                <Button type="button" variant="ghost" className="w-full justify-start" onClick={() => setShowApi(true)}><Code2 />Usar API en este hilo</Button>
                {project.githubUrl && thread.pr && <Button asChild variant="ghost" className="w-full justify-start">
                  <a href={project.githubUrl + "/pull/" + thread.pr} target="_blank" rel="noopener noreferrer"><GitPullRequest />PR #{thread.pr}</a>
                </Button>}
              </div>}
              {thread && <Separator className="my-1" />}
              <div role="group" aria-label="Proyecto">
                <p className="px-3 py-1 text-xs font-semibold text-muted-foreground">Proyecto</p>
                <Button type="button" variant="ghost" className="w-full justify-start" aria-label={"Nuevo hilo en " + project.name}
                  onClick={() => { setOptionsOpen(false); setPanel("new-thread"); setMobile(false) }}><Plus />Nuevo hilo</Button>
                {project.githubUrl && <Button asChild variant="ghost" className="w-full justify-start">
                  <a href={project.githubUrl} target="_blank" rel="noopener noreferrer"><ExternalLink />Repositorio en GitHub</a>
                </Button>}
              </div>
            </>}
          </PopoverContent>
        </Popover>
      </> : <span className="text-sm font-semibold">{panel === "agents" ? "Agentes" : "Zivelo Thread"}</span>}
    </header>} mainClassName="min-w-0 p-0!">
    {error && <div className="flex items-center gap-3 px-5 py-3 text-sm text-destructive" role="alert">{error}
      {!projects.length && <Button size="sm" variant="outline" onClick={() => setRevision(value => value + 1)}>Reintentar</Button>}
    </div>}
    {panel === "thread" && project && thread && <ProjectWorkspace key={project.id + "/" + thread.id} owner={owner} project={project} thread={thread} profiles={profiles} />}
    {panel === "thread" && project && !thread && <RecentActivity key={project.id} projectId={project.id} threads={threads} openThread={setActiveThread} />}
    {panel === "thread" && !project && !error && <p className="p-6 text-sm text-muted-foreground">Cargando hilos…</p>}
    {panel === "agents" && <AgentBoard />}
    {panel === "profile" && <div className="p-5 sm:p-8"><Settings owner={owner} photo={photo} projects={projects} initialProject={tokenProject} close={() => setPanel("thread")}
      updated={profile => setProfiles(items => [...items.filter(item => item.owner !== owner), profile])} /></div>}
    {panel === "project" && <ProjectForm cancel={() => setPanel("thread")} done={created => {
      setProjects(items => [...items, created])
      setActive(created.id)
      setActiveThread(undefined)
      setThreads([general])
      setFolderOpen(true)
      setPanel("thread")
    }} />}
    {panel === "new-thread" && project && <ThreadForm key={project.id} project={project} existing={threads} cancel={() => setPanel("thread")} done={created => {
      setThreads(items => items.some(item => item.id === created.id) ? items : [...items, created])
      setFolderOpen(true)
      setActiveThread(created.id)
      setPanel("thread")
    }} />}
  </DashboardShell>
}

export function Workspace() {
  const [session, setSession] = useState<Session | undefined>(undefined)
  const signedOut = () => setSession({ owner: null })
  useEffect(() => {
    let active = true
    api<Session>("session").then(session => { if (active) setSession(session) }).catch(() => { if (active) setSession({ owner: null }) })
    return () => { active = false }
  }, [])
  if (session === undefined) return <main className="grid min-h-dvh place-items-center text-sm text-muted-foreground" role="status">Abriendo Zivelo Thread…</main>
  if (!session.owner) return <SignIn signedIn={setSession} />
  if (session.needsPassword) return <InitialPassword updated={setSession} signedOut={signedOut} />
  return <SignedIn key={session.owner} owner={session.owner} local={session.local} signedOut={signedOut} />
}
