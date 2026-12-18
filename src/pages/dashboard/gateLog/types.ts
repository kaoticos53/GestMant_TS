import type { Doc, Id } from "@/convex/_generated/dataModel";

export type GateLogRow = Doc<"workshopGateLog"> & {
  photoUrl: string | null;
};

export interface GateLogUserOption {
  _id: Id<"users">;
  name: string;
  role: string;
}

export type GateFilterTab =
  | "all"
  | "parcel"
  | "transit"
  | "equipment"
  | "part"
  | "expected";
