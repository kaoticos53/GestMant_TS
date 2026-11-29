import type { ComponentPropsWithoutRef } from "react";
import { cn } from "@/lib/utils";

export type DetailTitleButtonProps = ComponentPropsWithoutRef<"button">;

/**
 * Botón accesible con estética de título clicable para abrir el panel lateral
 * de detalle de una ficha desde tablas y tarjetas.
 */
export function DetailTitleButton({
  type = "button",
  className,
  children,
  ...props
}: DetailTitleButtonProps) {
  return (
    <button
      type={type}
      className={cn(
        "block max-w-full cursor-pointer truncate rounded-xs text-left font-medium transition-colors hover:text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
}
