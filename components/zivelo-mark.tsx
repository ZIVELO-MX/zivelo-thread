import Image from "next/image"

export function ZiveloMark() {
  return <Image alt="" src="/icon.svg" width={32} height={32} className="size-8 shrink-0" priority />
}

export function ZiveloBrand() {
  return <div className="flex min-w-0 items-center gap-2">
    <ZiveloMark />
    <span className="whitespace-nowrap text-sm font-semibold tracking-tight">Zivelo <span className="font-medium text-muted-foreground">Thread</span></span>
  </div>
}
