import { cn } from "@/lib/utils";
import type { Editor } from "@tiptap/react";
import {
  Bold,
  Image as ImageIcon,
  Italic,
  List,
  ListOrdered,
  Loader2,
  Maximize2,
  Quote,
  Redo2,
  Strikethrough,
  Underline,
  Undo2,
} from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "../ui/button";

export interface RichTextToolbarProps {
  editor: Editor | null;
  disabled: boolean;
  ready: boolean;
  uploadingImage: boolean;
  isActive: (name: string) => boolean;
  canRun: (command: "undo" | "redo") => boolean;
  onPickImage: () => void;
  onExpand?: () => void;
}

export function RichTextToolbar({
  editor,
  disabled,
  ready,
  uploadingImage,
  isActive,
  canRun,
  onPickImage,
  onExpand,
}: RichTextToolbarProps) {
  const tool = (
    label: string,
    active: boolean,
    onClick: () => void,
    icon: ReactNode,
    extraDisabled = false,
    toggleable = true,
  ) => (
    <Button
      key={label}
      type="button"
      variant="ghost"
      size="icon"
      className={cn("size-8", active && "bg-muted text-foreground")}
      aria-label={label}
      aria-pressed={toggleable ? active : undefined}
      title={label}
      disabled={disabled || extraDisabled}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
    >
      {icon}
    </Button>
  );

  return (
    <div className="flex flex-wrap items-center gap-0.5 border-b border-border/60 px-1 py-1">
      {tool(
        "Negrita",
        isActive("bold"),
        () => editor?.chain().focus().toggleBold().run(),
        <Bold className="size-3.5" />,
      )}
      {tool(
        "Cursiva",
        isActive("italic"),
        () => editor?.chain().focus().toggleItalic().run(),
        <Italic className="size-3.5" />,
      )}
      {tool(
        "Subrayado",
        isActive("underline"),
        () => editor?.chain().focus().toggleUnderline().run(),
        <Underline className="size-3.5" />,
      )}
      {tool(
        "Tachado",
        isActive("strike"),
        () => editor?.chain().focus().toggleStrike().run(),
        <Strikethrough className="size-3.5" />,
      )}
      <span className="mx-1 h-4 w-px bg-border" aria-hidden="true" />
      {tool(
        "Lista",
        isActive("bulletList"),
        () => editor?.chain().focus().toggleBulletList().run(),
        <List className="size-3.5" />,
      )}
      {tool(
        "Lista numerada",
        isActive("orderedList"),
        () => editor?.chain().focus().toggleOrderedList().run(),
        <ListOrdered className="size-3.5" />,
      )}
      {tool(
        "Cita",
        isActive("blockquote"),
        () => editor?.chain().focus().toggleBlockquote().run(),
        <Quote className="size-3.5" />,
      )}
      <span className="mx-1 h-4 w-px bg-border" aria-hidden="true" />
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="size-8"
        aria-label={uploadingImage ? "Subiendo la imagen…" : "Insertar imagen"}
        title="Insertar imagen"
        disabled={disabled || !ready || uploadingImage}
        onMouseDown={(event) => event.preventDefault()}
        onClick={onPickImage}
      >
        {uploadingImage ? (
          <Loader2 className="size-3.5 animate-spin" />
        ) : (
          <ImageIcon className="size-3.5" />
        )}
      </Button>
      <span className="mx-1 h-4 w-px bg-border" aria-hidden="true" />
      {tool(
        "Deshacer",
        false,
        () => editor?.chain().focus().undo().run(),
        <Undo2 className="size-3.5" />,
        !canRun("undo"),
        false,
      )}
      {tool(
        "Rehacer",
        false,
        () => editor?.chain().focus().redo().run(),
        <Redo2 className="size-3.5" />,
        !canRun("redo"),
        false,
      )}
      {onExpand && (
        <>
          <span className="mx-1 h-4 w-px bg-border" aria-hidden="true" />
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="ml-auto size-8"
            aria-label="Escribir en grande"
            title="Escribir en grande"
            onMouseDown={(event) => event.preventDefault()}
            onClick={onExpand}
          >
            <Maximize2 className="size-3.5" />
          </Button>
        </>
      )}
    </div>
  );
}
