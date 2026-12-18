import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { api } from "@/convex/_generated/api";
import { getErrorMessage } from "@/lib/workshop";
import { useConvex } from "convex/react";
import { Camera, Loader2, QrCode, Search } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import type { SearchHit } from "../GlobalSearch";
import { buildSearchGroupsFromResponse } from "../search/helpers";

interface QuickScanDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelectResult: (result: SearchHit) => void;
}

interface BarcodeDetectorLike {
  detect(source: HTMLVideoElement): Promise<Array<{ rawValue?: string }>>;
}

export function QuickScanDialog({
  open,
  onOpenChange,
  onSelectResult,
}: QuickScanDialogProps) {
  const convex = useConvex();
  const [code, setCode] = useState("");
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<SearchHit[]>([]);
  const [cameraActive, setCameraActive] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const stopCamera = () => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    if (!open) {
      stopCamera();
      setCode("");
      setResults([]);
    }
    return () => stopCamera();
  }, [open]);

  const runLookup = async (rawCode: string) => {
    const query = rawCode.trim();
    if (!query) return;
    setSearching(true);
    try {
      const res = await convex.query(api.search.global, {
        query,
        limitPerGroup: 6,
      });
      const flat = buildSearchGroupsFromResponse(res).flatMap((g) => g.hits);
      setResults(flat);
      if (flat.length === 1) {
        onSelectResult(flat[0]);
        onOpenChange(false);
      } else if (flat.length === 0) {
        toast.info(`Sin coincidencias para «${query}».`);
      }
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setSearching(false);
    }
  };

  const startCameraScan = async () => {
    const DetectorCtor = (
      window as unknown as {
        BarcodeDetector?: new () => BarcodeDetectorLike;
      }
    ).BarcodeDetector;
    if (!DetectorCtor || !navigator.mediaDevices?.getUserMedia) {
      toast.info(
        "Tu navegador no soporta lectura directa por cámara. Usa un lector USB o escribe el código.",
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
      });
      streamRef.current = stream;
      setCameraActive(true);
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      const detector = new DetectorCtor();
      const timer = window.setInterval(async () => {
        if (!videoRef.current || !streamRef.current) {
          window.clearInterval(timer);
          return;
        }
        try {
          const hits = await detector.detect(videoRef.current);
          const raw = hits[0]?.rawValue?.trim();
          if (raw) {
            window.clearInterval(timer);
            stopCamera();
            setCode(raw);
            void runLookup(raw);
          }
        } catch {
          // frame no legible aún
        }
      }, 450);
    } catch (error) {
      stopCamera();
      toast.error(getErrorMessage(error));
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <QrCode className="size-4 text-primary" />
            Escáner rápido de equipos, repuestos o incidencias
          </DialogTitle>
          <DialogDescription>
            Escanea un QR / código de barras con la cámara o con un lector USB
            para abrir su ficha al instante.
          </DialogDescription>
        </DialogHeader>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void runLookup(code);
          }}
          className="flex gap-2"
        >
          <Input
            autoFocus
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="EQ-001, INC-0012, REP-100, S/N…"
          />
          <Button type="submit" disabled={searching || !code.trim()}>
            {searching ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Search className="size-4" />
            )}
          </Button>
        </form>

        <div className="flex justify-between gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="gap-1.5"
            onClick={() =>
              cameraActive ? stopCamera() : void startCameraScan()
            }
          >
            <Camera className="size-4" />
            {cameraActive ? "Detener cámara" : "Usar cámara"}
          </Button>
        </div>

        {cameraActive && (
          <div className="overflow-hidden rounded-lg border bg-black">
            <video
              ref={videoRef}
              playsInline
              muted
              className="aspect-video w-full object-cover"
            />
          </div>
        )}

        {results.length > 1 && (
          <ul className="max-h-56 divide-y overflow-y-auto rounded-lg border">
            {results.map((item) => (
              <li key={`${item.kind}:${item.id}`}>
                <button
                  type="button"
                  className="w-full px-3 py-2 text-left text-xs hover:bg-muted/50"
                  onClick={() => {
                    onSelectResult(item);
                    onOpenChange(false);
                  }}
                >
                  <p className="font-medium text-foreground">{item.title}</p>
                  {item.subtitle && (
                    <p className="text-muted-foreground">{item.subtitle}</p>
                  )}
                </button>
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}
