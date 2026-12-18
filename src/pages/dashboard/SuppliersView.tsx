import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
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
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { getErrorMessage } from "@/lib/workshop";
import { useMutation, useQuery } from "convex/react";
import {
  Building2,
  Loader2,
  Mail,
  Pencil,
  Phone,
  Search,
  Wrench,
} from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

export interface SuppliersViewProps {
  canManage: boolean;
}

export function SuppliersView({ canManage }: SuppliersViewProps) {
  const rows = useQuery(api.suppliers.listDirectory, {});
  const updateProfile = useMutation(api.suppliers.updateProfile);

  const [kindFilter, setKindFilter] = useState<
    "all" | "supplier" | "externalWorkshop"
  >("all");
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<
    NonNullable<typeof rows>[number] | null
  >(null);
  const [address, setAddress] = useState("");
  const [contactName, setContactName] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [saving, setSaving] = useState(false);

  const filtered = useMemo(() => {
    const list = rows ?? [];
    const q = search.trim().toLowerCase();
    return list.filter((row) => {
      if (kindFilter !== "all" && row.kind !== kindFilter) return false;
      if (!q) return true;
      return (
        row.name.toLowerCase().includes(q) ||
        row.address.toLowerCase().includes(q) ||
        row.contacts.some(
          (c) =>
            c.name.toLowerCase().includes(q) ||
            (c.email ?? "").toLowerCase().includes(q),
        )
      );
    });
  }, [kindFilter, rows, search]);

  const openEdit = (row: NonNullable<typeof rows>[number]) => {
    setEditing(row);
    setAddress(row.address);
    const first = row.contacts[0];
    setContactName(first?.name ?? "");
    setContactPhone(first?.phone ?? "");
    setContactEmail(first?.email ?? "");
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);
    try {
      await updateProfile({
        id: editing._id as Id<"catalogs">,
        address,
        contacts: contactName.trim()
          ? [
              {
                name: contactName.trim(),
                phone: contactPhone.trim() || undefined,
                email: contactEmail.trim() || undefined,
              },
            ]
          : [],
      });
      toast.success("Ficha de contacto actualizada.");
      setEditing(null);
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1.5">
          {(
            [
              ["all", "Todos"],
              ["supplier", "Proveedores de compra"],
              ["externalWorkshop", "SAT externos"],
            ] as const
          ).map(([id, label]) => (
            <Button
              key={id}
              type="button"
              size="sm"
              variant={kindFilter === id ? "secondary" : "outline"}
              className="h-8 text-xs"
              onClick={() => setKindFilter(id)}
            >
              {label}
            </Button>
          ))}
        </div>

        <div className="relative w-60">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar proveedor o SAT…"
            className="h-8 pl-8 text-xs"
          />
        </div>
      </div>

      {rows === undefined ? (
        <p className="p-6 text-center text-sm text-muted-foreground">
          Cargando directorio…
        </p>
      ) : filtered.length === 0 ? (
        <Card>
          <CardContent className="p-8 text-center text-sm text-muted-foreground">
            No hay proveedores ni servicios técnicos externos que coincidan.
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {filtered.map((item) => {
            const firstContact = item.contacts[0];
            return (
              <Card key={item._id}>
                <CardContent className="space-y-3 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        {item.kind === "supplier" ? (
                          <Building2 className="size-4 text-primary" />
                        ) : (
                          <Wrench className="size-4 text-signal" />
                        )}
                        <h3 className="font-semibold">{item.name}</h3>
                      </div>
                      <Badge variant="outline" className="mt-1 text-[11px]">
                        {item.kind === "supplier" ? "Proveedor" : "SAT externo"}
                      </Badge>
                    </div>
                    {canManage && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-8 gap-1 text-xs"
                        onClick={() => openEdit(item)}
                      >
                        <Pencil className="size-3.5" />
                        Editar
                      </Button>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-2 rounded-lg border bg-muted/20 p-2.5 text-xs">
                    {item.kind === "supplier" ? (
                      <>
                        <div>
                          <span className="text-muted-foreground">
                            Pedidos totales
                          </span>
                          <p className="font-semibold tabular-nums">
                            {item.totalOrders}
                          </p>
                        </div>
                        <div>
                          <span className="text-muted-foreground">
                            En curso / recibidos
                          </span>
                          <p className="font-semibold tabular-nums">
                            {item.openOrders} / {item.completedOrders}
                          </p>
                        </div>
                      </>
                    ) : (
                      <>
                        <div>
                          <span className="text-muted-foreground">
                            Reparaciones SAT
                          </span>
                          <p className="font-semibold tabular-nums">
                            {item.totalRepairs} ({item.openRepairs} abiertas)
                          </p>
                        </div>
                        <div>
                          <span className="text-muted-foreground">
                            Tiempo medio SAT
                          </span>
                          <p className="font-semibold tabular-nums">
                            {item.avgSatDays !== null
                              ? `${item.avgSatDays} días`
                              : "Sin datos"}
                            {item.overdueRepairs > 0 && (
                              <span className="ml-1 text-rose-600">
                                · {item.overdueRepairs} venc.
                              </span>
                            )}
                          </p>
                        </div>
                      </>
                    )}
                  </div>

                  {(item.address || firstContact) && (
                    <div className="space-y-1 text-xs text-muted-foreground">
                      {item.address && <p>{item.address}</p>}
                      {firstContact && (
                        <div className="flex flex-wrap items-center gap-3">
                          <span className="font-medium text-foreground">
                            {firstContact.name}
                          </span>
                          {firstContact.phone && (
                            <span className="inline-flex items-center gap-1">
                              <Phone className="size-3" />
                              {firstContact.phone}
                            </span>
                          )}
                          {firstContact.email && (
                            <span className="inline-flex items-center gap-1">
                              <Mail className="size-3" />
                              {firstContact.email}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <Dialog
        open={editing !== null}
        onOpenChange={(open) => {
          if (!open) setEditing(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Editar contacto</DialogTitle>
            <DialogDescription>{editing?.name}</DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => void handleSave(e)} className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="sup-addr">Dirección / Web</Label>
              <Input
                id="sup-addr"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sup-cname">Persona de contacto</Label>
              <Input
                id="sup-cname"
                value={contactName}
                onChange={(e) => setContactName(e.target.value)}
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1.5">
                <Label htmlFor="sup-phone">Teléfono</Label>
                <Input
                  id="sup-phone"
                  value={contactPhone}
                  onChange={(e) => setContactPhone(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="sup-email">Email</Label>
                <Input
                  id="sup-email"
                  type="email"
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                />
              </div>
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setEditing(null)}
              >
                Cancelar
              </Button>
              <Button type="submit" disabled={saving}>
                {saving && <Loader2 className="mr-2 size-4 animate-spin" />}
                Guardar
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
