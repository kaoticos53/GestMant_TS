import { useMemo, useState } from "react";
import {
  DEFAULT_LABEL_SIZE,
  labelSize,
  labelSvg,
  type LabelData,
  type LabelSizeId,
} from "@/lib/labelGenerator";

/**
 * Estado compartido para seleccionar tamaño de rollo, número de copias y
 * generar la vista previa SVG de una etiqueta térmica.
 */
export function useLabelPrintPreview({
  previewLabel,
  maxCopies,
}: {
  previewLabel: LabelData | null;
  maxCopies: number;
}) {
  const [sizeId, setSizeId] = useState<LabelSizeId>(DEFAULT_LABEL_SIZE);
  const [copiesInput, setCopiesInput] = useState("1");

  const size = labelSize(sizeId);
  const previewSvg = useMemo(
    () => (previewLabel ? labelSvg(previewLabel, size) : ""),
    [previewLabel, size],
  );
  const previewSrc = useMemo(
    () =>
      previewSvg
        ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(previewSvg)}`
        : "",
    [previewSvg],
  );

  const parsedCopies = Number.parseInt(copiesInput, 10);
  const exceedsMax = Number.isFinite(parsedCopies) && parsedCopies > maxCopies;
  const copies = Number.isFinite(parsedCopies)
    ? Math.min(maxCopies, Math.max(1, parsedCopies))
    : 1;

  const normalizeCopiesOnBlur = () => {
    setCopiesInput(String(copies));
  };

  return {
    sizeId,
    setSizeId,
    copiesInput,
    setCopiesInput,
    size,
    previewSrc,
    exceedsMax,
    copies,
    normalizeCopiesOnBlur,
  };
}
