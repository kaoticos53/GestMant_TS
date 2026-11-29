import { useKeyboardShortcuts } from "@/hooks/use-keyboard-shortcuts";
import { isActiveJobStatus } from "@/lib/backgroundJobs";
import {
  type MailSortDirection,
  type MailSortField,
} from "@/lib/mailClient/listView";
import { type MailTagId } from "@/lib/mailClient/tagging";
import { pageWindow } from "@/lib/pagination";
import { getErrorMessage } from "@/lib/workshop";
import { api } from "@/convex/_generated/api";
import { useMutation, useQuery } from "convex/react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import type { MobilePane } from "./components/MailboxSidebar";
import { MAILBOX_PAGE_SIZE } from "./helpers";
import type { MailboxFolder, MailboxHeader } from "./types";

interface PageState {
  /** Carpeta + búsqueda a la que pertenece la página. */
  key: string;
  page: number;
}

/**
 * Controlador de estado, consultas, paginación y atajos de teclado para `MailboxView`.
 */
export function useMailboxViewController(onOpenSettings?: () => void) {
  const account = useQuery(api.mailAccounts.account);
  const folders = useQuery(api.mailAccounts.folders, {});
  const jobs = useQuery(api.backgroundJobs.listMine, {}) ?? [];
  const startSyncNow = useMutation(api.mailSync.startSyncNow);
  const startAutoTagFolder = useMutation(api.mailTagging.startAutoTagFolder);

  const [configOpen, setConfigOpen] = useState(false);
  const openConfig = () => {
    setConfigOpen(true);
    onOpenSettings?.();
  };

  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [tagFilter, setTagFilter] = useState<MailTagId | "all">("all");
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [withAttachments, setWithAttachments] = useState(false);
  const [sortBy, setSortBy] = useState<MailSortField>("date");
  const [sortDir, setSortDir] = useState<MailSortDirection>("desc");
  const [groupByConversation, setGroupByConversation] = useState(false);
  const [mobilePane, setMobilePane] = useState<MobilePane>("messages");
  const [selectedMessage, setSelectedMessage] = useState<MailboxHeader | null>(
    null,
  );
  const [startingSync, setStartingSync] = useState(false);
  const [startingTag, setStartingTag] = useState(false);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const activeSyncJob = jobs.find(
    (j) => j.type === "mail_sync" && isActiveJobStatus(j.status),
  );
  const activeTagJob = jobs.find(
    (j) => j.type === "mail_auto_tag" && isActiveJobStatus(j.status),
  );
  const syncing = startingSync || Boolean(activeSyncJob);
  const tagging = startingTag || Boolean(activeTagJob);
  const taggingCount = activeTagJob?.processed ?? 0;
  const [pageState, setPageState] = useState<PageState>({
    key: "",
    page: 1,
  });

  useEffect(() => {
    const next = search.trim();
    const timer = window.setTimeout(
      () => {
        setDebouncedSearch(next);
      },
      next ? 200 : 0,
    );
    return () => window.clearTimeout(timer);
  }, [search]);

  const effectiveSearch = search.trim() ? debouncedSearch : "";

  const activeFolder =
    folders?.find((folder) => folder.remoteId === selectedFolderId) ??
    folders?.[0] ??
    null;
  const activeFolderId = activeFolder?.remoteId ?? null;
  const pageKey = `${activeFolderId ?? "sin-carpeta"}|${effectiveSearch}|${tagFilter}|${sortBy}|${sortDir}|${groupByConversation}|${unreadOnly}|${withAttachments}`;

  let page = pageState.page;
  if (pageState.key !== pageKey) {
    page = 1;
    setPageState({ key: pageKey, page: 1 });
  }

  const headersResult = useQuery(
    api.mailHeaders.list,
    activeFolderId
      ? {
          folderRemoteId: activeFolderId,
          search: effectiveSearch || undefined,
          tag: tagFilter === "all" ? undefined : tagFilter,
          sortBy,
          sortDir,
          groupByConversation,
          unreadOnly: unreadOnly || undefined,
          withAttachments: withAttachments || undefined,
          limit: MAILBOX_PAGE_SIZE,
          offset: (page - 1) * MAILBOX_PAGE_SIZE,
        }
      : "skip",
  );
  const paging = pageWindow(headersResult?.total ?? 0, page, MAILBOX_PAGE_SIZE);

  const pageOutOfRange = headersResult !== undefined && paging.page !== page;
  if (pageOutOfRange) {
    page = paging.page;
    setPageState({ key: pageKey, page });
  }

  const handlePageChange = (nextPage: number) => {
    setSelectedMessage(null);
    setPageState({ key: pageKey, page: nextPage });
  };

  const handleSelectFolder = (folder: MailboxFolder) => {
    setSelectedFolderId(folder.remoteId);
    setSearch("");
    setTagFilter("all");
    setUnreadOnly(false);
    setWithAttachments(false);
    setSelectedMessage(null);
    setMobilePane("messages");
  };

  const handleSelectMessage = (header: MailboxHeader) => {
    setSelectedMessage(header);
    setMobilePane("message");
  };

  const handleCloseMessage = () => {
    setSelectedMessage(null);
    setMobilePane("messages");
  };

  const handleAutoTag = async () => {
    if (!activeFolderId) return;
    setStartingTag(true);
    try {
      const res = await startAutoTagFolder({ folderRemoteId: activeFolderId });
      toast.info(
        res.reused
          ? "Ya hay un autoetiquetado en curso en segundo plano."
          : "Autoetiquetado iniciado en segundo plano. Puedes cambiar de menú sin perder el progreso.",
      );
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setStartingTag(false);
    }
  };

  const handleSync = async () => {
    setStartingSync(true);
    try {
      const res = await startSyncNow({});
      toast.info(
        res.reused
          ? "Ya hay una sincronización en curso en segundo plano."
          : "Sincronización iniciada en segundo plano.",
      );
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setStartingSync(false);
    }
  };

  const visibleHeaders = headersResult?.headers ?? [];

  useKeyboardShortcuts({
    active: Boolean(account && activeFolder),
    shortcuts: [
      {
        key: "/",
        onTrigger: () => {
          searchInputRef.current?.focus();
        },
      },
      {
        key: "j",
        onTrigger: () => {
          if (visibleHeaders.length === 0) return;
          const idx = selectedMessage
            ? visibleHeaders.findIndex(
                (h) => h.messageId === selectedMessage.messageId,
              )
            : -1;
          const nextIdx =
            idx < 0 ? 0 : Math.min(idx + 1, visibleHeaders.length - 1);
          handleSelectMessage(visibleHeaders[nextIdx]);
        },
      },
      {
        key: "k",
        onTrigger: () => {
          if (visibleHeaders.length === 0) return;
          const idx = selectedMessage
            ? visibleHeaders.findIndex(
                (h) => h.messageId === selectedMessage.messageId,
              )
            : -1;
          const prevIdx = idx < 0 ? 0 : Math.max(idx - 1, 0);
          handleSelectMessage(visibleHeaders[prevIdx]);
        },
      },
      {
        key: "Escape",
        allowInEditable: true,
        onTrigger: () => {
          if (selectedMessage) {
            handleCloseMessage();
            return;
          }
          if (document.activeElement === searchInputRef.current) {
            if (search !== "") {
              setSearch("");
            } else {
              searchInputRef.current?.blur();
            }
          }
        },
      },
    ],
  });

  const activeSelectedMessage = selectedMessage
    ? (headersResult?.headers.find(
        (h) => h.messageId === selectedMessage.messageId,
      ) ?? selectedMessage)
    : null;

  return {
    account,
    folders,
    configOpen,
    setConfigOpen,
    openConfig,
    search,
    setSearch,
    tagFilter,
    setTagFilter,
    unreadOnly,
    setUnreadOnly,
    withAttachments,
    setWithAttachments,
    sortBy,
    setSortBy,
    sortDir,
    setSortDir,
    groupByConversation,
    setGroupByConversation,
    mobilePane,
    setMobilePane,
    selectedMessage,
    setSelectedMessage,
    searchInputRef,
    syncing,
    tagging,
    taggingCount,
    activeFolder,
    activeFolderId,
    headersResult,
    page,
    paging,
    pageOutOfRange,
    handlePageChange,
    handleSelectFolder,
    handleSelectMessage,
    handleCloseMessage,
    handleAutoTag,
    handleSync,
    activeSelectedMessage,
  };
}
