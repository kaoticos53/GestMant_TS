import { describe, expect, it } from "vitest";
import {
  FORM_TEMPLATE_PRESETS,
  buildInitialFormValues,
  cloneFormTemplate,
  partitionFormValues,
  resolveFieldColSpan,
  resolveFieldColStart,
  slugifyFieldKey,
  validateDynamicForm,
  validateFormTemplate,
  type FormTemplate,
} from "../src/lib/formDesigner";

describe("formDesigner domain", () => {
  it("normalizes Spanish labels into valid field keys", () => {
    expect(slugifyFieldKey("Tensión Nominal (V)")).toBe("tension_nominal_v");
    expect(slugifyFieldKey("24V Auxiliar")).toBe("c_24v_auxiliar");
    expect(slugifyFieldKey("   ", "campo_1")).toBe("campo_1");
  });

  it("validates template key uniqueness and structure (CA-001 / RN-002)", () => {
    const template: FormTemplate = {
      version: 1,
      layout: 2,
      fields: [
        { id: "1", key: "potencia_w", type: "number", label: "Potencia", min: 100, max: 5000, unit: "W" },
        { id: "2", key: "potencia_w", type: "text", label: "Duplicada" },
      ],
    };
    const res = validateFormTemplate(template);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.errors.some((e) => e.includes("Clave duplicada"))).toBe(true);
    }
  });

  it("validates scalar fields, repeaters, and range rules (CA-003)", () => {
    const avPreset = FORM_TEMPLATE_PRESETS.find((p) => p.id === "av")!.template;
    const result = validateDynamicForm(avPreset, {
      resolucion_max: "4k",
      soporta_dante: true,
      puertos_io: [
        { tipo: "sdi", direccion: "in", cantidad: 0 },
      ],
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors["puertos_io.0.cantidad"]).toContain("mayor o igual a 1");
    }

    const validResult = validateDynamicForm(avPreset, {
      resolucion_max: "4k",
      soporta_dante: true,
      puertos_io: [{ tipo: "sdi", direccion: "in", cantidad: 4 }],
    });
    expect(validResult.ok).toBe(true);
  });

  it("skips required validation when field is hidden by visibleWhen (CA-004)", () => {
    const netPreset = FORM_TEMPLATE_PRESETS.find((p) => p.id === "network")!.template;

    const withDhcp = validateDynamicForm(netPreset, {
      usa_dhcp: true,
      ip_gestion: "",
    });
    expect(withDhcp.ok).toBe(true);

    const withoutDhcp = validateDynamicForm(netPreset, {
      usa_dhcp: false,
      ip_gestion: "",
    });
    expect(withoutDhcp.ok).toBe(false);
    if (!withoutDhcp.ok) {
      expect(withoutDhcp.errors.ip_gestion).toBeDefined();
    }
  });

  it("partitions active values vs historical out-of-template values (CA-005)", () => {
    const template: FormTemplate = {
      version: 2,
      layout: 2,
      fields: [
        { id: "1", key: "potencia_w", type: "number", label: "Potencia", unit: "W" },
      ],
    };

    const { activeValues, historicalValues } = partitionFormValues(template, {
      potencia_w: 1200,
      lampara_modelo: "UHP-240",
    });

    expect(activeValues).toEqual({ potencia_w: 1200 });
    expect(historicalValues).toEqual({ lampara_modelo: "UHP-240" });
  });

  it("builds initial defaults without overwriting existing compatible values", () => {
    const electrical = FORM_TEMPLATE_PRESETS.find((p) => p.id === "electrical")!.template;
    const initial = buildInitialFormValues(electrical, { potencia_maxima: 2400 });
    expect(initial.potencia_maxima).toBe(2400);
    expect(initial.requiere_tierra).toBe(true);
  });

  it("clones a template independently without mutating the source (CA-006)", () => {
    const source = FORM_TEMPLATE_PRESETS[0]!.template;
    const cloned = cloneFormTemplate(source);
    expect(cloned.version).toBe(1);
    expect(cloned.fields.length).toBe(source.fields.length);
    expect(cloned.fields[0]!.id).not.toBe(source.fields[0]!.id);
    cloned.fields[0]!.label = "Modificada";
    expect(source.fields[0]!.label).not.toBe("Modificada");
  });

  it("validates all built-in presets cleanly", () => {
    for (const preset of FORM_TEMPLATE_PRESETS) {
      expect(validateFormTemplate(preset.template)).toEqual({ ok: true });
    }
  });

  it("validates ip fields for IPv4, IPv6 and optional CIDR", () => {
    const ipTemplate: FormTemplate = {
      version: 1,
      layout: 2,
      fields: [
        { id: "ip1", key: "ip_gestion", type: "ip", label: "IP gestión", ipVersion: "ipv4", allowCidr: false },
        { id: "ip2", key: "subred", type: "ip", label: "Subred", ipVersion: "ipv4", allowCidr: true },
        { id: "ip3", key: "ip_v6", type: "ip", label: "IPv6", ipVersion: "ipv6" },
      ],
    };

    expect(
      validateDynamicForm(ipTemplate, {
        ip_gestion: "192.168.10.25",
        subred: "10.0.0.0/24",
        ip_v6: "2001:db8::1",
      }).ok,
    ).toBe(true);

    const invalid = validateDynamicForm(ipTemplate, {
      ip_gestion: "999.168.1.1",
      subred: "10.0.0.0/33",
      ip_v6: "192.168.1.1",
    });
    expect(invalid.ok).toBe(false);
    if (!invalid.ok) {
      expect(invalid.errors.ip_gestion).toBeDefined();
      expect(invalid.errors.subred).toBeDefined();
      expect(invalid.errors.ip_v6).toBeDefined();
    }
  });

  it("validates and normalizes mac fields", () => {
    const macTemplate: FormTemplate = {
      version: 1,
      layout: 2,
      fields: [
        { id: "m1", key: "mac_lan", type: "mac", label: "MAC LAN", separator: ":" },
        { id: "m2", key: "mac_dante", type: "mac", label: "MAC Dante", separator: "-" },
      ],
    };

    const valid = validateDynamicForm(macTemplate, {
      mac_lan: "aa-bb-cc-11-22-33",
      mac_dante: "aa:bb:cc:44:55:66",
    });
    expect(valid.ok).toBe(true);
    if (valid.ok) {
      expect(valid.cleanValues.mac_lan).toBe("AA:BB:CC:11:22:33");
      expect(valid.cleanValues.mac_dante).toBe("AA-BB-CC-44-55-66");
    }

    const invalid = validateDynamicForm(macTemplate, {
      mac_lan: "ZZ:BB:CC:11:22:33",
    });
    expect(invalid.ok).toBe(false);
    if (!invalid.ok) {
      expect(invalid.errors.mac_lan).toBeDefined();
    }
  });

  it("validates nested repeaters with multiple fields and normalizes nested values", () => {
    const nestedTemplate: FormTemplate = {
      version: 1,
      layout: 2,
      fields: [
        {
          id: "r1",
          key: "tarjetas",
          type: "repeater",
          label: "Tarjetas instaladas",
          fields: [
            { id: "s1", key: "slot", type: "number", label: "Slot", min: 1, required: true },
            {
              id: "r2",
              key: "interfaces",
              type: "repeater",
              label: "Interfaces",
              fields: [
                { id: "i1", key: "ip", type: "ip", label: "IP", ipVersion: "ipv4", required: true },
                { id: "i2", key: "mac", type: "mac", label: "MAC", separator: ":" },
              ],
            },
          ],
        },
      ],
    };

    expect(validateFormTemplate(nestedTemplate)).toEqual({ ok: true });

    const valid = validateDynamicForm(nestedTemplate, {
      tarjetas: [
        {
          slot: 1,
          interfaces: [{ ip: "192.168.1.20", mac: "aa-bb-cc-dd-ee-ff" }],
        },
      ],
    });
    expect(valid.ok).toBe(true);
    if (valid.ok) {
      const tarjetas = valid.cleanValues.tarjetas as Array<{
        slot: number;
        interfaces: Array<{ ip: string; mac: string }>;
      }>;
      expect(tarjetas[0]?.interfaces[0]?.mac).toBe("AA:BB:CC:DD:EE:FF");
    }

    const invalid = validateDynamicForm(nestedTemplate, {
      tarjetas: [
        {
          slot: 1,
          interfaces: [{ ip: "999.0.0.1", mac: "AA:BB:CC:DD:EE:FF" }],
        },
      ],
    });
    expect(invalid.ok).toBe(false);
    if (!invalid.ok) {
      expect(invalid.errors["tarjetas.0.interfaces.0.ip"]).toBeDefined();
    }
  });

  it("supports 1 to 10 columns and clamps colSpan cleanly", () => {
    const valid10: FormTemplate = {
      version: 1,
      layout: 10,
      fields: [
        { id: "c1", key: "campo_1", type: "text", label: "Campo 1", colSpan: 3 },
        { id: "c2", key: "campo_2", type: "text", label: "Campo 2", width: "half" },
      ],
    };
    expect(validateFormTemplate(valid10)).toEqual({ ok: true });
    expect(resolveFieldColSpan({ colSpan: 3 }, 10)).toBe(3);
    expect(resolveFieldColSpan({ colSpan: 15 }, 6)).toBe(6);
    expect(resolveFieldColSpan({ width: "half" }, 6)).toBe(3);
    expect(resolveFieldColStart({}, 6)).toBeUndefined();
    expect(resolveFieldColStart({ colStart: 4 }, 6)).toBe(4);
    expect(resolveFieldColStart({ colStart: 9 }, 6)).toBe(6);
    expect(resolveFieldColSpan({ colStart: 5, colSpan: 4 }, 6)).toBe(2);

    const invalid11: FormTemplate = { version: 1, layout: 11, fields: [] };
    expect(validateFormTemplate(invalid11).ok).toBe(false);
    const invalid0: FormTemplate = { version: 1, layout: 0, fields: [] };
    expect(validateFormTemplate(invalid0).ok).toBe(false);
  });
});
