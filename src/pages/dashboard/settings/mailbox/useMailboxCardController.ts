import { api } from "@/convex/_generated/api";
import {
  MAIL_CACHE_DEFAULT_LIMIT_BYTES,
  MAIL_CACHE_DEFAULT_RETENTION_DAYS,
} from "@/lib/mailClient/account";
import { formatFileSize, getErrorMessage } from "@/lib/workshop";
import { useAction, useMutation } from "convex/react";
import { useState } from "react";
import { toast } from "sonner";

const MIB = 1024 * 1024;

export interface MailboxForm {
  email: string;
  password: string;
  enabled: boolean;
  cacheLimitMiB: number;
  cacheRetentionDays: number;
}

const EMPTY_FORM: MailboxForm = {
  email: "",
  password: "",
  enabled: true,
  cacheLimitMiB: MAIL_CACHE_DEFAULT_LIMIT_BYTES / MIB,
  cacheRetentionDays: MAIL_CACHE_DEFAULT_RETENTION_DAYS,
};

export type MailboxAccount = NonNullable<
  (typeof api.mailAccounts.account)["_returnType"]
>;

function formFromAccount(account: MailboxAccount | null): MailboxForm {
  if (account === null) return EMPTY_FORM;
  return {
    email: account.email,
    password: "",
    enabled: account.enabled,
    cacheLimitMiB: Math.round(account.cacheLimitBytes / MIB),
    cacheRetentionDays: account.cacheRetentionDays,
  };
}

/**
 * Controlador de formulario y acciones de la cuenta personal de Zimbra.
 */
export function useMailboxCardController(account: MailboxAccount | null) {
  const save = useMutation(api.mailAccounts.save);
  const testConnection = useAction(api.mailAccounts.testConnection);
  const disconnect = useMutation(api.mailAccounts.disconnect);
  const remove = useMutation(api.mailAccounts.remove);
  const emptyCache = useMutation(api.mailCache.empty);

  const [form, setForm] = useState<MailboxForm>(() => formFromAccount(account));
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [clearingCache, setClearingCache] = useState(false);
  const [deleteCache, setDeleteCache] = useState(false);
  const [confirmAction, setConfirmAction] = useState<
    "disconnect" | "emptyCache" | "remove" | null
  >(null);

  const handleSave = async () => {
    setSaving(true);
    try {
      await save({
        email: form.email.trim(),
        ...(form.password.trim() === "" ? {} : { password: form.password }),
        enabled: form.enabled,
        cacheLimitBytes: Math.round(form.cacheLimitMiB * MIB),
        cacheRetentionDays: form.cacheRetentionDays,
      });
      setForm((prev) => ({ ...prev, password: "" }));
      toast.success("Cuenta del buzón guardada");
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    setTesting(true);
    try {
      const result = await testConnection({});
      toast.success(
        `Conexión correcta: ${result.folderCount} ${
          result.folderCount === 1 ? "carpeta" : "carpetas"
        } de correo`,
      );
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setTesting(false);
    }
  };

  const handleDisconnect = async () => {
    setBusy(true);
    try {
      await disconnect({ deleteCache });
      setConfirmAction(null);
      toast.success("Buzón desconectado");
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const handleEmptyCache = async () => {
    setClearingCache(true);
    try {
      const result = await emptyCache({});
      setConfirmAction(null);
      toast.success(
        `Caché vaciada: ${result.messages} ${
          result.messages === 1 ? "mensaje" : "mensajes"
        } y ${formatFileSize(result.bytes)}.`,
      );
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setClearingCache(false);
    }
  };

  const handleRemove = async () => {
    setBusy(true);
    try {
      await remove({});
      setConfirmAction(null);
      toast.success("Cuenta del buzón borrada");
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const usage =
    account === null
      ? 0
      : Math.min(
          100,
          Math.round((account.cacheBytes / account.cacheLimitBytes) * 100),
        );

  return {
    form,
    setForm,
    saving,
    testing,
    busy,
    clearingCache,
    deleteCache,
    setDeleteCache,
    confirmAction,
    setConfirmAction,
    usage,
    handleSave,
    handleTest,
    handleDisconnect,
    handleEmptyCache,
    handleRemove,
  };
}
