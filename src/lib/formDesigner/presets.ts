import type { FormTemplate } from "./types";

export interface FormTemplatePreset {
  id: string;
  name: string;
  description: string;
  template: FormTemplate;
}

export const FORM_TEMPLATE_PRESETS: readonly FormTemplatePreset[] = [
  {
    id: "general",
    name: "Ficha técnica general",
    description: "Datos base de identificación, firmware y observaciones.",
    template: {
      version: 1,
      layout: 2,
      fields: [
        { id: "p_gen_sec", key: "sec_general", type: "section", label: "Datos técnicos generales" },
        {
          id: "p_gen_fw",
          key: "firmware_version",
          type: "text",
          label: "Versión de firmware",
          width: "half",
          placeholder: "Ej. v2.4.1",
        },
        {
          id: "p_gen_horas",
          key: "horas_uso",
          type: "number",
          label: "Horas de uso registradas",
          min: 0,
          decimals: 0,
          unit: "h",
          width: "half",
        },
        {
          id: "p_gen_notas",
          key: "notas_tecnicas",
          type: "textarea",
          label: "Observaciones de configuración",
          width: "full",
          rows: 3,
        },
      ],
    },
  },
  {
    id: "electrical",
    name: "Eléctrico y alimentación",
    description: "Tensión, potencia, consumo, fusibles y protecciones.",
    template: {
      version: 1,
      layout: 2,
      fields: [
        { id: "p_el_sec", key: "sec_electrico", type: "section", label: "Parámetros eléctricos" },
        {
          id: "p_el_v",
          key: "tension_nominal",
          type: "select",
          label: "Tensión nominal",
          width: "half",
          required: true,
          options: [
            { value: "230v", label: "230 V AC (Monofásico)" },
            { value: "400v", label: "400 V AC (Trifásico)" },
            { value: "24v", label: "24 V DC" },
            { value: "12v", label: "12 V DC" },
          ],
        },
        {
          id: "p_el_w",
          key: "potencia_maxima",
          type: "number",
          label: "Potencia máxima",
          unit: "W",
          min: 1,
          width: "half",
          required: true,
        },
        {
          id: "p_el_fus",
          key: "fusible_proteccion",
          type: "text",
          label: "Fusible / Magnetotérmico",
          width: "half",
          placeholder: "Ej. T10A 250V",
        },
        {
          id: "p_el_tierra",
          key: "requiere_tierra",
          type: "boolean",
          label: "Requiere toma de tierra",
          defaultValue: true,
          width: "half",
        },
      ],
    },
  },
  {
    id: "av",
    name: "Audio y vídeo",
    description: "Resolución, códecs y sub-tabla de entradas/salidas.",
    template: {
      version: 1,
      layout: 2,
      fields: [
        { id: "p_av_sec", key: "sec_av", type: "section", label: "Señal y puertos" },
        {
          id: "p_av_res",
          key: "resolucion_max",
          type: "select",
          label: "Resolución máxima",
          width: "half",
          options: [
            { value: "1080p", label: "Full HD (1080p)" },
            { value: "4k", label: "4K UHD" },
            { value: "8k", label: "8K" },
            { value: "audio_only", label: "Solo audio" },
          ],
        },
        {
          id: "p_av_dante",
          key: "soporta_dante",
          type: "boolean",
          label: "Soporta Dante / AoIP",
          width: "half",
          defaultValue: false,
        },
        {
          id: "p_av_ports",
          key: "puertos_io",
          type: "repeater",
          label: "Puertos e interfaces",
          itemLabel: "Puerto",
          addButtonLabel: "Añadir puerto",
          width: "full",
          fields: [
            {
              id: "p_av_p_tipo",
              key: "tipo",
              type: "select",
              label: "Tipo",
              required: true,
              options: [
                { value: "sdi", label: "12G-SDI" },
                { value: "hdmi", label: "HDMI" },
                { value: "xlr", label: "XLR" },
                { value: "ethercon", label: "EtherCON" },
              ],
            },
            {
              id: "p_av_p_dir",
              key: "direccion",
              type: "select",
              label: "Sentido",
              required: true,
              options: [
                { value: "in", label: "Entrada" },
                { value: "out", label: "Salida" },
                { value: "io", label: "Bidireccional" },
              ],
            },
            {
              id: "p_av_p_qty",
              key: "cantidad",
              type: "number",
              label: "Cantidad",
              min: 1,
              decimals: 0,
              required: true,
            },
          ],
        },
      ],
    },
  },
  {
    id: "network",
    name: "Red y conectividad",
    description: "IP de gestión, MAC, VLAN y credenciales de acceso.",
    template: {
      version: 1,
      layout: 2,
      fields: [
        { id: "p_net_sec", key: "sec_red", type: "section", label: "Configuración de red" },
        {
          id: "p_net_dhcp",
          key: "usa_dhcp",
          type: "boolean",
          label: "Usa IP dinámica (DHCP)",
          defaultValue: false,
          width: "half",
        },
        {
          id: "p_net_ip",
          key: "ip_gestion",
          type: "text",
          label: "IP de gestión",
          width: "half",
          required: true,
          pattern: "^(?:(?:25[0-5]|2[0-4]\\d|[01]?\\d\\d?)\\.){3}(?:25[0-5]|2[0-4]\\d|[01]?\\d\\d?)$",
          patternMessage: "Introduce una dirección IPv4 válida.",
          visibleWhen: { fieldKey: "usa_dhcp", operator: "equals", value: false },
        },
        {
          id: "p_net_mac",
          key: "mac_principal",
          type: "text",
          label: "Dirección MAC",
          width: "half",
          pattern: "^([0-9A-Fa-f]{2}[:-]){5}([0-9A-Fa-f]{2})$",
          patternMessage: "Formato esperado: AA:BB:CC:DD:EE:FF.",
        },
        {
          id: "p_net_url",
          key: "panel_web",
          type: "url",
          label: "URL de administración",
          width: "half",
          placeholder: "https://192.168.1.50",
        },
      ],
    },
  },
];
