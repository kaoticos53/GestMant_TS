import { describe, expect, it } from "vitest";
import {
  MERGE_PRESETS,
  allocateNextCode,
  detectMergePlan,
  mergeFieldsFillEmpty,
  resolveMergeSelection,
} from "@/lib/backupMerge";

describe("backupMerge (Dominio puro SPEC-0020)", () => {
  it("resuelve cierre transitivo de dependencias obligatorias y opcionales", () => {
    const resolved = resolveMergeSelection(new Set(["maintenanceRecords"]));
    expect(resolved.effectiveTables).toContain("equipment");
    expect(resolved.effectiveTables).toContain("equipmentModels");
    expect(resolved.effectiveTables).toContain("catalogs");
    expect(resolved.lockedRequired.has("equipment")).toBe(true);
    expect(resolved.autoIncludedOptional.has("equipmentModels")).toBe(true);
    expect(resolved.autoIncludedOptional.has("catalogs")).toBe(true);
  });

  it("permite desvincular dependencias opcionales sin arrastrarlas", () => {
    const preset = MERGE_PRESETS.find((p) => p.id === "all_except_incidents")!;
    const resolved = resolveMergeSelection(
      new Set(preset.tables),
      new Set(preset.unlinkedOptional),
    );
    expect(resolved.effectiveTables).not.toContain("incidents");
    expect(resolved.effectiveTables).not.toContain("incidentDocuments");
    expect(resolved.effectiveTables).not.toContain("incidentDocumentLog");
    expect(resolved.effectiveTables).toContain("partRequests");
  });

  it("detecta mismo equipo por model+serialNumber aunque difiera el código y colisión si difiere la serie", () => {
    const plan = detectMergePlan(
      ["equipment"],
      {
        equipment: [
          {
            _id: "eq_src_1",
            code: "EQ-042",
            name: "Cámara",
            model: "HDC-3500",
            serialNumber: "SN-999",
          },
          {
            _id: "eq_src_2",
            code: "EQ-001",
            name: "Mezcladora",
            model: "Yamaha CL5",
            serialNumber: "SN-222",
          },
        ],
      },
      {
        equipment: [
          {
            _id: "eq_dst_1",
            code: "EQ-001",
            name: "Cámara estudio",
            model: "HDC-3500",
            serialNumber: "SN-999",
          },
        ],
      },
    );

    expect(plan.items).toHaveLength(2);
    const matched = plan.items.find((i) => i.oldId === "eq_src_1");
    expect(matched?.kind).toBe("matched");
    expect(matched?.defaultDecision).toBe("unify");
    expect(matched?.targetId).toBe("eq_dst_1");

    const collision = plan.items.find((i) => i.oldId === "eq_src_2");
    expect(collision?.kind).toBe("code_collision");
    expect(collision?.defaultDecision).toBe("create_new");
    expect(collision?.proposedCode).toBe("EQ-002");
  });

  it("completa solo campos vacíos al unificar y preserva stock y code", () => {
    const patch = mergeFieldsFillEmpty(
      {
        _id: "sp_dst",
        code: "AUD-01",
        name: "Conector XLR",
        stock: 5,
        reservedStock: 1,
        location: "",
      },
      {
        _id: "sp_src",
        code: "REP-99",
        name: "Conector distinto",
        stock: 12,
        reservedStock: 0,
        location: "B-03",
        partNumber: "XLR-3M",
      },
      new Set(["code", "stock", "reservedStock"]),
    );

    expect(patch).toEqual({
      location: "B-03",
      partNumber: "XLR-3M",
    });
    expect("stock" in patch).toBe(false);
    expect("code" in patch).toBe(false);
    expect("name" in patch).toBe(false);
  });

  it("detecta incidencias renumerables frente a incidencias idénticas", () => {
    const plan = detectMergePlan(
      ["incidents"],
      {
        incidents: [
          {
            _id: "inc_src_1",
            reference: "INC-0001",
            title: "Rotura cable SDI",
            createdAt: 2000,
          },
          {
            _id: "inc_src_2",
            reference: "INC-0002",
            title: "Fallo fuente",
            createdAt: 1000,
          },
        ],
      },
      {
        incidents: [
          {
            _id: "inc_dst_1",
            reference: "INC-0001",
            title: "Fallo ventilador",
            createdAt: 500,
          },
          {
            _id: "inc_dst_2",
            reference: "INC-0002",
            title: "Fallo fuente",
            createdAt: 1000,
          },
        ],
      },
    );

    expect(plan.summaries[0]?.renumberedCount).toBe(1);
    expect(plan.summaries[0]?.skippedCount).toBe(1);
    expect(plan.items[0]?.kind).toBe("idempotent");
    expect(plan.items[0]?.defaultDecision).toBe("skip");
  });

  it("asigna el siguiente código correlativo libre sin colisionar", () => {
    const used = new Set(["eq-001", "eq-002", "eq-003"]);
    expect(allocateNextCode("EQ-001", used, "EQ-")).toBe("EQ-004");
    expect(allocateNextCode("EQ-001", used, "EQ-")).toBe("EQ-005");
  });

  it("empareja catálogos maestros por kind y nombre normalizado (sin duplicar)", () => {
    const plan = detectMergePlan(
      ["catalogs"],
      {
        catalogs: [
          {
            _id: "cat_src_1",
            kind: "equipmentLocation",
            name: "Plató 1",
            normalized: "plato 1",
          },
          {
            _id: "cat_src_2",
            kind: "supplier",
            name: "Proveedor Nuevo",
            normalized: "proveedor nuevo",
          },
        ],
      },
      {
        catalogs: [
          {
            _id: "cat_dst_1",
            kind: "equipmentLocation",
            name: "Plato 1",
            normalized: "plato 1",
          },
        ],
      },
    );

    expect(plan.summaries[0]?.matchedCount).toBe(1);
    expect(plan.summaries[0]?.newCount).toBe(1);
    expect(plan.items).toHaveLength(1);
    expect(plan.items[0]?.oldId).toBe("cat_src_1");
    expect(plan.items[0]?.targetId).toBe("cat_dst_1");
    expect(plan.items[0]?.defaultDecision).toBe("unify");
  });
});
