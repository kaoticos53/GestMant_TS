import { InlineNotice } from "@/components/InlineNotice";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RESTORE_CONFIRM_WORD } from "@/lib/backup";
import { MIN_BACKUP_PASSPHRASE } from "@/lib/backupFile";
import { formatDateTime, formatFileSize } from "@/lib/workshop";
import { Download, Loader2, Undo2, Upload } from "lucide-react";
import { useWorkshopBackupController } from "../hooks/useWorkshopBackupController";
import { MergeConflictPreview } from "./MergeConflictPreview";
import { MergeTableSelector } from "./MergeTableSelector";

const RESTORE_PHASE_LABELS: Record<string, string> = {
  saving: "Guardando la foto previa…",
  clearing: "Vaciando el taller…",
  inserting: "Insertando registros…",
  preparing: "Comprobando la copia…",
};

function restorePhaseLabel(phase: string | undefined): string {
  return (phase ? RESTORE_PHASE_LABELS[phase] : undefined) ?? "Restaurando la copia…";
}

function RestoreProgress({
  processedRecords,
  totalRecords,
}: {
  processedRecords: number;
  totalRecords: number;
}) {
  if (totalRecords <= 0) return null;
  const percent = Math.min(
    100,
    Math.max(0, Math.round((processedRecords / totalRecords) * 100)),
  );
  return (
    <div className="space-y-1">
      <div
        className="h-1.5 overflow-hidden rounded-full bg-muted"
        role="progressbar"
        aria-label="Progreso de la restauración"
        aria-valuemin={0}
        aria-valuemax={totalRecords}
        aria-valuenow={Math.min(totalRecords, Math.max(0, processedRecords))}
      >
        <div
          className="h-full rounded-full bg-primary transition-all"
          style={{ width: `${percent}%` }}
        />
      </div>
      <p className="text-muted-foreground">
        {processedRecords} de {totalRecords} registros
      </p>
    </div>
  );
}

export function WorkshopBackupSection() {
  const {
    status,
    fileInputRef,
    exporting,
    restoring,
    pendingSummary,
    pendingBytes,
    confirmPhrase,
    setConfirmPhrase,
    exportOpen,
    setExportOpen,
    exportPassphrase,
    setExportPassphrase,
    exportRepeat,
    setExportRepeat,
    unlockOpen,
    unlockPassphrase,
    setUnlockPassphrase,
    unlocking,
    undoOpen,
    setUndoOpen,
    undoing,
    canConfirm,
    restoreActive,
    restoreSeconds,
    restoreLevel,
    resetPending,
    closeExport,
    closeUnlock,
    handleExportConfirm,
    handleFileSelected,
    handleUnlock,
    handleConfirmRestore,
    handleUndo,
    restoreMode,
    setRestoreMode,
    mergePreset,
    selectedTables,
    unlinkedOptional,
    mergePlan,
    analyzingMerge,
    mergeDecisions,
    selectMergePreset,
    toggleMergeTable,
    setMergeItemDecision,
    handleAnalyzeMerge,
  } = useWorkshopBackupController();

  return (
    <div className="mt-5 border-t border-border/70 pt-5">
      <div className="space-y-1">
        <h3 className="text-sm font-semibold">
          Copia de seguridad y restauración
        </h3>
        <p className="text-xs text-muted-foreground">
          Descarga una copia completa, comprimida y cifrada con una frase de
          paso, o restaura desde un archivo anterior (sin alterar usuarios ni el
          registro de seguridad). También se aceptan copias antiguas en JSON.
        </p>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="outline"
          disabled={exporting || restoreActive}
          onClick={() => setExportOpen(true)}
        >
          <Download className="mr-2 size-4" />
          Descargar copia cifrada (.json)
        </Button>

        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          className="hidden"
          onChange={(e) => void handleFileSelected(e.target.files?.[0])}
        />
        <Button
          type="button"
          variant="outline"
          disabled={exporting || restoreActive}
          onClick={() => fileInputRef.current?.click()}
        >
          <Upload className="mr-2 size-4" />
          Restaurar desde archivo...
        </Button>
      </div>

      {status?.active && status.phase !== "completed" && !pendingSummary && (
        <div className="mt-3 space-y-2 rounded-lg border border-border bg-muted/30 p-3 text-xs">
          <div className="flex items-center gap-2 font-medium">
            <Loader2 className="size-4 animate-spin" />
            <span>{restorePhaseLabel(status.phase)}</span>
          </div>
          <RestoreProgress
            processedRecords={status.processedRecords}
            totalRecords={status.totalRecords}
          />
          <p className="text-muted-foreground">
            No cierres la pestaña hasta que termine.
          </p>
        </div>
      )}

      {status?.phase === "interrupted" && !status.active && (
        <div className="mt-3">
          <InlineNotice tone="warning">
            <span>
              La última restauración quedó interrumpida. La recuperación
              automática devolverá el taller al estado anterior.
            </span>
          </InlineNotice>
        </div>
      )}

      {status?.undoAvailable && !status.active && status.undoUntil !== null && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-muted/30 p-3 text-xs">
          <div className="space-y-0.5">
            <p className="font-medium">Restauración completada</p>
            <p className="text-muted-foreground">
              Puedes deshacerla hasta {formatDateTime(status.undoUntil)}.
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={undoing}
            onClick={() => setUndoOpen(true)}
          >
            <Undo2 className="mr-2 size-4" />
            Deshacer restauración
          </Button>
        </div>
      )}

      <Dialog
        open={exportOpen}
        onOpenChange={(open) => {
          if (!open) closeExport();
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Proteger la copia de seguridad</DialogTitle>
            <DialogDescription>
              La copia se comprimirá y cifrará con esta frase. No se guarda en
              el taller: sin ella no se puede volver a restaurar.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 text-xs">
            <div className="space-y-1.5">
              <Label htmlFor="export-backup-passphrase">
                Frase de la copia
              </Label>
              <Input
                id="export-backup-passphrase"
                type="password"
                autoComplete="new-password"
                value={exportPassphrase}
                onChange={(e) => setExportPassphrase(e.target.value)}
                disabled={exporting}
              />
              <p className="text-muted-foreground">
                Al menos {MIN_BACKUP_PASSPHRASE} caracteres. Guárdala en un
                sitio seguro.
              </p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="export-backup-passphrase-repeat">
                Repite la frase
              </Label>
              <Input
                id="export-backup-passphrase-repeat"
                type="password"
                autoComplete="new-password"
                value={exportRepeat}
                onChange={(e) => setExportRepeat(e.target.value)}
                disabled={exporting}
              />
              {exportRepeat.length > 0 && exportRepeat !== exportPassphrase && (
                <p className="text-destructive">Las dos frases no coinciden.</p>
              )}
            </div>
            {exporting && (
              <InlineNotice tone="info">
                <span>Validando y preparando la copia…</span>
              </InlineNotice>
            )}
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={exporting}
              onClick={closeExport}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={
                exporting ||
                exportPassphrase.length < MIN_BACKUP_PASSPHRASE ||
                exportPassphrase !== exportRepeat
              }
              onClick={() => void handleExportConfirm()}
            >
              {exporting && <Loader2 className="mr-2 size-4 animate-spin" />}
              Descargar copia cifrada
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={unlockOpen}
        onOpenChange={(open) => {
          if (!open) closeUnlock();
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Abrir copia protegida</DialogTitle>
            <DialogDescription>
              Escribe la frase con la que se cifró este archivo. Sin ella no se
              puede leer ni restaurar.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-1.5 text-xs">
            <Label htmlFor="unlock-backup-passphrase">Frase de la copia</Label>
            <Input
              id="unlock-backup-passphrase"
              type="password"
              autoComplete="current-password"
              value={unlockPassphrase}
              onChange={(e) => setUnlockPassphrase(e.target.value)}
              disabled={unlocking}
            />
            {unlocking && (
              <InlineNotice tone="info">
                <span>Comprobando la firma y descifrando…</span>
              </InlineNotice>
            )}
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={unlocking}
              onClick={closeUnlock}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={
                unlocking || unlockPassphrase.length < MIN_BACKUP_PASSPHRASE
              }
              onClick={() => void handleUnlock()}
            >
              {unlocking && <Loader2 className="mr-2 size-4 animate-spin" />}
              Abrir copia
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={undoOpen}
        onOpenChange={(open) => {
          if (!open && !undoing) setUndoOpen(false);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Deshacer la última restauración</DialogTitle>
            <DialogDescription>
              El taller volverá al estado que tenía justo antes de restaurar la
              copia. Los cambios hechos desde entonces se perderán.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={undoing}
              onClick={() => setUndoOpen(false)}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={undoing}
              onClick={() => void handleUndo()}
            >
              {undoing && <Loader2 className="mr-2 size-4 animate-spin" />}
              Deshacer restauración
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {pendingSummary && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open && !restoreActive) {
              resetPending();
            }
          }}
        >
          <DialogContent
            className={
              restoreMode === "merge"
                ? "sm:max-w-2xl max-h-[90vh] overflow-y-auto"
                : "sm:max-w-md"
            }
          >
            <DialogHeader>
              <DialogTitle>
                {restoreMode === "merge"
                  ? "Fusionar copia con el taller actual"
                  : "Confirmar restauración de copia"}
              </DialogTitle>
              <DialogDescription>
                {restoreMode === "merge"
                  ? "Elige qué tablas importar y revisa los emparejamientos o colisiones antes de fusionar."
                  : "Se reemplazarán los datos operativos actuales del taller por el contenido de esta copia de seguridad."}
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant={restoreMode === "replace" ? "default" : "outline"}
                  disabled={restoreActive || analyzingMerge}
                  onClick={() => setRestoreMode("replace")}
                >
                  Reemplazar todo
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={restoreMode === "merge" ? "default" : "outline"}
                  disabled={restoreActive || analyzingMerge}
                  onClick={() => setRestoreMode("merge")}
                >
                  Fusionar (Merge)
                </Button>
              </div>

              <div className="rounded-lg border bg-muted/30 p-3 space-y-1">
                <p className="font-medium">
                  {pendingSummary.totalRecords} registros detectados
                  {pendingSummary.fileCount
                    ? ` · ${pendingSummary.fileCount} archivos`
                    : ""}
                  {pendingBytes > 0 && ` · ${formatFileSize(pendingBytes)}`}
                </p>
                <p className="text-muted-foreground">
                  Exportada por {pendingSummary.exportedBy} el{" "}
                  {formatDateTime(pendingSummary.exportedAt)}
                </p>
              </div>

              {restoreMode === "merge" && (
                <div className="space-y-3">
                  <MergeTableSelector
                    preset={mergePreset}
                    selectedTables={selectedTables}
                    unlinkedOptional={unlinkedOptional}
                    tableCounts={pendingSummary.tableCounts}
                    analyzing={analyzingMerge}
                    disabled={restoreActive}
                    onSelectPreset={selectMergePreset}
                    onToggleTable={toggleMergeTable}
                    onAnalyze={() => void handleAnalyzeMerge()}
                  />
                  {mergePlan && (
                    <MergeConflictPreview
                      plan={mergePlan}
                      decisions={mergeDecisions}
                      disabled={restoreActive}
                      onChangeDecision={setMergeItemDecision}
                    />
                  )}
                </div>
              )}

              {restoreActive ? (
                <div className="space-y-2">
                  <InlineNotice tone="info">
                    <span>
                      {restoring
                        ? "Restaurando la copia…"
                        : "Hay una restauración en marcha en el taller."}{" "}
                      {status?.active
                        ? restorePhaseLabel(status.phase)
                        : "Comprobando la copia…"}{" "}
                      No cierres la pestaña; puede tardar unos {restoreSeconds}{" "}
                      s.
                    </span>
                  </InlineNotice>
                  {status && (
                    <RestoreProgress
                      processedRecords={status.processedRecords}
                      totalRecords={status.totalRecords}
                    />
                  )}
                </div>
              ) : restoreLevel === "normal" ? (
                <p className="text-muted-foreground">
                  Restauración estimada: unos {restoreSeconds} s.
                </p>
              ) : (
                <InlineNotice
                  tone="warning"
                  className={
                    restoreLevel === "very-slow" ? "font-medium" : undefined
                  }
                >
                  <span>
                    {restoreLevel === "very-slow"
                      ? "Copia grande"
                      : "Copia voluminosa"}
                    : restaurarla tardará unos {restoreSeconds} s
                    {restoreLevel === "very-slow" ? " o más" : ""}. No cierres
                    la pestaña hasta que termine.
                  </span>
                </InlineNotice>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="restore-confirm-input">
                  Escribe <code>{RESTORE_CONFIRM_WORD}</code> para continuar
                </Label>
                <Input
                  id="restore-confirm-input"
                  value={confirmPhrase}
                  onChange={(e) => setConfirmPhrase(e.target.value)}
                  placeholder={RESTORE_CONFIRM_WORD}
                  disabled={restoreActive}
                />
              </div>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                disabled={restoreActive}
                onClick={resetPending}
              >
                Cancelar
              </Button>
              <Button
                type="button"
                variant="destructive"
                disabled={!canConfirm || restoreActive}
                onClick={() => void handleConfirmRestore()}
              >
                {restoreActive && (
                  <Loader2 className="mr-2 size-4 animate-spin" />
                )}
                {restoreMode === "merge"
                  ? "Fusionar selección"
                  : "Restaurar copia"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
