import { useCallback, useEffect, useRef, useState } from "react";
import type { ChangeEvent, DragEvent } from "react";
import { readQr, readQrAll } from "fast-ts-qr";
import { usePaste } from "../../hooks/usePaste";
import styles from "./qr-scanner.module.css";

async function decodeQrFromFile(
  file: File,
): Promise<{ text: string | null; all: string[] }> {
  const imageBitmap = await createImageBitmap(file);

  try {
    const canvas = document.createElement("canvas");
    canvas.width = imageBitmap.width;
    canvas.height = imageBitmap.height;

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("No se pudo procesar la imagen.");
    }

    ctx.drawImage(imageBitmap, 0, 0);
    const image = ctx.getImageData(0, 0, canvas.width, canvas.height);

    const [text, all] = await Promise.all([readQr(image), readQrAll(image)]);
    return { text, all };
  } finally {
    imageBitmap.close();
  }
}

export const QrScanner = () => {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [qrResult, setQrResult] = useState<string | null>(null);
  const [allResults, setAllResults] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [copyStatus, setCopyStatus] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [isStartingCamera, setIsStartingCamera] = useState(false);
  const [isCameraActive, setIsCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const requestId = useRef(0);
  const cameraStream = useRef<MediaStream | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const cameraFrame = useRef<number | null>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      cameraStream.current?.getTracks().forEach((track) => track.stop());
      cameraStream.current = null;
    };
  }, []);

  useEffect(() => {
    if (!selectedFile) {
      setPreviewUrl(null);
      return;
    }

    const url = URL.createObjectURL(selectedFile);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [selectedFile]);

  const rejectInput = useCallback((message: string) => {
    requestId.current += 1;
    setSelectedFile(null);
    setQrResult(null);
    setAllResults([]);
    setCopyStatus(null);
    setIsProcessing(false);
    setError(message);
  }, []);

  const processFile = useCallback(async (file: File) => {
    const currentRequest = ++requestId.current;
    setIsCameraActive(false);
    if (!file.type.startsWith("image/")) {
      rejectInput("Selecciona una imagen para buscar un código QR.");
      return;
    }

    setSelectedFile(file);
    setQrResult(null);
    setAllResults([]);
    setCopyStatus(null);
    setError(null);
    setCameraError(null);
    setIsProcessing(true);

    try {
      const { text, all } = await decodeQrFromFile(file);
      if (currentRequest !== requestId.current) return;

      if (!text && all.length === 0) {
        setError("No se encontró ningún código QR en la imagen.");
        return;
      }

      setQrResult(text || all[0] || null);
      setAllResults(all);
    } catch {
      if (currentRequest === requestId.current) {
        setError("No se pudo leer la imagen. Prueba con otro archivo.");
      }
    } finally {
      if (currentRequest === requestId.current) {
        setIsProcessing(false);
      }
    }
  }, [rejectInput]);

  const { handlePaste } = usePaste({
    preventDefault: true,
    onFileReceived: ({ file }) => void processFile(file),
    onInvalidPaste: () =>
      rejectInput("Pega una imagen para buscar un código QR."),
  });

  const handleDrop = (event: DragEvent<HTMLLabelElement>) => {
    event.preventDefault();
    setIsDragging(false);
    const file = event.dataTransfer.files[0];
    if (file) {
      void processFile(file);
    } else {
      rejectInput("No se encontró ningún archivo.");
    }
  };

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (file) void processFile(file);
  };

  const handleCopy = async () => {
    if (!qrResult) return;

    try {
      if (!navigator.clipboard) {
        throw new Error("Clipboard API is unavailable");
      }

      await navigator.clipboard.writeText(qrResult);
      setCopyStatus("Copiado");
    } catch {
      setCopyStatus("No se pudo copiar el texto.");
    }
  };

  const startCamera = async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError("La cámara requiere un navegador compatible y una conexión segura (HTTPS).");
      return;
    }

    setCameraError(null);
    setError(null);
    setQrResult(null);
    setAllResults([]);
    setCopyStatus(null);
    setIsStartingCamera(true);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: "environment" } },
      });

      if (!mounted.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

      cameraStream.current = stream;
      const video = videoRef.current;
      if (!video) {
        throw new Error("No se pudo iniciar la vista de cámara.");
      }

      video.srcObject = stream;
      await video.play();
      if (mounted.current) {
        setIsCameraActive(true);
      }
    } catch {
      cameraStream.current?.getTracks().forEach((track) => track.stop());
      cameraStream.current = null;
      if (mounted.current) {
        setCameraError("No se pudo abrir la cámara. Revisa los permisos del navegador.");
      }
    } finally {
      if (mounted.current) {
        setIsStartingCamera(false);
      }
    }
  };

  useEffect(() => {
    if (!isCameraActive) return;

    let active = true;
    let scanInProgress = false;
    let lastScanTime = 0;
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    const video = videoRef.current;

    if (!context || !video) {
      setCameraError("No se pudo iniciar el escaneo de la cámara.");
      setIsCameraActive(false);
      return;
    }

    const scanFrame = async (time: number) => {
      if (!active) return;
      cameraFrame.current = requestAnimationFrame(scanFrame);

      if (
        scanInProgress ||
        time - lastScanTime < 300 ||
        video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA ||
        !video.videoWidth
      ) {
        return;
      }

      lastScanTime = time;
      scanInProgress = true;

      try {
        const scale = Math.min(
          1,
          960 / Math.max(video.videoWidth, video.videoHeight),
        );
        canvas.width = Math.round(video.videoWidth * scale);
        canvas.height = Math.round(video.videoHeight * scale);
        context.drawImage(video, 0, 0, canvas.width, canvas.height);
        const image = context.getImageData(0, 0, canvas.width, canvas.height);
        const [text, all] = await Promise.all([readQr(image), readQrAll(image)]);

        if (active && (text || all.length > 0)) {
          setQrResult(text || all[0] || null);
          setAllResults(all);
          setCameraError(null);
          setIsCameraActive(false);
        }
      } catch {
        if (active) {
          setCameraError("No se pudo analizar el video de la cámara.");
          setIsCameraActive(false);
        }
      } finally {
        scanInProgress = false;
      }
    };

    cameraFrame.current = requestAnimationFrame(scanFrame);
    return () => {
      active = false;
      if (cameraFrame.current !== null) {
        cancelAnimationFrame(cameraFrame.current);
        cameraFrame.current = null;
      }

      const stream = cameraStream.current;
      stream?.getTracks().forEach((track) => track.stop());
      cameraStream.current = null;
      if (video.srcObject === stream) {
        video.srcObject = null;
      }
    };
  }, [isCameraActive]);

  return (
    <main className={styles.page}>
      <section className={styles.scanner} aria-labelledby="scanner-title">
        <h1 id="scanner-title" className={styles.title}>
          Escanea un código QR
        </h1>
        <p className={styles.description}>
          Pega, arrastra o selecciona una imagen.
        </p>

        <div className={styles.cameraViewport} hidden={!isCameraActive && !isStartingCamera}>
          <video
            ref={videoRef}
            className={styles.cameraVideo}
            autoPlay
            muted
            playsInline
            aria-label="Vista en vivo de la cámara"
          />
          {isStartingCamera && (
            <span className={styles.processing} role="status">
              Iniciando cámara…
            </span>
          )}
          {isCameraActive && (
            <span className={styles.processing} role="status">
              Apunta al código QR
            </span>
          )}
        </div>

        {!isCameraActive && !isStartingCamera && (
          <label
            className={`${styles.dropzone} ${isDragging ? styles.dragging : ""}`}
            onPaste={handlePaste}
            onDragOver={(event) => {
              event.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
          >
            <input
              className={styles.fileInput}
              type="file"
              accept="image/*"
              onChange={handleFileChange}
              aria-label="Seleccionar una imagen para escanear"
            />
            {previewUrl ? (
              <img
                className={styles.preview}
                src={previewUrl}
                alt="Imagen seleccionada para escanear"
              />
            ) : (
              <span className={styles.prompt}>
                <span>Arrastra una imagen aquí</span>
                <span className={styles.promptHint}>o haz clic para seleccionarla</span>
                <span className={styles.promptHint}>También puedes pegarla</span>
              </span>
            )}
            {isProcessing && (
              <span className={styles.processing} role="status">
                Buscando código QR…
              </span>
            )}
          </label>
        )}

        <button
          className={styles.cameraButton}
          type="button"
          onClick={() => {
            if (isCameraActive) {
              setIsCameraActive(false);
            } else {
              void startCamera();
            }
          }}
          disabled={isStartingCamera}
        >
          {isStartingCamera
            ? "Iniciando cámara…"
            : isCameraActive
              ? "Cerrar cámara"
              : "Abrir cámara"}
        </button>

        <div className={styles.feedback} aria-live="polite">
          {error && <p className={styles.error}>{error}</p>}
          {cameraError && <p className={styles.error}>{cameraError}</p>}
          {qrResult && (
            <div className={styles.result}>
              <div className={styles.resultHeader}>
                <strong>QR detectado</strong>
                <button
                  className={styles.copyButton}
                  type="button"
                  onClick={handleCopy}
                >
                  Copiar
                </button>
              </div>
              <pre>{qrResult}</pre>
              {copyStatus && <p className={styles.copyStatus}>{copyStatus}</p>}
              {allResults.length > 1 && (
                <details>
                  <summary>Ver todos ({allResults.length})</summary>
                  <ul>
                    {allResults.map((code, index) => (
                      <li key={`${code}-${index}`}>
                        <code>{code}</code>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </div>
          )}
        </div>
      </section>
    </main>
  );
};
