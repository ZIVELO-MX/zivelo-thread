"use client"

import type { ReactElement } from "react"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"

export function SidebarTooltip({ label, children, side = "right" }: {
  label: string; children: ReactElement; side?: "right" | "left" | "bottom"
}) {
  return <Tooltip>
    <TooltipTrigger asChild>{children}</TooltipTrigger>
    <TooltipContent side={side} sideOffset={8}>{label}</TooltipContent>
  </Tooltip>
}
