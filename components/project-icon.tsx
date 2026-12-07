import { Folder } from "lucide-react"
import { getCardIcon } from "@/lib/card-icons"
import { defaultColor, type Project } from "@/lib/model"
import { cn } from "@/lib/utils"

export function ProjectIcon({ project, className }: { project: Pick<Project, "icon" | "color">; className?: string }) {
  const Icon = getCardIcon(project.icon)?.Icon ?? Folder
  const color = project.color || defaultColor
  return <span aria-hidden="true" className={cn("grid size-6 shrink-0 place-items-center", className)}
    style={{ color }}><Icon className="size-4" /></span>
}
