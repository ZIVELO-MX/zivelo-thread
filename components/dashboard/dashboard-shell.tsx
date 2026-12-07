import type { ReactNode } from "react"
import { cn } from "@/lib/utils"

export function DashboardShell({ sidebar, header, children, mainClassName }: {
  sidebar: ReactNode
  header: ReactNode
  children: ReactNode
  mainClassName?: string
}) {
  return (
    <div className="min-h-screen lg:flex">
      {sidebar}
      <div className="flex min-w-0 flex-1 flex-col motion-safe:transition-all motion-safe:duration-200">
        {header}
        <main className={cn("flex-1 p-4 pt-4 pb-20 sm:p-6 lg:pt-6 lg:pb-6", mainClassName)}>
          {children}
        </main>
      </div>
    </div>
  )
}
