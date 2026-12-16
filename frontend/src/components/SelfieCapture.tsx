import { Camera, CheckCircle2, RotateCcw, Upload } from "lucide-react";
import { useEffect, useRef, useState, type ChangeEvent } from "react";

interface SelfieCaptureProps {
  capturedImage: string | null;
  onCapture: (dataUrl: string | null) => void;
  title?: string;
  helperText?: string;
}

export function SelfieCapture({
  capturedImage,
  onCapture,
  title = "Selfie de verificação",
  helperText = "Tire uma selfie nítida para confirmar sua identidade.",
}: SelfieCaptureProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);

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
    return () => {
      stopCamera();
    };
  }, []);

  const startCamera = async () => {
    setCameraError(null);
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia
    ) {
      setCameraError(
        "Câmera ao vivo indisponível neste navegador. Use o botão de enviar foto abaixo.",
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 480 }, height: { ideal: 480 } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
    } catch {
      setCameraError(
        "Não foi possível acessar a câmera. Permita o uso da câmera ou envie uma foto.",
      );
    }
  };

  useEffect(() => {
    if (cameraActive && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
    }
  }, [cameraActive]);

  const snapFromVideo = () => {
    const video = videoRef.current;
    if (!video) return;
    const width = video.videoWidth || 320;
    const height = video.videoHeight || 320;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, width, height);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
    stopCamera();
    onCapture(dataUrl);
  };

  const compressImageDataUrl = (rawDataUrl: string): Promise<string> => {
    return new Promise((resolve) => {
      const probe = document.createElement("canvas");
      if (!probe.getContext("2d")) {
        resolve(rawDataUrl);
        return;
      }

      let settled = false;
      const finish = (result: string) => {
        if (!settled) {
          settled = true;
          resolve(result);
        }
      };

      const fallbackTimer = window.setTimeout(() => finish(rawDataUrl), 500);
      const img = new Image();
      img.onload = () => {
        window.clearTimeout(fallbackTimer);
        const maxSide = 480;
        const width = img.naturalWidth || img.width;
        const height = img.naturalHeight || img.height;
        if (!width || !height) {
          finish(rawDataUrl);
          return;
        }
        const scale = Math.min(1, maxSide / Math.max(width, height));
        const targetW = Math.max(1, Math.round(width * scale));
        const targetH = Math.max(1, Math.round(height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          finish(rawDataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, targetW, targetH);
        finish(canvas.toDataURL("image/jpeg", 0.85));
      };
      img.onerror = () => {
        window.clearTimeout(fallbackTimer);
        finish(rawDataUrl);
      };
      img.src = rawDataUrl;
    });
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        const raw = reader.result;
        void compressImageDataUrl(raw).then((compressed) => {
          stopCamera();
          onCapture(compressed);
        });
      }
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  return (
    <div className="selfie-box">
      <div className="selfie-box__head">
        <span className="selfie-box__title">{title}</span>
        {capturedImage && (
          <span className="status-pill status-pill--success">
            <CheckCircle2 size={14} aria-hidden="true" />
            <span>Selfie pronta</span>
          </span>
        )}
      </div>
      <p className="selfie-box__helper">{helperText}</p>

      {capturedImage ? (
        <div className="selfie-preview">
          <img
            src={capturedImage}
            alt="Prévia da selfie capturada"
            className="selfie-preview__img"
          />
          <button
            type="button"
            className="btn-secondary btn-sm"
            onClick={() => onCapture(null)}
          >
            <RotateCcw size={15} aria-hidden="true" />
            <span>Tirar outra selfie</span>
          </button>
        </div>
      ) : cameraActive ? (
        <div className="selfie-camera">
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className="selfie-camera__video"
          />
          <div className="selfie-actions">
            <button type="button" className="btn-primary btn-sm" onClick={snapFromVideo}>
              <Camera size={16} aria-hidden="true" />
              <span>Capturar foto</span>
            </button>
            <button type="button" className="btn-secondary btn-sm" onClick={stopCamera}>
              Cancelar
            </button>
          </div>
        </div>
      ) : (
        <div className="selfie-actions">
          <button
            type="button"
            className="btn-primary btn-sm"
            onClick={() => void startCamera()}
          >
            <Camera size={16} aria-hidden="true" />
            <span>Abrir câmera</span>
          </button>
          <button
            type="button"
            className="btn-secondary btn-sm"
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload size={16} aria-hidden="true" />
            <span>Enviar foto</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            capture="user"
            aria-label="Selecionar arquivo de selfie"
            className="sr-only"
            onChange={handleFileChange}
          />
        </div>
      )}

      {cameraError && (
        <p className="inline-alert inline-alert--warning" role="alert">
          {cameraError}
        </p>
      )}
    </div>
  );
}

