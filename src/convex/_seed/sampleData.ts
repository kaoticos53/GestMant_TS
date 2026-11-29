import { PART_CATEGORIES } from "../../lib/workshop";

export type PartCategory = (typeof PART_CATEGORIES)[number];
export type EquipmentKind =
  | "camara"
  | "audio"
  | "video"
  | "red"
  | "energia"
  | "iluminacion"
  | "informatica"
  | "mecanica";

/* ------------------------------------------------------------------ */
/* Catálogo de repuestos                                               */
/* ------------------------------------------------------------------ */

export interface SeedPart {
  code: string;
  name: string;
  description: string;
  category: PartCategory;
  unit: string;
  stock: number;
  minStock: number;
  location: string;
  supplier: string;
  partNumber?: string;
  unitPrice?: number;
  /** Códigos de equipo compatibles (los repuestos extra lo llevan aquí). */
  compatibleWith?: string[];
}

/** Repuestos de ejemplo para el almacén audiovisual de la cadena. */
export const SEED_PARTS: SeedPart[] = [
  {
    code: "ALI-24015",
    name: "Fuente de alimentación 24 V 150 W",
    description:
      "Fuente conmutada 24 V DC / 6,25 A para racks y alimentación de cámaras.",
    category: "Alimentación",
    unit: "ud",
    stock: 4,
    minStock: 6,
    location: "A-03",
    supplier: "Mean Well",
    partNumber: "NDR-150-24",
    unitPrice: 38.9,
  },
  {
    code: "BAT-19001",
    name: "Batería V-Mount 190 Wh",
    description:
      "Batería de plato V-Mount 190 Wh, 14,4 V, con telemetría de carga.",
    category: "Alimentación",
    unit: "ud",
    stock: 6,
    minStock: 8,
    location: "B-01",
    supplier: "Anton Bauer",
    partNumber: "ION-190",
    unitPrice: 349,
  },
  {
    code: "VID-SDI30",
    name: "Cable SDI 12G 30 m",
    description:
      "Coaxial 75 Ω certificado 12G-SDI, 30 m con conectores BNC montados.",
    category: "Conectividad",
    unit: "ud",
    stock: 12,
    minStock: 6,
    location: "C-01",
    supplier: "Belden",
    partNumber: "1694A-30",
    unitPrice: 64.5,
  },
  {
    code: "VID-BNC01",
    name: "Conector BNC 75 Ω de campo",
    description:
      "Conector BNC 75 Ω para cable RG-6, montaje en campo sin soldadura.",
    category: "Conectividad",
    unit: "ud",
    stock: 40,
    minStock: 25,
    location: "C-02",
    supplier: "Canare",
    partNumber: "BNC-L6.5",
    unitPrice: 3.4,
  },
  {
    code: "VID-CAR04",
    name: "Tarjeta de salida SDI 4K",
    description:
      "Tarjeta de salida 12G-SDI 4K para el conmutador de realización.",
    category: "Vídeo y cámaras",
    unit: "ud",
    stock: 0,
    minStock: 1,
    location: "A-07",
    supplier: "Ross Video",
    partNumber: "CC-12G-OUT",
    unitPrice: 1250,
  },
  {
    code: "CAM-FIL09",
    name: 'Filtro ND 0,9 · 4×5,65"',
    description:
      "Filtro neutro 0,9 para portafiltros de cámara, 4×5,65 pulgadas.",
    category: "Vídeo y cámaras",
    unit: "ud",
    stock: 5,
    minStock: 3,
    location: "B-05",
    supplier: "Tiffen",
    partNumber: "ND9-4565",
    unitPrice: 89,
  },
  {
    code: "CAM-VF01",
    name: 'Visor OLED 0,5" para cámara',
    description: "Visor de repuesto 0,5 pulgadas OLED para cámara de hombro.",
    category: "Vídeo y cámaras",
    unit: "ud",
    stock: 2,
    minStock: 1,
    location: "B-04",
    supplier: "Sony",
    partNumber: "VF-OLED05",
    unitPrice: 430,
  },
  {
    code: "AUD-XLR10",
    name: "Cable XLR balanceado 10 m",
    description:
      "Cable de microfonía balanceado XLR macho-hembra, 10 m, apantallado.",
    category: "Audio",
    unit: "ud",
    stock: 14,
    minStock: 8,
    location: "C-04",
    supplier: "Klotz",
    partNumber: "MY10XLR",
    unitPrice: 21.9,
  },
  {
    code: "AUD-CAP02",
    name: "Cápsula de micrófono de solapa",
    description:
      "Cápsula omnidireccional de repuesto para micro de solapa inalámbrico.",
    category: "Audio",
    unit: "ud",
    stock: 8,
    minStock: 6,
    location: "C-05",
    supplier: "Sennheiser",
    partNumber: "MKE-2",
    unitPrice: 189,
  },
  {
    code: "AUD-AUR01",
    name: "Auricular de realización",
    description: "Auricular mono de diadema para los puestos de realización.",
    category: "Audio",
    unit: "ud",
    stock: 5,
    minStock: 3,
    location: "C-06",
    supplier: "Beyerdynamic",
    partNumber: "DT-108",
    unitPrice: 119,
  },
  {
    code: "ILU-LED60",
    name: "Panel LED 60 W bicolor",
    description: "Panel LED de plató 60 W con temperatura de color variable.",
    category: "Iluminación",
    unit: "ud",
    stock: 3,
    minStock: 4,
    location: "D-01",
    supplier: "ARRI",
    partNumber: "SKY-60-BI",
    unitPrice: 1890,
  },
  {
    code: "ILU-LAM12",
    name: "Lámpara de foco 100 W LED",
    description:
      "Lámpula LED 100 W 3200 K para foco de plató, casquillo GX5,3.",
    category: "Iluminación",
    unit: "ud",
    stock: 10,
    minStock: 6,
    location: "D-02",
    supplier: "ARRI",
    partNumber: "LED-100-32",
    unitPrice: 74.5,
  },
  {
    code: "VEN-08012",
    name: "Ventilador axial 80 mm 12 V",
    description:
      "Ventilador de rack 80×80×25 mm, 12 V DC, rodamiento de bolas.",
    category: "Mecánica",
    unit: "ud",
    stock: 6,
    minStock: 6,
    location: "E-02",
    supplier: "ebm-papst",
    partNumber: "8414NH3",
    unitPrice: 18.7,
  },
  {
    code: "LIM-70014",
    name: "Limpiador de contactos 200 ml",
    description: "Aerosol de limpieza de contactos electrónicos y conectores.",
    category: "Consumibles",
    unit: "ud",
    stock: 9,
    minStock: 6,
    location: "D-04",
    supplier: "Kontakt Chemie",
    partNumber: "CK-200",
    unitPrice: 7.25,
  },
  {
    code: "HER-90003",
    name: "Pinza de precisión ESD",
    description: "Pinza antiestática de punta fina para trabajo en tarjetas.",
    category: "Herramientas",
    unit: "ud",
    stock: 7,
    minStock: 4,
    location: "F-01",
    supplier: "Wera",
    unitPrice: 12.5,
  },
];

/** Compatibilidad repuesto → equipos (los repuestos curados la llevan aquí). */
export const COMPATIBILITY: Record<string, string[]> = {
  "ALI-24015": ["EQ-001", "EQ-004"],
  "BAT-19001": ["EQ-001"],
  "VID-SDI30": ["EQ-003", "EQ-004"],
  "VID-BNC01": ["EQ-003", "EQ-004", "EQ-006"],
  "VID-CAR04": ["EQ-003"],
  "CAM-FIL09": ["EQ-001"],
  "CAM-VF01": ["EQ-001"],
  "AUD-XLR10": ["EQ-002", "EQ-003"],
  "AUD-CAP02": ["EQ-001"],
  "AUD-AUR01": ["EQ-002", "EQ-003"],
  "ILU-LED60": ["EQ-005"],
  "ILU-LAM12": ["EQ-005"],
  "VEN-08012": ["EQ-004", "EQ-006"],
  "LIM-70014": ["EQ-001", "EQ-006"],
  "HER-90003": [],
};

/** Repuestos de reposición: completan el almacén hasta las 8 categorías. */
export const EXTRA_PARTS: SeedPart[] = [
  {
    code: "VID-SDI15",
    name: "Cable SDI 12G 15 m",
    description: "Coaxial 75 Ω certificado 12G-SDI, 15 m con BNC montados.",
    category: "Conectividad",
    unit: "ud",
    stock: 9,
    minStock: 6,
    location: "C-01",
    supplier: "Belden",
    partNumber: "1694A-15",
    unitPrice: 38.2,
    compatibleWith: ["EQ-003", "EQ-004"],
  },
  {
    code: "VID-HDM20",
    name: "Cable HDMI óptico 20 m",
    description:
      "Cable HDMI activo con fibra óptica, 20 m, para puestos de grafismo.",
    category: "Conectividad",
    unit: "ud",
    stock: 4,
    minStock: 4,
    location: "C-03",
    supplier: "Kramer",
    partNumber: "CLS-AOCH-20",
    unitPrice: 112,
    compatibleWith: ["EQ-003", "EQ-020"],
  },
  {
    code: "VID-FIB10",
    name: "Latiguillo de fibra LC 10 m",
    description: "Latiguillo monomodo LC-LC de 10 m para el rack central.",
    category: "Conectividad",
    unit: "ud",
    stock: 12,
    minStock: 8,
    location: "C-07",
    supplier: "Neutrik",
    partNumber: "NFO-LC-10",
    unitPrice: 27.5,
    compatibleWith: ["EQ-004", "EQ-013"],
  },
  {
    code: "VID-SFP10",
    name: "Módulo SFP+ 10G SR",
    description: "Óptica SFP+ de 10 Gbps para los enlaces del rack central.",
    category: "Conectividad",
    unit: "ud",
    stock: 3,
    minStock: 6,
    location: "A-09",
    supplier: "Cisco",
    partNumber: "SFP-10G-SR",
    unitPrice: 168,
    compatibleWith: ["EQ-016"],
  },
  {
    code: "CAM-BAT90",
    name: "Batería de plato V-Mount 98 Wh",
    description: "Batería compacta 98 Wh para cámaras de hombro y ENG.",
    category: "Alimentación",
    unit: "ud",
    stock: 7,
    minStock: 6,
    location: "B-02",
    supplier: "IDX",
    partNumber: "DUO-C98",
    unitPrice: 249,
    compatibleWith: ["EQ-007", "EQ-008"],
  },
  {
    code: "CAM-OPT62",
    name: "Tapa de objetivo 62 mm",
    description:
      "Tapa frontal de 62 mm con cordón para las ópticas de estudio.",
    category: "Consumibles",
    unit: "ud",
    stock: 6,
    minStock: 4,
    location: "D-05",
    supplier: "Canon",
    partNumber: "LC-62",
    unitPrice: 9.9,
    compatibleWith: ["EQ-009"],
  },
  {
    code: "AUD-XLR03",
    name: "Cable XLR 3 m",
    description: "Cable de microfonía XLR macho-hembra de 3 m.",
    category: "Audio",
    unit: "ud",
    stock: 18,
    minStock: 10,
    location: "C-04",
    supplier: "Klotz",
    partNumber: "MY3XLR",
    unitPrice: 14.2,
    compatibleWith: ["EQ-011", "EQ-012"],
  },
  {
    code: "AUD-POP01",
    name: "Antiviento de micrófono de caña",
    description: "Antiviento con peluche para caña de exterior.",
    category: "Audio",
    unit: "ud",
    stock: 4,
    minStock: 3,
    location: "D-06",
    supplier: "Rycote",
    partNumber: "WS-4",
    unitPrice: 79,
    compatibleWith: ["EQ-022"],
  },
  {
    code: "AUD-PIL02",
    name: "Pilas AA recargables (par)",
    description:
      "Par de pilas AA de níquel-metal hidruro de baja autodescarga.",
    category: "Alimentación",
    unit: "par",
    stock: 22,
    minStock: 12,
    location: "D-03",
    supplier: "Panasonic",
    partNumber: "ENELOOP-AA",
    unitPrice: 11.5,
    compatibleWith: ["EQ-010", "EQ-012"],
  },
  {
    code: "AUD-JACK01",
    name: "Latiguillo jack 6,3 mm 2 m",
    description: "Latiguillo de audio jack 6,3 mm mono de 2 m.",
    category: "Audio",
    unit: "ud",
    stock: 0,
    minStock: 6,
    location: "C-08",
    supplier: "Neutrik",
    partNumber: "NP2X-2",
    unitPrice: 12.8,
    compatibleWith: ["EQ-011"],
  },
  {
    code: "ILU-DMX05",
    name: "Cable DMX 5 m",
    description: "Cable DMX 512 de 5 m con conectores XLR de 5 pines.",
    category: "Conectividad",
    unit: "ud",
    stock: 11,
    minStock: 6,
    location: "D-07",
    supplier: "Eurolite",
    partNumber: "DMX-5",
    unitPrice: 16.4,
    compatibleWith: ["EQ-005", "EQ-023"],
  },
  {
    code: "ILU-BAL01",
    name: "Balasto LED 100 W",
    description: "Driver/balasto de repuesto para focos LED de plató.",
    category: "Iluminación",
    unit: "ud",
    stock: 3,
    minStock: 2,
    location: "D-08",
    supplier: "ARRI",
    partNumber: "BAL-100",
    unitPrice: 168,
    compatibleWith: ["EQ-005", "EQ-023"],
  },
  {
    code: "ILU-DIF01",
    name: "Difusor de panel 60×60",
    description: "Difusor textil de 60×60 cm para paneles LED.",
    category: "Iluminación",
    unit: "ud",
    stock: 5,
    minStock: 3,
    location: "D-09",
    supplier: "ARRI",
    partNumber: "DIFF-6060",
    unitPrice: 96,
    compatibleWith: ["EQ-005"],
  },
  {
    code: "MEC-CAST",
    name: 'Rueda de trípode 3/8"',
    description: "Juego de ruedas con freno para trípode de estudio.",
    category: "Mecánica",
    unit: "ud",
    stock: 6,
    minStock: 3,
    location: "F-05",
    supplier: "Manfrotto",
    partNumber: "100G",
    unitPrice: 18,
    compatibleWith: ["EQ-024"],
  },
  {
    code: "MEC-PINZA",
    name: "Pinza de plató con pasador",
    description: "Pinza de agarre para tubo y estructura de plató.",
    category: "Mecánica",
    unit: "ud",
    stock: 9,
    minStock: 6,
    location: "F-04",
    supplier: "Manfrotto",
    partNumber: "035",
    unitPrice: 29.9,
    compatibleWith: [],
  },
  {
    code: "VID-MON24",
    name: 'Monitor de realización 24"',
    description: "Monitor de 24 pulgadas con entradas 12G-SDI y HDMI.",
    category: "Vídeo y cámaras",
    unit: "ud",
    stock: 2,
    minStock: 4,
    location: "B-07",
    supplier: "Barco",
    partNumber: "MDSC-8424",
    unitPrice: 2450,
    compatibleWith: ["EQ-003", "EQ-020"],
  },
  {
    code: "VID-SPL02",
    name: "Distribuidor SDI 1×4",
    description:
      "Repartidor de señal SDI con reclocking, 1 entrada y 4 salidas.",
    category: "Vídeo y cámaras",
    unit: "ud",
    stock: 1,
    minStock: 2,
    location: "A-08",
    supplier: "Blackmagic",
    partNumber: "SPL-1X4",
    unitPrice: 320,
    compatibleWith: ["EQ-004", "EQ-013"],
  },
  {
    code: "VID-TAR4K",
    name: "Tarjeta de entrada 12G-SDI",
    description:
      "Tarjeta de entrada 12G-SDI para el conmutador de realización.",
    category: "Vídeo y cámaras",
    unit: "ud",
    stock: 1,
    minStock: 1,
    location: "A-07",
    supplier: "Ross Video",
    partNumber: "CC-12G-IN",
    unitPrice: 1180,
    compatibleWith: ["EQ-003"],
  },
  {
    code: "RED-PATCH",
    name: "Panel de parcheo 6A 24 puertos",
    description: "Panel de parcheo categoría 6A de 24 puertos para el rack.",
    category: "Conectividad",
    unit: "ud",
    stock: 2,
    minStock: 2,
    location: "E-01",
    supplier: "Panduit",
    partNumber: "CP24-6A",
    unitPrice: 178,
    compatibleWith: ["EQ-016"],
  },
  {
    code: "RED-ANALI",
    name: "Analizador de red portátil",
    description: "Comprobador de cableado y red para los enlaces de control.",
    category: "Herramientas",
    unit: "ud",
    stock: 1,
    minStock: 1,
    location: "F-02",
    supplier: "Fluke",
    partNumber: "LRAT-2000",
    unitPrice: 1240,
    compatibleWith: ["EQ-016"],
  },
  {
    code: "ENE-SAI01",
    name: "Batería de SAI 12 V 9 Ah",
    description: "Batería de repuesto para el SAI del rack central.",
    category: "Alimentación",
    unit: "ud",
    stock: 4,
    minStock: 4,
    location: "E-03",
    supplier: "APC",
    partNumber: "RBC-9",
    unitPrice: 89,
    compatibleWith: ["EQ-017"],
  },
  {
    code: "ENE-VENT12",
    name: "Ventilador de rack 120 mm",
    description: "Ventilador de 120 mm a 230 V para el fondo del rack.",
    category: "Mecánica",
    unit: "ud",
    stock: 5,
    minStock: 3,
    location: "E-02",
    supplier: "ebm-papst",
    partNumber: "4650N",
    unitPrice: 42,
    compatibleWith: ["EQ-004", "EQ-017"],
  },
  {
    code: "CON-ALCO2",
    name: "Alcohol isopropílico 250 ml",
    description: "Alcohol isopropílico para limpieza de contactos y ópticas.",
    category: "Consumibles",
    unit: "ud",
    stock: 12,
    minStock: 6,
    location: "D-04",
    supplier: "Kontakt Chemie",
    partNumber: "IPA-250",
    unitPrice: 9.4,
    compatibleWith: ["EQ-015"],
  },
  {
    code: "CON-GUANT",
    name: "Guantes antiestáticos (caja de 100)",
    description: "Guantes de nitrilo antiestáticos para manipular tarjetas.",
    category: "Consumibles",
    unit: "caja",
    stock: 3,
    minStock: 3,
    location: "D-10",
    supplier: "RS Pro",
    partNumber: "ESD-100",
    unitPrice: 22,
    compatibleWith: [],
  },
  {
    code: "CON-VELCR",
    name: "Bridas y velcro para cableado",
    description:
      "Rollo de velcro y bridas reutilizables para el cableado de plató.",
    category: "Consumibles",
    unit: "ud",
    stock: 25,
    minStock: 15,
    location: "D-11",
    supplier: "HellermannTyton",
    partNumber: "VEL-20",
    unitPrice: 6.8,
    compatibleWith: [],
  },
  {
    code: "HER-TES01",
    name: "Multímetro de mano",
    description: "Multímetro de mano con medida de continuidad y capacitancia.",
    category: "Herramientas",
    unit: "ud",
    stock: 2,
    minStock: 2,
    location: "F-06",
    supplier: "Fluke",
    partNumber: "117",
    unitPrice: 189,
    compatibleWith: [],
  },
  {
    code: "HER-SOLD1",
    name: "Estación de soldadura 60 W",
    description:
      "Estación de soldadura con control de temperatura para el banco.",
    category: "Herramientas",
    unit: "ud",
    stock: 1,
    minStock: 1,
    location: "F-07",
    supplier: "Weller",
    partNumber: "WE1010",
    unitPrice: 145,
    compatibleWith: [],
  },
  {
    code: "VID-SPLFIB",
    name: "Kit de limpieza de conectores ópticos",
    description: "Kit de limpieza y comprobación de conectores LEMO y LC.",
    category: "Consumibles",
    unit: "ud",
    stock: 2,
    minStock: 2,
    location: "F-08",
    supplier: "Thorlabs",
    partNumber: "FC-KIT",
    unitPrice: 210,
    compatibleWith: ["EQ-013"],
  },
];

export const ALL_PARTS: SeedPart[] = [...SEED_PARTS, ...EXTRA_PARTS];

/* ------------------------------------------------------------------ */
/* Inventario de equipos                                               */
/* ------------------------------------------------------------------ */

export interface SeedEquipment {
  code: string;
  brand: string;
  name: string;
  model: string;
  location: string;
  description?: string;
  serialNumber: string;
  supplier: string;
  /** Antigüedad del alta, en meses (mantiene la muestra realista). */
  purchaseMonthsAgo: number;
  warrantyMonths: number;
  maintenanceIntervalDays: number;
  /** true = el plan va con la última revisión vencida (para la demo). */
  late?: boolean;
  /** Meses desde la baja del equipo (si ya no está en servicio). */
  decommissionMonthsAgo?: number;
  /** Familia del equipo; solo se usa para generar incidencias verosímiles. */
  kind: EquipmentKind;
}

/** Equipos audiovisuales de ejemplo: cámaras, realización, rack e iluminación. */
export const SEED_EQUIPMENT: SeedEquipment[] = [
  {
    code: "EQ-001",
    brand: "Sony",
    name: "Cámara de estudio",
    model: "HDC-3500",
    location: "Plató 1",
    serialNumber: "HDC3500-2505-0147",
    supplier: "Sony Professional",
    purchaseMonthsAgo: 17,
    warrantyMonths: 24, // garantía vigente
    maintenanceIntervalDays: 180,
    kind: "camara",
  },
  {
    code: "EQ-002",
    brand: "Riedel",
    name: "Intercom de realización",
    model: "Bolero",
    location: "Sala de realización",
    serialNumber: "BLR-2302-8821",
    supplier: "Riedel ES",
    purchaseMonthsAgo: 44,
    warrantyMonths: 24, // garantía caducada
    maintenanceIntervalDays: 365,
    late: true, // revisión anual vencida
    kind: "audio",
  },
  {
    code: "EQ-003",
    brand: "Ross",
    name: "Conmutador de realización",
    model: "Carbonite Ultra",
    location: "Sala de realización",
    serialNumber: "CU-2409-3310",
    supplier: "Ross Video Ibérica",
    purchaseMonthsAgo: 25,
    warrantyMonths: 60, // 5 años de garantía
    maintenanceIntervalDays: 180,
    kind: "video",
  },
  {
    code: "EQ-004",
    brand: "Evertz",
    name: "Router de vídeo",
    model: "7800FR 128×128",
    location: "Rack central",
    serialNumber: "7800FR-2203-0064",
    supplier: "Evertz Europe",
    purchaseMonthsAgo: 55,
    warrantyMonths: 24, // garantía caducada
    maintenanceIntervalDays: 90, // revisión trimestral → vencida en la demo
    late: true,
    kind: "video",
  },
  {
    code: "EQ-005",
    brand: "ARRI",
    name: "Panel LED de plató",
    model: "SkyPanel S60-C",
    location: "Plató 2",
    serialNumber: "S60C-2601-1192",
    supplier: "ARRI Cine y TV",
    purchaseMonthsAgo: 9,
    warrantyMonths: 12,
    maintenanceIntervalDays: 365,
    kind: "iluminacion",
  },
  {
    code: "EQ-006",
    brand: "Tektronix",
    name: "Monitor de forma de onda",
    model: "WFM5200",
    location: "Sala de control",
    serialNumber: "WFM5200-2106-5507",
    supplier: "Tektronix Ibérica",
    purchaseMonthsAgo: 64,
    warrantyMonths: 36, // garantía caducada
    maintenanceIntervalDays: 365,
    late: true,
    kind: "video",
  },
];

/** Resto del inventario: unidades móviles, plató 3, postproducción y rack. */
export const EXTRA_EQUIPMENT: SeedEquipment[] = [
  {
    code: "EQ-007",
    brand: "Sony",
    name: "Cámara ENG",
    model: "PXW-Z750",
    location: "Unidad móvil 1",
    serialNumber: "PXWZ750-2403-1180",
    supplier: "Sony Professional",
    purchaseMonthsAgo: 22,
    warrantyMonths: 24,
    maintenanceIntervalDays: 180,
    kind: "camara",
  },
  {
    code: "EQ-008",
    brand: "Blackmagic",
    name: "Cámara de estudio",
    model: "URSA Broadcast G2",
    location: "Plató 3",
    serialNumber: "URSA-2311-4471",
    supplier: "Blackmagic Design",
    purchaseMonthsAgo: 30,
    warrantyMonths: 24,
    maintenanceIntervalDays: 180,
    kind: "camara",
  },
  {
    code: "EQ-009",
    brand: "Canon",
    name: "Objetivo de estudio",
    model: "CJ45ex9.7B",
    location: "Plató 1",
    serialNumber: "CJ45-2209-7788",
    supplier: "Canon España",
    purchaseMonthsAgo: 46,
    warrantyMonths: 24,
    maintenanceIntervalDays: 365,
    kind: "camara",
  },
  {
    code: "EQ-010",
    brand: "Sennheiser",
    name: "Sistema de microfonía inalámbrica",
    model: "EW-DX",
    location: "Plató 2",
    serialNumber: "EWDX-2501-9931",
    supplier: "Sennheiser Ibérica",
    purchaseMonthsAgo: 12,
    warrantyMonths: 24,
    maintenanceIntervalDays: 365,
    kind: "audio",
  },
  {
    code: "EQ-011",
    brand: "Yamaha",
    name: "Mesa de mezclas de audio",
    model: "DM7",
    location: "Sala de audio",
    serialNumber: "DM7-2405-2210",
    supplier: "Yamaha Pro Audio",
    purchaseMonthsAgo: 18,
    warrantyMonths: 36,
    maintenanceIntervalDays: 365,
    kind: "audio",
  },
  {
    code: "EQ-012",
    brand: "Shure",
    name: "Micrófono de solapa",
    model: "Axient Digital",
    location: "Plató 3",
    serialNumber: "AXT-2308-6640",
    supplier: "Shure Iberia",
    purchaseMonthsAgo: 34,
    warrantyMonths: 24,
    maintenanceIntervalDays: 365,
    late: true,
    kind: "audio",
  },
  {
    code: "EQ-013",
    brand: "Evertz",
    name: "Generador de sincronía",
    model: "SPG 5600",
    location: "Rack central",
    serialNumber: "SPG-2104-3390",
    supplier: "Evertz Europe",
    purchaseMonthsAgo: 62,
    warrantyMonths: 36,
    maintenanceIntervalDays: 365,
    late: true,
    kind: "video",
  },
  {
    code: "EQ-014",
    brand: "Lawo",
    name: "Matriz de audio",
    model: "Nova",
    location: "Sala de control",
    serialNumber: "NOVA-2202-0143",
    supplier: "Lawo AG",
    purchaseMonthsAgo: 52,
    warrantyMonths: 24,
    maintenanceIntervalDays: 365,
    kind: "audio",
  },
  {
    code: "EQ-015",
    brand: "Avid",
    name: "Puesto de edición",
    model: "Media Composer",
    location: "Postproducción 1",
    serialNumber: "MC-2506-8812",
    supplier: "Avid Technology",
    purchaseMonthsAgo: 10,
    warrantyMonths: 12,
    maintenanceIntervalDays: 365,
    kind: "informatica",
  },
  {
    code: "EQ-016",
    brand: "Netgear",
    name: "Conmutador de red 10 GbE",
    model: "M4300",
    location: "Rack central",
    serialNumber: "M4300-2410-5521",
    supplier: "Netgear",
    purchaseMonthsAgo: 20,
    warrantyMonths: 60,
    maintenanceIntervalDays: 365,
    kind: "red",
  },
  {
    code: "EQ-017",
    brand: "APC",
    name: "SAI de rack",
    model: "Smart-UPS 3000",
    location: "Rack central",
    serialNumber: "SU3000-2005-7712",
    supplier: "APC by Schneider",
    purchaseMonthsAgo: 68,
    warrantyMonths: 36,
    maintenanceIntervalDays: 180,
    late: true,
    kind: "energia",
  },
  {
    code: "EQ-018",
    brand: "Telestream",
    name: "Grabador de señales",
    model: "Lightspeed Live",
    location: "Sala de control",
    serialNumber: "LS-2207-9914",
    supplier: "Telestream",
    purchaseMonthsAgo: 45,
    warrantyMonths: 24,
    maintenanceIntervalDays: 180,
    kind: "video",
  },
  {
    code: "EQ-019",
    brand: "Panasonic",
    name: "Cámara PTZ",
    model: "AW-UE150",
    location: "Plató 2",
    serialNumber: "UE150-2602-3345",
    supplier: "Panasonic Pro AV",
    purchaseMonthsAgo: 8,
    warrantyMonths: 36,
    maintenanceIntervalDays: 365,
    kind: "camara",
  },
  {
    code: "EQ-020",
    brand: "Barco",
    name: "Monitor de realización",
    model: 'MDSC-8424 24"',
    location: "Sala de realización",
    serialNumber: "MDSC-2312-1188",
    supplier: "Barco",
    purchaseMonthsAgo: 28,
    warrantyMonths: 36,
    maintenanceIntervalDays: 365,
    kind: "video",
  },
  {
    code: "EQ-021",
    brand: "Grass Valley",
    name: "Servidor de vídeo",
    model: "K2 Summit",
    location: "Sala de control",
    serialNumber: "K2-1909-4402",
    supplier: "Grass Valley",
    purchaseMonthsAgo: 74,
    warrantyMonths: 24,
    maintenanceIntervalDays: 180,
    late: true,
    kind: "video",
  },
  {
    code: "EQ-022",
    brand: "DPA",
    name: "Micrófono de caña",
    model: "4017",
    location: "Plató 1",
    serialNumber: "DPA-2503-2299",
    supplier: "DPA Microphones",
    purchaseMonthsAgo: 14,
    warrantyMonths: 24,
    maintenanceIntervalDays: 365,
    kind: "audio",
  },
  {
    code: "EQ-023",
    brand: "Litepanels",
    name: "Foco LED de plató",
    model: "Gemini 2x1",
    location: "Plató 3",
    serialNumber: "GEM-2404-6677",
    supplier: "Litepanels",
    purchaseMonthsAgo: 16,
    warrantyMonths: 24,
    maintenanceIntervalDays: 365,
    kind: "iluminacion",
  },
  {
    code: "EQ-024",
    brand: "Manfrotto",
    name: "Trípode de cámara",
    model: "546B",
    location: "Unidad móvil 2",
    serialNumber: "546B-1801-3320",
    supplier: "Manfrotto",
    purchaseMonthsAgo: 80,
    warrantyMonths: 24,
    maintenanceIntervalDays: 365,
    late: true,
    kind: "mecanica",
  },
  {
    code: "EQ-025",
    brand: "JVC",
    name: "Monitor de confianza",
    model: 'TM-1400 14"',
    location: "Almacén",
    description: "Retirado del servicio; se conserva como repuesto de plató.",
    serialNumber: "TM1400-1205-0091",
    supplier: "JVC Professional",
    purchaseMonthsAgo: 150,
    warrantyMonths: 24,
    maintenanceIntervalDays: 365,
    decommissionMonthsAgo: 30,
    kind: "video",
  },
];

export const ALL_EQUIPMENT: SeedEquipment[] = [...SEED_EQUIPMENT, ...EXTRA_EQUIPMENT];

/* ------------------------------------------------------------------ */
/* Textos de la muestra                                                */
/* ------------------------------------------------------------------ */

/** Quién notifica: plató, realización, audio, exteriores y postproducción. */
export const REPORTERS: { name: string; role: string }[] = [
  { name: "Laura Peña", role: "Realización" },
  { name: "Marcos Vega", role: "Sala de realización" },
  { name: "Sandra Ruiz", role: "Cámara" },
  { name: "Nuria Cano", role: "Servicios técnicos" },
  { name: "Iván Torres", role: "Iluminación" },
  { name: "Jorge Luna", role: "Servicios técnicos" },
  { name: "Alba Moreno", role: "Producción" },
  { name: "Diego Herrera", role: "Sonido" },
  { name: "Paula Iglesias", role: "Regiduría" },
  { name: "Raúl Nieto", role: "Postproducción" },
  { name: "Carmen Ortiz", role: "Plató 2" },
  { name: "Sergio Bravo", role: "Mantenimiento" },
  { name: "Marta Soler", role: "Documentales" },
  { name: "Adrián Castro", role: "Deportes" },
  { name: "Lucía Ferrer", role: "Informativos" },
  { name: "Hugo Salas", role: "Exteriores" },
  { name: "Rocío Gil", role: "Maquillaje y vestuario" },
  { name: "Elena Vidal", role: "Coordinación" },
];

/**
 * El equipo del taller que trae la muestra: quién coordina y quién está en el
 * día a día.
 *
 * Son fichas del directorio, no cuentas: entran como miembros para que el
 * reparto de trabajo, los filtros por persona y la lista de Usuarios tengan a
 * quién apuntar desde el primer día, pero **no traen credenciales** —nadie
 * puede entrar con ellas—. Quien se dé de alta de verdad lo hace con su propio
 * correo, y el administrador le crea su cuenta desde Usuarios.
 *
 * El correo va en un dominio de ejemplo a propósito: así no coincide con la
 * dirección real de nadie y no bloquea el alta de esa persona más adelante —un
 * correo solo se puede ocupar una vez—.
 */
export const SAMPLE_TEAM: {
  name: string;
  email: string;
  /** Quien coordina el taller; el resto, técnicos. Nunca un administrador. */
  role: "manager" | "technician";
  position: string;
  location: string;
  phone?: string;
}[] = [
  {
    name: "Elena Vidal",
    email: "elena.vidal@ejemplo.es",
    role: "manager",
    position: "Coordinación",
    location: "Sala de realización",
    phone: "+34 600 118 240",
  },
  {
    name: "Nuria Cano",
    email: "nuria.cano@ejemplo.es",
    role: "technician",
    position: "Servicios técnicos",
    location: "Rack central",
  },
  {
    name: "Iván Torres",
    email: "ivan.torres@ejemplo.es",
    role: "technician",
    position: "Iluminación",
    location: "Plató 2",
  },
  {
    name: "Sergio Bravo",
    email: "sergio.bravo@ejemplo.es",
    role: "technician",
    position: "Mantenimiento",
    location: "Almacén",
  },
  {
    name: "Diego Herrera",
    email: "diego.herrera@ejemplo.es",
    role: "technician",
    position: "Sonido",
    location: "Sala de audio",
  },
  {
    name: "Sandra Ruiz",
    email: "sandra.ruiz@ejemplo.es",
    role: "technician",
    position: "Cámara",
    location: "Plató 1",
  },
  {
    name: "Marcos Vega",
    email: "marcos.vega@ejemplo.es",
    role: "technician",
    position: "Realización",
    location: "Sala de control",
  },
  {
    name: "Raúl Nieto",
    email: "raul.nieto@ejemplo.es",
    role: "technician",
    position: "Postproducción",
    location: "Postproducción 1",
    phone: "+34 600 118 265",
  },
];

/** Técnicos de ejemplo; se usan si el taller aún no tiene usuarios propios. */
export const MOCK_TECHS = [
  "Iván Torres",
  "Nuria Cano",
  "Sergio Bravo",
  "Diego Herrera",
  "Raúl Nieto",
  "Paula Iglesias",
];

/** Averías verosímiles según la familia del equipo averiado. */
export const FAILURES: Record<EquipmentKind, string[]> = {
  camara: [
    "La imagen pierde sincronía y aparece un parpadeo en el multiviewer durante el directo.",
    "El obturador se queda bloqueado tras un cambio de formato y no responde al mando.",
    "El visor muestra interferencias y el enfoque se va al mover el cable de cámara.",
  ],
  audio: [
    "Se oye un zumbido constante en el canal 2 que sube al abrir el fader.",
    "El receptor se desincroniza y hay microcortes al alejarse más de diez metros.",
    "Un canal no da retorno; en realización no llega la señal de intercom.",
  ],
  video: [
    "Una salida se queda en negro; al reiniciar vuelve y vuelve a caer en unos minutos.",
    "Aparecen artefactos de bloque en la señal de una de las entradas del conmutador.",
    "La señal no conmuta cuando toca y se pierde el primer fotograma del plano.",
  ],
  red: [
    "El puerto enlaza a 1 Gb en vez de 10 Gb y provoca caídas en la red de control.",
    "Se pierden paquetes cuando coinciden varias transferencias grandes al servidor.",
  ],
  energia: [
    "El SAI pasa a batería sin motivo y la carga dura muy pocos minutos.",
    "El equipo se apaga solo en caliente; moviendo el cable de red vuelve a arrancar.",
    "Huele a sobrecalentamiento en la fuente y el ventilador hace más ruido de lo normal.",
  ],
  iluminacion: [
    "Un grupo de LED no enciende; el resto del panel responde bien.",
    "El foco no mantiene la intensidad y se queda al 50 % a los pocos minutos.",
    "La temperatura de color salta sola entre 3200 K y 5600 K sin tocar la mesa.",
  ],
  informatica: [
    "El programa se cierra solo al exportar y no guarda el proyecto.",
    "Arranca muy lento y avisa de que el disco de trabajo está casi lleno.",
  ],
  mecanica: [
    "El movimiento de pan se atasca en el tramo final del recorrido.",
    "El freno no fija la cámara y la cabeza se desliza al inclinar.",
  ],
};

/** Incidencias sin equipo del inventario: material suelto de plató. */
export const STRAY_EQUIPMENT: { label: string; model: string; kind: EquipmentKind }[] =
  [
    { label: "Monitor de plató", model: "Sony LMD-2440", kind: "video" },
    { label: "Degradador de luz", model: "Showtec 4000", kind: "iluminacion" },
    { label: "Radioenlace móvil", model: "Vislink MICRO HD", kind: "video" },
    { label: "Trípode de cámara", model: "Manfrotto 546B", kind: "mecanica" },
    { label: "Grupo electrógeno", model: "Honda EU70is", kind: "energia" },
  ];

export const ASSIGN_NOTES = [
  "Asignada por coordinación.",
  "Autoasignada por el técnico.",
  "Tomada al terminar el turno anterior.",
];

export const WORKSHOP_NOTES = [
  "Derivada a taller para revisión en el banco.",
  "Entra a taller: hay que desmontar la carcasa.",
  "A taller: el fallo no se reproduce en el plató.",
];

export const RESOLUTIONS = [
  "Se sustituyó la pieza y el equipo quedó en pruebas una hora sin fallos.",
  "Reparado en el banco: soldadura rehecha y conexión asegurada con termorretráctil.",
  "Se cambió la fuente por una de repuesto y se comprobó la alimentación en carga.",
  "Limpieza de contactos y ventilación; vuelve a funcionar dentro de especificación.",
  "Se actualizó el firmware y se recalibró; sin avisos tras el reinicio.",
  "Conector de campo sustituido y señal verificada con el monitor de forma de onda.",
  "Se reasentó el módulo en el rack y se comprobó sujeción y temperatura.",
  "Se ajustó el mecanismo y se probó el recorrido completo en los dos sentidos.",
];

export const UNRESOLVED_NOTES = [
  "No se pudo reproducir el fallo; el equipo queda en seguimiento.",
  "Esperando repuesto del proveedor: se cierra sin resolución por ahora.",
  "El fallo está en el bloque principal y el coste supera el valor del equipo.",
  "Avería intermitente: se prueba en el próximo directo para localizarla.",
];

/** Documentos que se van anexando a una incidencia durante su ciclo de vida. */
export const INCIDENT_DOCUMENTS = [
  "Reporte técnico.pdf",
  "Fotos del daño.jpg",
  "Presupuesto de reparación.pdf",
  "Albarán de repuestos.pdf",
  "Manual de servicio.pdf",
  "Parte de intervención.pdf",
  "Acta de baja.pdf",
];

/** Comentario opcional que acompaña a un documento anexado. */
export const DOCUMENT_NOTES = [
  "Adjuntado por el técnico al verificar la incidencia.",
  "Copia para el expediente del equipo.",
  "Documento aportado por el proveedor.",
  "Incluye las fotos del estado antes de la reparación.",
];

/** Notas fechadas que se generan a lo largo del ciclo de vida. */
export const LIFECYCLE_NOTES = [
  "Diagnóstico en curso: se comprueba el cableado de señal.",
  "Pieza pedida al proveedor, pendiente de recepción.",
  "Se sustituye el módulo de alimentación y se prueba en banco.",
  "Queda a la espera de presupuesto para la reparación completa.",
  "Revisado con el equipo: se acuerda priorizar esta incidencia.",
  "Verificado tras la reparación: vuelve a funcionar con normalidad.",
];

export const PREVENTIVE_TITLES = [
  "Revisión preventiva semestral",
  "Revisión preventiva anual",
  "Limpieza y comprobación preventiva",
  "Revisión trimestral del equipo",
];

export const PREVENTIVE_NOTES = [
  "Limpieza de óptica y ventilación; comprobación de alimentación y temperaturas.",
  "Test de señales, apriete de conectores y revisión del cableado del rack.",
  "Calibración de niveles y comprobación de baterías y respaldos.",
  "Revisión del plan de mantenimiento: sin incidencias destacables.",
];

/** Peticiones de repuestos: quién pide y para qué equipo. */
export const REQUESTERS: { name: string; team: string }[] = [
  { name: "Sandra Ruiz", team: "Cámara" },
  { name: "Marcos Vega", team: "Realización" },
  { name: "Nuria Cano", team: "Servicios técnicos" },
  { name: "Iván Torres", team: "Iluminación" },
  { name: "Jorge Luna", team: "Servicios técnicos" },
  { name: "Diego Herrera", team: "Sonido" },
  { name: "Marta Soler", team: "Documentales" },
  { name: "Hugo Salas", team: "Exteriores" },
  { name: "Adrián Castro", team: "Deportes" },
  { name: "Lucía Ferrer", team: "Informativos" },
  { name: "Carmen Ortiz", team: "Plató 2" },
  { name: "Raúl Nieto", team: "Postproducción" },
];

export const REQUESTER_NOTES = [
  "Urge para el directo del sábado.",
  "El material se devuelve al terminar la grabación.",
  "No queda nada en el almacén, lo hemos comprobado.",
  "Es reposición de lo que se rompió en el rodaje de exteriores.",
  "Lo necesitamos para el mantenimiento preventivo del mes.",
  "Pedido para dejar el puesto completo antes de la próxima campaña.",
  "Lo pide el equipo de exteriores, no es para plató.",
];

/** Peticiones sin referencia: hay que buscar proveedor y precio. */
export const FREE_REQUESTS = [
  "Necesitamos 2 monitores de realización de 10 pulgadas con soporte VESA. Buen ángulo de visión y entrada SDI. Presupuesto orientativo 450 € por unidad y entrega en menos de una semana.",
  "Un cable HDMI óptico de 20 m certificado para 4K a 60 Hz, para el puesto de grafismo del plató 2.",
  "Sustituir la bandeja deslizante de 2U del rack central: el carril derecho está doblado.",
  "Dos sillas de realización con reposabrazos ajustables y ruedas blandas.",
  "Un maletín de transporte para el objetivo de estudio, con espuma troquelada a medida.",
  "Tres regletas de rack de 8 tomas con protección y amperímetro.",
  "Kit de limpieza de conectores ópticos LEMO para la unidad móvil 1.",
  "Un pedestal de cámara con columna y base de estudio para el plató 3.",
];

export const APPROVE_NOTES = [
  "Material apartado en el mostrador 1.",
  "Autorizado: hay stock suficiente para la entrega del lunes.",
  "Aprobado con cargo al presupuesto de mantenimiento del trimestre.",
  "Se entrega del almacén y se repone en el próximo pedido.",
];

/** Motivos de entrega: cómo salió el material del taller. */
export const DELIVERY_NOTES = [
  "Entregado en mano al técnico en el mostrador.",
  "Lo recoge el equipo de plató para el directo de la tarde.",
  "Va con la caja y el albarán firmado.",
  "Entregado y probado en el taller antes de salir.",
];

export const REJECT_NOTES = [
  "Sin presupuesto este trimestre: se revisa en enero.",
  "Ya se sustituyó el equipo, no hace falta el repuesto.",
  "Duplicada: se aprueba la petición anterior con el mismo material.",
  "Se descarta por incompatibilidad con el modelo instalado.",
];

/** Trabajo reciente: se queda en la cola del día a día. */
export const RECENT_DAYS = [0.2, 1, 3, 6, 12, 20, 30];
/** Histórico: lo que ya está terminado y en su mayoría archivado. */
export const OLD_DAYS = [60, 90, 140, 200, 300, 420, 560, 700, 900];
export const AGE_CYCLE = RECENT_DAYS.length + OLD_DAYS.length;

/**
 * Antigüedad de cada registro de la muestra: en cada vuelta entra trabajo
 * reciente (entre horas y un mes) y trabajo antiguo (de dos meses a más de dos
 * años). Con varias vueltas la muestra cubre la cola del día y el archivo.
 */
export function ageInDays(index: number): number {
  const cycle = Math.floor(index / AGE_CYCLE);
  const within = index % AGE_CYCLE;
  if (within < RECENT_DAYS.length) {
    return (RECENT_DAYS[within] ?? 5) + cycle * 4;
  }
  return (OLD_DAYS[within - RECENT_DAYS.length] ?? 200) + cycle * 240;
}

/** Corte entre «trabajo de la cola» y «histórico» (días). */
export const RECENT_LIMIT_DAYS = 50;

