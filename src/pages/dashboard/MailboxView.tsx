import { TablePagination } from "@/components/TablePagination";
import { cn } from "@/lib/utils";
import { Panel, PanelGroup, PanelResizeHandle } from "react-resizable-panels";
import { MailboxSidebar } from "./mailbox/components/MailboxSidebar";
import {
  MailboxAlert,
  MailboxLoading,
  MailboxWithoutAccount,
  MailboxWithoutFolders,
  MessageAreaSkeleton,
} from "./mailbox/components/MailboxStates";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { MailboxCard } from "./settings/MailboxCard";
import { MailboxToolbar } from "./mailbox/components/MailboxToolbar";
import { MessageList, MessageListSkeleton } from "./mailbox/MessageList";
import {
  MessageViewer,
  MessageViewerPlaceholder,
} from "./mailbox/MessageViewer";
import { useMailboxViewController } from "./mailbox/useMailboxViewController";

/**
 * El módulo «Correo»: carpetas a la izquierda y cabeceras sincronizadas a la
 * derecha. En el móvil se ve un panel cada vez para que la lista conserve el
 * ancho útil; el botón «Carpetas» vuelve al selector.
 */
export function MailboxView({
  onOpenSettings,
}: {
  onOpenSettings?: () => void;
}) {
  const {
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
  } = useMailboxViewController(onOpenSettings);

  if (account === undefined) {
    return <MailboxLoading />;
  }

  if (account === null) {
    return (
      <>
        <MailboxWithoutAccount onOpenSettings={openConfig} />
        <Sheet open={configOpen} onOpenChange={setConfigOpen}>
          <SheetContent className="w-full overflow-y-auto sm:max-w-2xl">
            <SheetHeader>
              <SheetTitle>Configurar mi buzón</SheetTitle>
              <SheetDescription>
                Conecta tu cuenta personal de correo sin salir del buzón.
              </SheetDescription>
            </SheetHeader>
            <div className="px-4 pb-6 sm:px-6">
              <MailboxCard />
            </div>
          </SheetContent>
        </Sheet>
      </>
    );
  }

  return (
    <div className="flex min-h-[32rem] flex-col overflow-hidden rounded-xl border border-border/70 bg-card shadow-sm lg:h-[calc(100dvh_-_17rem)] lg:max-h-[calc(100dvh_-_11rem)] lg:min-h-[24rem] lg:flex-row">
      <MailboxSidebar
        account={account}
        folders={folders}
        activeFolderId={activeFolderId}
        mobilePane={mobilePane}
        syncing={syncing}
        onSelectFolder={handleSelectFolder}
        onSync={() => void handleSync()}
        onOpenSettings={openConfig}
      />

      <PanelGroup
        direction="horizontal"
        className={cn(
          "min-h-0 min-w-0 flex-1",
          mobilePane === "folders" ? "hidden lg:flex" : "flex",
        )}
      >
        <Panel
          defaultSize={52}
          minSize={30}
          className={cn(
            "min-w-0 flex-col overflow-hidden",
            mobilePane === "messages" ? "flex" : "hidden lg:flex",
          )}
        >
          <section className="flex min-h-0 min-w-0 flex-1 flex-col">
            {activeFolder === null ? (
              folders === undefined ? (
                <MessageAreaSkeleton />
              ) : (
                <MailboxWithoutFolders
                  syncing={syncing}
                  onSync={() => void handleSync()}
                />
              )
            ) : (
              <>
                <MailboxToolbar
                  activeFolder={activeFolder}
                  total={headersResult?.total ?? 0}
                  unread={headersResult?.unread ?? 0}
                  loadingHeaders={headersResult === undefined}
                  sortBy={sortBy}
                  onSortByChange={setSortBy}
                  sortDir={sortDir}
                  onToggleSortDir={() =>
                    setSortDir((prev) => (prev === "desc" ? "asc" : "desc"))
                  }
                  groupByConversation={groupByConversation}
                  onToggleGroupByConversation={() =>
                    setGroupByConversation((prev) => !prev)
                  }
                  tagging={tagging}
                  taggingCount={taggingCount}
                  onAutoTag={() => void handleAutoTag()}
                  search={search}
                  onSearchChange={(value) => {
                    setSearch(value);
                    setSelectedMessage(null);
                  }}
                  searchInputRef={searchInputRef}
                  syncing={syncing}
                  onSync={() => void handleSync()}
                  tagFilter={tagFilter}
                  onTagFilterChange={setTagFilter}
                  unreadOnly={unreadOnly}
                  onToggleUnreadOnly={() => setUnreadOnly((prev) => !prev)}
                  withAttachments={withAttachments}
                  onToggleWithAttachments={() =>
                    setWithAttachments((prev) => !prev)
                  }
                  onBackToFolders={() => setMobilePane("folders")}
                />

                <MailboxAlert
                  account={account}
                  syncing={syncing}
                  onSync={() => void handleSync()}
                  onOpenSettings={openConfig}
                />

                {headersResult === undefined || pageOutOfRange ? (
                  <MessageListSkeleton />
                ) : (
                  <MessageList
                    headers={headersResult.headers}
                    folderName={activeFolder.name}
                    folderRemoteId={activeFolder.remoteId}
                    page={page}
                    search={search}
                    syncing={syncing}
                    selectedMessageId={selectedMessage?.messageId ?? null}
                    onSelectMessage={handleSelectMessage}
                    onSync={() => void handleSync()}
                    onClearSearch={() => {
                      setSearch("");
                      setSelectedMessage(null);
                    }}
                  />
                )}
                {headersResult !== undefined && !pageOutOfRange && (
                  <TablePagination
                    paging={{ ...paging, setPage: handlePageChange }}
                    singular="mensaje"
                    plural="mensajes"
                    detail={
                      search.trim() === ""
                        ? activeFolder.name
                        : `con la búsqueda «${search.trim()}»`
                    }
                  />
                )}
              </>
            )}
          </section>
        </Panel>

        <PanelResizeHandle className="hidden w-1 shrink-0 bg-border/70 transition-colors hover:bg-signal/40 lg:block" />

        <Panel
          defaultSize={48}
          minSize={28}
          className={cn(
            "min-w-0 flex-col overflow-hidden",
            mobilePane === "message" ? "flex" : "hidden lg:flex",
          )}
        >
          {activeSelectedMessage ? (
            <MessageViewer
              key={activeSelectedMessage.messageId}
              header={activeSelectedMessage}
              folderName={activeFolder?.name ?? "Correo"}
              onSelectMessage={handleSelectMessage}
              onClose={handleCloseMessage}
              onOpenSettings={openConfig}
            />
          ) : (
            <MessageViewerPlaceholder />
          )}
        </Panel>
      </PanelGroup>

      <Sheet open={configOpen} onOpenChange={setConfigOpen}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-2xl">
          <SheetHeader>
            <SheetTitle>Configurar mi buzón</SheetTitle>
            <SheetDescription>
              Ajusta tu cuenta personal, carpetas y reglas automáticas sin salir
              de Correo.
            </SheetDescription>
          </SheetHeader>
          <div className="px-4 pb-6 sm:px-6">
            <MailboxCard />
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
