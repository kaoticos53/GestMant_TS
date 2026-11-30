import * as React from "react"
import * as SheetPrimitive from "@radix-ui/react-dialog"
import { XIcon } from "lucide-react"

import { isToastInteraction } from "@/lib/toasts"
import { cn } from "@/lib/utils"

const rightSheetWidths = new Map<string, number>()
const rightSheetListeners = new Set<() => void>()
let cachedMaxRightSheetWidth = 0

function recomputeRightSheetWidth() {
  let max = 0
  for (const width of rightSheetWidths.values()) {
    if (width > max) max = width
  }
  if (max !== cachedMaxRightSheetWidth) {
    cachedMaxRightSheetWidth = max
    for (const listener of rightSheetListeners) {
      listener()
    }
  }
}

function subscribeRightSheetWidth(listener: () => void) {
  rightSheetListeners.add(listener)
  return () => {
    rightSheetListeners.delete(listener)
  }
}

function getRightSheetWidthSnapshot() {
  return cachedMaxRightSheetWidth
}

/** Ancho en píxeles del panel derecho acoplado en escritorio (0 si no hay ninguno abierto). */
export function useRightSheetWidth(): number {
  return React.useSyncExternalStore(
    subscribeRightSheetWidth,
    getRightSheetWidthSnapshot,
    () => 0,
  )
}

function getIsDesktopLg(): boolean {
  if (
    typeof window === "undefined" ||
    typeof window.matchMedia !== "function"
  ) {
    return false
  }
  return window.matchMedia("(min-width: 1024px)").matches
}

function useIsDesktopLg(): boolean {
  const [isDesktop, setIsDesktop] = React.useState(getIsDesktopLg)

  React.useEffect(() => {
    if (
      typeof window === "undefined" ||
      typeof window.matchMedia !== "function"
    ) {
      return
    }
    const mql = window.matchMedia("(min-width: 1024px)")
    const onChange = () => setIsDesktop(mql.matches)
    onChange()
    mql.addEventListener("change", onChange)
    return () => mql.removeEventListener("change", onChange)
  }, [])

  return isDesktop
}

function Sheet({
  modal,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Root>) {
  const isDesktop = useIsDesktopLg()
  return (
    <SheetPrimitive.Root
      data-slot="sheet"
      modal={modal ?? !isDesktop}
      {...props}
    />
  )
}

function SheetTrigger({
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Trigger>) {
  return <SheetPrimitive.Trigger data-slot="sheet-trigger" {...props} />
}

function SheetClose({
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Close>) {
  return <SheetPrimitive.Close data-slot="sheet-close" {...props} />
}

function SheetPortal({
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Portal>) {
  return <SheetPrimitive.Portal data-slot="sheet-portal" {...props} />
}

function SheetOverlay({
  className,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Overlay>) {
  return (
    <SheetPrimitive.Overlay
      data-slot="sheet-overlay"
      className={cn(
        "data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 fixed inset-0 z-50 bg-black/50",
        className
      )}
      {...props}
    />
  )
}

function SheetContent({
  className,
  children,
  side = "right",
  onInteractOutside,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Content> & {
  side?: "top" | "right" | "bottom" | "left"
}) {
  const isDesktop = useIsDesktopLg()
  const contentId = React.useId()
  const [contentNode, setContentNode] = React.useState<HTMLDivElement | null>(
    null,
  )

  React.useEffect(() => {
    if (side !== "right" || !isDesktop || !contentNode) {
      rightSheetWidths.delete(contentId)
      recomputeRightSheetWidth()
      return
    }

    const measure = () => {
      const width = Math.round(
        contentNode.offsetWidth || contentNode.getBoundingClientRect().width,
      )
      if (width > 0) {
        rightSheetWidths.set(contentId, width)
        recomputeRightSheetWidth()
      }
    }

    measure()
    let observer: ResizeObserver | null = null
    if (typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(measure)
      observer.observe(contentNode)
    }
    window.addEventListener("resize", measure)

    return () => {
      window.removeEventListener("resize", measure)
      observer?.disconnect()
      rightSheetWidths.delete(contentId)
      recomputeRightSheetWidth()
    }
  }, [contentId, contentNode, isDesktop, side])

  return (
    <SheetPortal>
      <SheetOverlay className={side === "right" ? "lg:hidden" : undefined} />
      <SheetPrimitive.Content
        ref={setContentNode}
        data-slot="sheet-content"
        className={cn(
          "bg-background data-[state=open]:animate-in data-[state=closed]:animate-out fixed z-50 flex max-w-full flex-col gap-4 overflow-x-hidden shadow-lg transition ease-in-out data-[state=closed]:duration-300 data-[state=open]:duration-500 [&>*]:min-w-0",
          side === "right" &&
            "data-[state=closed]:slide-out-to-right data-[state=open]:slide-in-from-right inset-y-0 right-0 h-dvh w-full border-l sm:max-w-sm lg:z-40",
          side === "left" &&
            "data-[state=closed]:slide-out-to-left data-[state=open]:slide-in-from-left inset-y-0 left-0 h-dvh w-full border-r sm:max-w-sm",
          side === "top" &&
            "data-[state=closed]:slide-out-to-top data-[state=open]:slide-in-from-top inset-x-0 top-0 h-auto border-b",
          side === "bottom" &&
            "data-[state=closed]:slide-out-to-bottom data-[state=open]:slide-in-from-bottom inset-x-0 bottom-0 h-auto border-t",
          className
        )}
        // Pulsar un aviso no es pulsar fuera de la ficha; y en escritorio (split-view)
        // mantenemos abierto el panel derecho mientras se interactúa con la lista izquierda.
        onInteractOutside={(event) => {
          if (isToastInteraction(event) || (side === "right" && isDesktop)) {
            event.preventDefault()
            return
          }
          onInteractOutside?.(event)
        }}
        {...props}
      >
        {children}
        {/* El aspa vive en la cabecera, sobre el contenido que se desplaza; el
            pie tiene su propio «Cerrar» fijo. Mide 44×44 para el dedo y centra
            el chip de 24 px donde estaba, con «Cerrar» como nombre accesible. */}
        <SheetPrimitive.Close className="ring-offset-background focus-visible:ring-ring absolute top-1.5 right-1.5 z-30 inline-flex size-11 items-center justify-center rounded-md opacity-70 transition-opacity hover:opacity-100 focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-hidden disabled:pointer-events-none">
          <span className="inline-flex size-6 items-center justify-center rounded-md bg-secondary">
            <XIcon className="size-4" />
          </span>
          <span className="sr-only">Cerrar</span>
        </SheetPrimitive.Close>
      </SheetPrimitive.Content>
    </SheetPortal>
  )
}

function SheetHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="sheet-header"
      className={cn("flex flex-col gap-1.5 p-4 pr-12", className)}
      {...props}
    />
  )
}

function SheetFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="sheet-footer"
      className={cn("mt-auto flex flex-col gap-2 p-4", className)}
      {...props}
    />
  )
}

function SheetTitle({
  className,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Title>) {
  return (
    <SheetPrimitive.Title
      data-slot="sheet-title"
      className={cn("text-foreground font-semibold", className)}
      {...props}
    />
  )
}

function SheetDescription({
  className,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Description>) {
  return (
    <SheetPrimitive.Description
      data-slot="sheet-description"
      className={cn("text-muted-foreground text-sm", className)}
      {...props}
    />
  )
}

export {
  Sheet,
  SheetTrigger,
  SheetClose,
  SheetContent,
  SheetHeader,
  SheetFooter,
  SheetTitle,
  SheetDescription,
}
