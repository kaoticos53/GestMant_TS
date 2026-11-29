import { ClipboardList, ShoppingCart, Table2, Truck } from "lucide-react";
import type { PurchasingSectionItem } from "./types";

export const SECTIONS: PurchasingSectionItem[] = [
  { id: "pending", label: "Sin tratar", icon: ShoppingCart },
  { id: "orders", label: "Órdenes de compra", icon: ClipboardList },
  { id: "movements", label: "Recepciones", icon: Truck },
  { id: "history", label: "Histórico de líneas", icon: Table2 },
];
