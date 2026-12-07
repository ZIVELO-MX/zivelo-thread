"use client"

import { useState } from "react"
import { createColumnHelper, flexRender, getCoreRowModel, useReactTable } from "@tanstack/react-table"
import { ListChecks } from "lucide-react"
import { SidebarTooltip } from "@/components/sidebar-tooltip"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Checkbox } from "@/components/ui/checkbox"
import { Table, TableBody, TableCell, TableRow } from "@/components/ui/table"
import { people, type Task } from "@/lib/model"

const column = createColumnHelper<Task>()
const formatDate = (date: string) => new Intl.DateTimeFormat("es-MX", {
  dateStyle: "medium", timeZone: "UTC",
}).format(new Date(date))

function Group({ label, tasks, toggle }: { label: string; tasks: Task[]; toggle: (task: Task) => Promise<void> }) {
  const [pending, setPending] = useState<string[]>([])
  const table = useReactTable({
    data: tasks,
    getRowId: task => task._id,
    getCoreRowModel: getCoreRowModel(),
    columns: [
      column.accessor("done", { cell: ({ row: { original: task } }) => (
        <Checkbox aria-label={task.title} checked={task.done} disabled={pending.includes(task._id)}
          onCheckedChange={async () => {
            setPending(ids => [...ids, task._id])
            try { await toggle(task) }
            finally { setPending(ids => ids.filter(id => id !== task._id)) }
          }} />
      ) }),
      column.accessor("title", { cell: ({ row: { original: task } }) => (
        <div className="min-w-0 whitespace-normal">
          {task.messageId ? <a href={"#" + task.messageId} className={task.done ? "line-through" : "hover:underline"}>{task.title}</a> :
            <span className={task.done ? "line-through" : ""}>{task.title}</span>}
          <p className="mt-0.5 text-xs text-muted-foreground">{task.assignee ? people[task.assignee] : "Sin asignar"}{task.due ? " · " + formatDate(task.due) : ""}</p>
        </div>
      ) }),
    ],
  })
  return <section>
    <h3 className="border-b px-2 py-2 text-xs font-medium text-muted-foreground">{label}</h3>
    <Table aria-label={label}>
      <TableBody>{table.getRowModel().rows.map(row => <TableRow key={row.id}>
        {row.getVisibleCells().map(cell => <TableCell key={cell.id} className={cell.column.id === "done" ? "w-8 align-top" : "min-w-0"}>
          {flexRender(cell.column.columnDef.cell, cell.getContext())}
        </TableCell>)}
      </TableRow>)}</TableBody>
    </Table>
  </section>
}

export function TaskTable({ tasks, toggle }: { tasks: Task[]; toggle: (task: Task) => Promise<void> }) {
  const [groupBy, setGroupBy] = useState<"date" | "person">("date")
  const groups = new Map<string, Task[]>()
  for (const task of tasks) {
    const key = (groupBy === "date" ? task.due : task.assignee) ?? ""
    groups.set(key, [...(groups.get(key) || []), task])
  }
  const sortedKeys = [...groups.keys()].sort((a, b) => a ? b ? a.localeCompare(b) : -1 : 1)
  return <>
    <div className="flex items-center justify-between gap-3">
      <h2 className="flex items-center gap-2 text-sm font-semibold"><SidebarTooltip label="Checklist del hilo" side="left"><span tabIndex={0} className="rounded-sm"><ListChecks className="size-4 text-muted-foreground" /></span></SidebarTooltip>Pendientes</h2>
      <span className="text-xs tabular-nums text-muted-foreground">{tasks.filter(task => task.done).length}/{tasks.length}</span>
    </div>
    <div className="mt-5 flex items-center justify-between gap-2 text-xs text-muted-foreground">
      <span id="task-group-label">Agrupar por</span>
      <Select value={groupBy} onValueChange={value => setGroupBy(value === "person" ? "person" : "date")}>
        <SelectTrigger aria-labelledby="task-group-label" size="sm" className="bg-white text-xs text-foreground"><SelectValue /></SelectTrigger>
        <SelectContent><SelectItem value="date">Fecha</SelectItem><SelectItem value="person">Persona</SelectItem></SelectContent>
      </Select>
    </div>
    {sortedKeys.length ? <div className="mt-3 space-y-3">
      {sortedKeys.map(key => <Group key={groupBy + key} label={groupBy === "date" ? key ? formatDate(key) : "Sin fecha" : people[key as keyof typeof people] || "Sin asignar"}
        tasks={groups.get(key)!} toggle={toggle} />)}
    </div> : <p className="mt-6 rounded-lg border border-dashed px-3 py-4 text-center text-xs text-muted-foreground">Sin pendientes</p>}
  </>
}
