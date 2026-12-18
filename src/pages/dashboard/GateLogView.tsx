import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { api } from "@/convex/_generated/api";
import {
  GATE_CATEGORY_META,
  GATE_DIRECTION_META,
  GATE_STATUS_META,
  buildGateLogCsv,
  gateLogDaysElapsed,
  isGateLogOverdue,
  type GateDirection,
} from "@/lib/gateLog";
import { csvFilename, downloadCsv } from "@/lib/export";
import { cn } from "@/lib/utils";
import { useQuery } from "convex/react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Clock,
  Download,
  ImageIcon,
  Package,
  Plus,
  Search,
  Truck,
} from "lucide-react";
import { useMemo, useState } from "react";
import { GateDetailSheet } from "./gateLog/GateDetailSheet";
import { GateEntryDialog } from "./gateLog/GateEntryDialog";
import type { GateFilterTab, GateLogRow } from "./gateLog/types";

export interface GateLogViewProps {
  canManage: boolean;
  isAdmin: boolean;
}

const FILTER_TABS: Array<{ id: GateFilterTab; label: string }> = [
  { id: "all", label: "Todo" },
  { id: "parcel", label: "Paquetería" },
  { id: "transit", label: "En tránsito" },
  { id: "equipment", label: "Equipos y SAT" },
  { id: "part", label: "Repuestos" },
  { id: "expected", label: "Esperados" },
];

export function GateLogView({ canManage, isAdmin }: GateLogViewProps) {
  const [tab, setTab] = useState<GateFilterTab>("all");
  const [search, setSearch] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [dialogDirection, setDialogDirection] = useState<GateDirection>("in");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const queryArgs = useMemo(() => {
    if (tab === "parcel") return { category: "parcel" as const, search };
    if (tab === "equipment") return { category: "equipment" as const, search };
    if (tab === "part") return { category: "part" as const, search };
    if (tab === "transit") {
      return { status: "pending_dispatch" as const, search };
    }
    if (tab === "expected") return { status: "expected" as const, search };
    return { search };
  }, [search, tab]);

  const rows = useQuery(api.gateLog.list, queryArgs);
  const stats = useQuery(api.gateLog.stats, {});
  const users = useQuery(api.gateLog.listUsersForRecipient, {}) ?? [];

  const selectedEntry = useMemo<GateLogRow | null>(() => {
    if (!rows || !selectedId) return null;
    return rows.find((r) => r._id === selectedId) ?? null;
  }, [rows, selectedId]);

  const handleExportCsv = () => {
    if (!rows || rows.length === 0) return;
    const csv = buildGateLogCsv(rows);
    downloadCsv(csvFilename("entradas-salidas"), csv);
  };

  const openCreate = (dir: GateDirection) => {
    setDialogDirection(dir);
    setDialogOpen(true);
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="flex items-center justify-between p-4">
            <div>
              <p className="text-xs text-muted-foreground">Entradas hoy</p>
              <p className="mt-1 text-2xl font-bold tabular-nums">
                {stats ? stats.entriesToday : "—"}
              </p>
            </div>
            <ArrowDownLeft className="size-5 text-emerald-600" />
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center justify-between p-4">
            <div>
              <p className="text-xs text-muted-foreground">Salidas hoy</p>
              <p className="mt-1 text-2xl font-bold tabular-nums">
                {stats ? stats.exitsToday : "—"}
              </p>
            </div>
            <ArrowUpRight className="size-5 text-amber-600" />
          </CardContent>
        </Card>
        <Card
          className="cursor-pointer transition-colors hover:bg-muted/30"
          onClick={() => setTab("parcel")}
        >
          <CardContent className="flex items-center justify-between p-4">
            <div>
              <p className="text-xs text-muted-foreground">
                Paquetes por entregar
              </p>
              <p className="mt-1 text-2xl font-bold tabular-nums">
                {stats ? stats.pendingParcels : "—"}
              </p>
            </div>
            <Package className="size-5 text-indigo-600" />
          </CardContent>
        </Card>
        <Card
          className="cursor-pointer transition-colors hover:bg-muted/30"
          onClick={() => setTab("transit")}
        >
          <CardContent className="flex items-center justify-between p-4">
            <div>
              <p className="text-xs text-muted-foreground">
                En tránsito (pend. envío)
              </p>
              <p className="mt-1 text-2xl font-bold tabular-nums">
                {stats ? stats.pendingDispatch : "—"}
              </p>
            </div>
            <Clock className="size-5 text-amber-600" />
          </CardContent>
        </Card>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {FILTER_TABS.map((item) => (
            <Button
              key={item.id}
              type="button"
              size="sm"
              variant={tab === item.id ? "secondary" : "outline"}
              className="h-8 text-xs"
              onClick={() => setTab(item.id)}
            >
              {item.label}
            </Button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-56">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar tracking, destinatario…"
              className="h-8 pl-8 text-xs"
            />
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 gap-1.5 text-xs"
            disabled={!rows || rows.length === 0}
            onClick={handleExportCsv}
          >
            <Download className="size-3.5" />
            CSV
          </Button>
          {canManage && (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 gap-1.5 text-xs"
                onClick={() => openCreate("out")}
              >
                <ArrowUpRight className="size-3.5" />
                Salida
              </Button>
              <Button
                type="button"
                size="sm"
                className="h-8 gap-1.5 text-xs"
                onClick={() => openCreate("in")}
              >
                <Plus className="size-3.5" />
                Registrar entrada
              </Button>
            </>
          )}
        </div>
      </div>

      <Card>
        <CardContent className="p-0">
          {rows === undefined ? (
            <p className="p-6 text-center text-sm text-muted-foreground">
              Cargando libro de entradas y salidas…
            </p>
          ) : rows.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
              <Truck className="size-8 text-muted-foreground/60" />
              <p className="mt-3 text-sm font-medium">
                No hay movimientos que coincidan
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Registra paquetería, entradas provisionales o ajusta los filtros.
              </p>
            </div>
          ) : (
            <ul className="divide-y">
              {rows.map((row) => {
                const overdue = isGateLogOverdue(row);
                const selected = row._id === selectedId;
                return (
                  <li
                    key={row._id}
                    role="button"
                    tabIndex={0}
                    onClick={() => setSelectedId(row._id)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setSelectedId(row._id);
                      }
                    }}
                    className={cn(
                      "flex cursor-pointer flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm transition-colors hover:bg-muted/40",
                      selected && "bg-signal/10 hover:bg-signal/10",
                    )}
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-xs text-muted-foreground">
                          {row.reference}
                        </span>
                        <Badge
                          variant="outline"
                          className={cn(
                            "h-5 text-[11px]",
                            GATE_DIRECTION_META[row.direction].toneClass,
                          )}
                        >
                          {GATE_DIRECTION_META[row.direction].shortLabel}
                        </Badge>
                        <Badge variant="secondary" className="h-5 text-[11px]">
                          {GATE_CATEGORY_META[row.category].shortLabel}
                        </Badge>
                        <span className="truncate font-medium">{row.title}</span>
                        {row.photoUrl && (
                          <ImageIcon
                            className="size-3.5 shrink-0 text-muted-foreground"
                            aria-label="Con foto"
                          />
                        )}
                      </div>
                      <p className="truncate text-xs text-muted-foreground">
                        {[
                          row.carrier,
                          row.trackingNumber ? `#${row.trackingNumber}` : null,
                          row.origin ? `De: ${row.origin}` : null,
                          row.destination ? `A: ${row.destination}` : null,
                          row.storageLocation
                            ? `Ubic: ${row.storageLocation}`
                            : null,
                          row.recipientName
                            ? `Para: ${row.recipientName}`
                            : null,
                          `Por ${row.actorName}`,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      {row.status === "pending_dispatch" && (
                        <span className="text-xs text-muted-foreground tabular-nums">
                          {gateLogDaysElapsed(row.createdAt)}d
                        </span>
                      )}
                      {overdue && (
                        <Badge variant="destructive" className="text-[11px]">
                          Vencido
                        </Badge>
                      )}
                      <Badge
                        variant="outline"
                        className={cn(
                          "text-[11px]",
                          GATE_STATUS_META[row.status].toneClass,
                        )}
                      >
                        {GATE_STATUS_META[row.status].label}
                      </Badge>
                      <time className="hidden text-xs tabular-nums text-muted-foreground sm:inline">
                        {new Date(row.createdAt).toLocaleDateString("es-ES")}
                      </time>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      <GateEntryDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        initialDirection={dialogDirection}
        users={users}
      />

      <GateDetailSheet
        entry={selectedEntry}
        open={selectedEntry !== null}
        onOpenChange={(open) => {
          if (!open) setSelectedId(null);
        }}
        canManage={canManage}
        isAdmin={isAdmin}
      />
    </div>
  );
}
