import { api } from "@/convex/_generated/api";
import { downloadFileFromUrl } from "@/lib/downloadFile";
import type { MailTagId } from "@/lib/mailClient/tagging";
import { getErrorMessage } from "@/lib/workshop";
import { useAction, useMutation, useQuery } from "convex/react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import type { MailboxHeader } from "./types";

export type OpenedMessage = (typeof api.mailBody.open)["_returnType"];
export type OpenedAttachment = OpenedMessage["attachments"][number];
export type ViewMode = "html" | "text";

export function attachmentName(attachment: OpenedAttachment): string {
  return attachment.filename?.trim() || "Adjunto sin nombre";
}

/**
 * Controlador de apertura, reintento, descarga de adjuntos y etiquetado IA
 * de un mensaje del buzón.
 */
export function useMessageViewerController(header: MailboxHeader) {
  const openMessage = useAction(api.mailBody.open);
  const downloadAttachment = useAction(api.mailAttachments.download);
  const setMessageTags = useMutation(api.mailTagging.setMessageTags);
  const analyzeWithBody = useAction(
    api.mailTaggingActions.analyzeMessageWithBody,
  );
  const threadMessages = useQuery(
    api.mailHeaders.listThread,
    header.threadCount > 1 && header.conversationId
      ? {
          conversationId: header.conversationId,
          folderRemoteId: header.folderRemoteId,
        }
      : "skip",
  );

  const [opened, setOpened] = useState<OpenedMessage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [mode, setMode] = useState<ViewMode>("html");
  const [downloading, setDownloading] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const [analyzingTags, setAnalyzingTags] = useState(false);

  const currentTags = (header.tags ?? []) as MailTagId[];

  const handleToggleTag = async (tagId: MailTagId) => {
    const next = currentTags.includes(tagId)
      ? currentTags.filter((t) => t !== tagId)
      : [...currentTags, tagId].slice(0, 3);
    try {
      await setMessageTags({ messageId: header.messageId, tags: next });
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  const handleAnalyzeWithBody = async () => {
    setAnalyzingTags(true);
    try {
      const res = await analyzeWithBody({ messageId: header.messageId });
      toast.success(`Etiquetado con cuerpo: ${res.reason}`);
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setAnalyzingTags(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    void openMessage({ messageId: header.messageId })
      .then((result) => {
        if (cancelled) return;
        setOpened(result);
        setMode(result.html === null ? "text" : "html");
      })
      .catch((reason: unknown) => {
        if (!cancelled) setError(getErrorMessage(reason));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [header.messageId, openMessage, attempt]);

  const handleRetry = () => {
    setOpened(null);
    setError(null);
    setLoading(true);
    setAttempt((value) => value + 1);
  };

  const handleDownload = async (attachment: OpenedAttachment) => {
    setDownloading(attachment.id);
    try {
      const result = await downloadAttachment({ attachmentId: attachment.id });
      await downloadFileFromUrl(
        result.url,
        result.filename ?? attachmentName(attachment),
      );
    } catch (reason) {
      toast.error(getErrorMessage(reason));
    } finally {
      setDownloading(null);
    }
  };

  const downloadable =
    opened?.attachments.filter((attachment) => attachment.filename !== null) ??
    [];

  return {
    threadMessages,
    opened,
    loading,
    error,
    mode,
    setMode,
    downloading,
    sharing,
    setSharing,
    analyzingTags,
    currentTags,
    downloadable,
    handleToggleTag,
    handleAnalyzeWithBody,
    handleRetry,
    handleDownload,
  };
}
