import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import {
  BACKUP_UNDO_WINDOW_MS,
  RESTORE_CONFIRM_WORD,
  backupManifest,
  decodeBackupFile,
  encodeBackupFile,
  estimateRestoreSeconds,
  parseWorkshopBackup,
  restoreSizeLevel,
  type BackupFile,
  type BackupSummary,
  type WorkshopBackupPayload,
} from "@/lib/backup";
import {
  MIN_BACKUP_PASSPHRASE,
  isProtectedBackup,
  protectBackup,
  unlockBackup,
} from "@/lib/backupFile";
import { getErrorMessage } from "@/lib/workshop";
import { useAction, useMutation, useQuery } from "convex/react";
import { useRef, useState } from "react";
import { toast } from "sonner";

function downloadBackupFile(raw: string, exportedAt: number) {
  const blob = new Blob([raw], {
    type: "application/json;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  const dateStr = new Date(exportedAt).toISOString().slice(0, 10);
  anchor.href = url;
  anchor.download = `pulso-taller-backup-${dateStr}.json`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

/**
 * Controlador para exportación cifrada, desbloqueo, restauración y reversión
 * de copias de seguridad del taller.
 */
export function useWorkshopBackupController() {
  const exportBackup = useAction(api.workshopBackup.exportBackup);
  const restoreBackup = useAction(api.workshopBackup.restoreBackup);
  const undoRestore = useAction(api.workshopBackup.undoRestore);
  const generateBackupUploadUrl = useMutation(
    api.workshopBackup.generateBackupUploadUrl,
  );
  const status = useQuery(api.workshopBackup.getRestoreStatus);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  // El botón ya se deshabilita al empezar, pero el pestillo evita que dos
  // pulsaciones seguidas —antes de que React repinte— lancen dos restauraciones.
  const restoreInFlight = useRef(false);
  const [exporting, setExporting] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [pendingRawJson, setPendingRawJson] = useState<string | null>(null);
  const [pendingSummary, setPendingSummary] = useState<BackupSummary | null>(
    null,
  );
  const [pendingBytes, setPendingBytes] = useState(0);
  const [confirmPhrase, setConfirmPhrase] = useState("");
  const [exportOpen, setExportOpen] = useState(false);
  const [exportPassphrase, setExportPassphrase] = useState("");
  const [exportRepeat, setExportRepeat] = useState("");
  const [protectedRaw, setProtectedRaw] = useState<string | null>(null);
  const [protectedBytes, setProtectedBytes] = useState(0);
  const [unlockOpen, setUnlockOpen] = useState(false);
  const [unlockPassphrase, setUnlockPassphrase] = useState("");
  const [unlocking, setUnlocking] = useState(false);
  const [undoOpen, setUndoOpen] = useState(false);
  const [undoing, setUndoing] = useState(false);

  const resetPending = () => {
    setPendingRawJson(null);
    setPendingSummary(null);
    setPendingBytes(0);
    setConfirmPhrase("");
  };

  const closeExport = () => {
    if (exporting) return;
    setExportOpen(false);
    setExportPassphrase("");
    setExportRepeat("");
  };

  const closeUnlock = () => {
    if (unlocking) return;
    setUnlockOpen(false);
    setProtectedRaw(null);
    setProtectedBytes(0);
    setUnlockPassphrase("");
  };

  const handleExportConfirm = async () => {
    if (exporting) return;
    if (exportPassphrase.length < MIN_BACKUP_PASSPHRASE) {
      toast.error(
        `La frase de la copia debe tener al menos ${MIN_BACKUP_PASSPHRASE} caracteres.`,
      );
      return;
    }
    if (exportPassphrase !== exportRepeat) {
      toast.error("Las dos frases de la copia no coinciden.");
      return;
    }
    setExporting(true);
    try {
      const result = await exportBackup({ fileMode: "urls" });
      let rawJson = result.rawJson;
      if (result.fileDescriptors && result.fileDescriptors.length > 0) {
        const files: BackupFile[] = [];
        for (const descriptor of result.fileDescriptors) {
          const response = await fetch(descriptor.url);
          if (!response.ok) {
            throw new Error(
              "No se pudo descargar uno de los archivos adjuntos para la copia.",
            );
          }
          const bytes = new Uint8Array(await response.arrayBuffer());
          files.push({
            storageId: descriptor.storageId,
            contentType:
              response.headers.get("Content-Type") || descriptor.contentType,
            size: bytes.byteLength,
            data: encodeBackupFile(bytes),
          });
        }
        const payload = JSON.parse(rawJson) as WorkshopBackupPayload;
        payload.files = files;
        payload.manifest = backupManifest(payload.tables, files);
        rawJson = JSON.stringify(payload);
      }
      const protectedText = await protectBackup(rawJson, exportPassphrase);
      downloadBackupFile(protectedText, result.summary.exportedAt);
      toast.success(
        `Copia cifrada y comprimida descargada (${result.summary.totalRecords} registros${
          result.summary.fileCount
            ? ` · ${result.summary.fileCount} archivos`
            : ""
        })`,
      );
      setExportOpen(false);
      setExportPassphrase("");
      setExportRepeat("");
    } catch (error) {
      console.error("[backup] Error al leer el archivo:", error);
      toast.error(getErrorMessage(error));
    } finally {
      setExporting(false);
    }
  };

  const handleFileSelected = async (file: File | undefined) => {
    if (!file) return;
    try {
      const raw = await file.text();
      resetPending();
      if (isProtectedBackup(raw)) {
        setProtectedRaw(raw);
        setProtectedBytes(file.size);
        setUnlockPassphrase("");
        setUnlockOpen(true);
        return;
      }
      const parsed = parseWorkshopBackup(raw);
      if (!parsed.ok) {
        toast.error(parsed.error);
        return;
      }
      setPendingRawJson(raw);
      setPendingSummary(parsed.summary);
      setPendingBytes(file.size);
      if (parsed.migratedFrom !== undefined) {
        toast.info(
          `Copia de la versión ${parsed.migratedFrom} adaptada al formato actual.`,
        );
      }
    } catch (error) {
      console.error("[backup] Error al leer el archivo:", error);
      toast.error(getErrorMessage(error));
    } finally {
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  };

  const handleUnlock = async () => {
    if (unlocking || !protectedRaw) return;
    setUnlocking(true);
    try {
      const raw = await unlockBackup(protectedRaw, unlockPassphrase);
      const parsed = parseWorkshopBackup(raw);
      if (!parsed.ok) {
        toast.error(parsed.error);
        return;
      }
      setPendingRawJson(raw);
      setPendingSummary(parsed.summary);
      setPendingBytes(protectedBytes);
      setConfirmPhrase("");
      setUnlockOpen(false);
      setProtectedRaw(null);
      setProtectedBytes(0);
      setUnlockPassphrase("");
      if (parsed.migratedFrom !== undefined) {
        toast.info(
          `Copia de la versión ${parsed.migratedFrom} adaptada al formato actual.`,
        );
      }
    } catch (error) {
      console.error("[backup] Error al leer el archivo:", error);
      toast.error(getErrorMessage(error));
    } finally {
      setUnlocking(false);
    }
  };

  const handleConfirmRestore = async () => {
    if (restoreInFlight.current) return;
    if (!pendingRawJson || confirmPhrase.trim() !== RESTORE_CONFIRM_WORD) {
      return;
    }
    restoreInFlight.current = true;
    setRestoring(true);
    try {
      let rawJsonToSend = pendingRawJson;
      let preUploadedFiles:
        | Array<{ oldStorageId: string; newStorageId: Id<"_storage"> }>
        | undefined;

      // Si la copia incluye archivos binarios en base64, los subimos primero
      // desde el navegador para no agotar los 64 MB de heap de la acción V8.
      if (pendingSummary?.fileCount && pendingSummary.fileCount > 0) {
        const parsed = parseWorkshopBackup(pendingRawJson);
        if (parsed.ok && parsed.backup.files && parsed.backup.files.length > 0) {
          const uploaded: Array<{
            oldStorageId: string;
            newStorageId: Id<"_storage">;
          }> = [];
          for (const file of parsed.backup.files) {
            const uploadUrl = await generateBackupUploadUrl({});
            const response = await fetch(uploadUrl, {
              method: "POST",
              headers: {
                "Content-Type": file.contentType || "application/octet-stream",
              },
              body: decodeBackupFile(file.data),
            });
            if (!response.ok) {
              throw new Error(
                "No se pudo subir uno de los archivos adjuntos de la copia.",
              );
            }
            const { storageId } = (await response.json()) as {
              storageId: Id<"_storage">;
            };
            uploaded.push({
              oldStorageId: file.storageId,
              newStorageId: storageId,
            });
          }
          preUploadedFiles = uploaded;
          const { files: _removedFiles, ...restBackup } = parsed.backup;
          const {
            fileCount: _removedCount,
            fileBytes: _removedBytes,
            ...restManifest
          } = parsed.backup.manifest;
          void _removedFiles;
          void _removedCount;
          void _removedBytes;
          rawJsonToSend = JSON.stringify({
            ...restBackup,
            manifest: restManifest,
          });
        }
      }

      const res = await restoreBackup({
        rawJson: rawJsonToSend,
        ...(preUploadedFiles ? { preUploadedFiles } : {}),
      });
      toast.success(
        `Copia restaurada correctamente (${res.restoredRecords} registros${
          res.restoredFiles ? ` · ${res.restoredFiles} archivos` : ""
        }). Puedes deshacerla durante ${Math.round(
          BACKUP_UNDO_WINDOW_MS / 60_000,
        )} minutos.`,
      );
      resetPending();
    } catch (error) {
      console.error("[backup] Error al leer el archivo:", error);
      toast.error(getErrorMessage(error));
    } finally {
      restoreInFlight.current = false;
      setRestoring(false);
    }
  };

  const handleUndo = async () => {
    if (undoing) return;
    setUndoing(true);
    try {
      const res = await undoRestore({});
      toast.success(
        `Restauración deshecha (${res.restoredRecords} registros recuperados)`,
      );
      setUndoOpen(false);
    } catch (error) {
      console.error("[backup] Error al leer el archivo:", error);
      toast.error(getErrorMessage(error));
    } finally {
      setUndoing(false);
    }
  };

  const canConfirm = confirmPhrase.trim() === RESTORE_CONFIRM_WORD;
  const restoreActive = restoring || undoing || status?.active === true;
  const restoreSeconds = pendingSummary
    ? estimateRestoreSeconds(pendingSummary.totalRecords)
    : 0;
  const restoreLevel = pendingSummary
    ? restoreSizeLevel(pendingSummary.totalRecords)
    : "normal";

  return {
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
  };
}
