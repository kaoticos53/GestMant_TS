import type { Id } from "@/convex/_generated/dataModel";
import type { LucideIcon } from "lucide-react";
import type { OpenArchivedDoc } from "./ArchiveView";
import type { RequestFilterId } from "./requests/types";
import type { WorkshopTabId } from "./settings/view";

export type NavId =
  | "analytics"
  | "incidents"
  | "requests"
  | "purchasing"
  | "gate_log"
  | "preventive"
  | "inventory"
  | "equipment"
  | "suppliers"
  | "manuals"
  | "machines"
  | "archive"
  | "mailbox"
  | "audit"
  | "users"
  | "permissions"
  | "settings"
  | "profile";

export type NavGroup = "operacion" | "catalogo" | "archivo" | "administracion";

export type NavBadgeKind = "queue" | "count";

export interface NavItem {
  id: NavId;
  label: string;
  icon: LucideIcon;
  /** Contador a mostrar en la píldora del menú (0 = sin píldora). */
  badge: number;
  group?: NavGroup;
  badgeKind?: NavBadgeKind;
}

/** Preferencia del menú guardada en el perfil (viene del documento `users`). */
export interface SidebarLayoutProfile {
  _id: string;
  sidebarWidth?: number;
  sidebarCollapsed?: boolean;
}

/** Estado cohesivo de navegación y filtros entre submódulos del Dashboard. */
export interface NavigationTarget {
  tab: NavId;
  incidentId?: Id<"incidents"> | null;
  incidentsFilter?: import("@/lib/workshop").IncidentStatus | "all";
  incidentsSearch?: string;
  incidentsMineOnly?: boolean;
  incidentsPriority?: import("@/lib/workshop").IncidentPriority | "all";
  requestId?: Id<"partRequests"> | null;
  requestsEquipmentFilter?: string;
  requestsFilter?: RequestFilterId;
  requestsMineOnly?: boolean;
  archiveEntry?: OpenArchivedDoc | null;
  inventorySearch?: string;
  inventoryCategory?: string;
  inventoryLowStockOnly?: boolean;
  equipmentSearch?: string;
  manualId?: Id<"manuals"> | null;
  manualsSearch?: string;
  purchasingSection?: "pending" | "orders" | "movements" | "history";
  purchaseOrderId?: Id<"purchaseOrders"> | null;
  settingsTab?: WorkshopTabId;
  usersRoleFilter?: string;
  timestamp?: number;
}
