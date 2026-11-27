import { useCallback, useEffect, useRef, useState } from "react";
import type { ChangeEvent, DragEvent } from "react";
import toast, { Toaster } from "react-hot-toast";
import { usePaste } from "../../hooks/usePaste";
import { decodeQrFromFile, type QrDecodeResult } from "./qr-decoder";
import { QrResult } from "./qr-result";
import styles from "./qr-scanner.module.css";
import { useQrCamera } from "../../hooks/use-qr-camera";

export const QrScanner = () => {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [result, setResult] = useState<QrDecodeResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const requestId = useRef(0);

  const handleCameraResult = useCallback((decoded: QrDecodeResult) => {
    setResult(decoded);
    setError(null);
    toast.success("Código QR leído.");
  }, []);
  const camera = useQrCamera(handleCameraResult);

  useEffect(() => {
    if (!selectedFile) {
      setPreviewUrl(null);
      return;
    }

    const url = URL.createObjectURL(selectedFile);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [selectedFile]);

  const rejectInput = useCallback(
    (message: string) => {
      requestId.current += 1;
      camera.stop();
      setSelectedFile(null);
      setResult(null);
      setIsProcessing(false);
      setError(message);
    },
    [camera.stop],
  );

  const processFile = useCallback(
    async (file: File) => {
      const currentRequest = ++requestId.current;
      camera.stop();
      if (!file.type.startsWith("image/")) {
        rejectInput("Selecciona una imagen para buscar un código QR.");
        return;
      }

      setSelectedFile(file);
      setResult(null);
      setError(null);
      setIsProcessing(true);

      try {
        const decoded = await decodeQrFromFile(file);
        if (currentRequest !== requestId.current) return;

        if (!decoded.text && decoded.all.length === 0) {
          setError("No se encontró ningún código QR en la imagen.");
          return;
        }

        setResult(decoded);
        toast.success("Código QR leído.");
      } catch {
        if (currentRequest === requestId.current) {
          setError("No se pudo leer la imagen. Prueba con otro archivo.");
        }
      } finally {
        if (currentRequest === requestId.current) {
          setIsProcessing(false);
        }
      }
    },
    [camera.stop, rejectInput],
  );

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

  return (
    <main className={styles.page}>
      <section className={styles.scanner} aria-labelledby="scanner-title">
        <h1 id="scanner-title" className={styles.title}>
          Escanea un código QR
        </h1>
        <p className={styles.description}>
          Pega, arrastra o selecciona una imagen.
        </p>

        <div
          className={styles.cameraViewport}
          hidden={!camera.isActive && !camera.isStarting}
        >
          <video
            ref={camera.videoRef}
            className={styles.cameraVideo}
            autoPlay
            muted
            playsInline
            aria-label="Vista en vivo de la cámara"
          />
          {(camera.isStarting || camera.isActive) && (
            <span className={styles.processing} role="status">
              {camera.isStarting
                ? "Iniciando cámara…"
                : "Centra el QR y mantenlo enfocado"}
            </span>
          )}
        </div>

        {!camera.isActive && !camera.isStarting && (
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
                <span className={styles.promptHint}>
                  o haz clic para seleccionarla
                </span>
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
          onClick={camera.isActive ? camera.stop : () => void camera.start()}
          disabled={camera.isStarting}
        >
          {camera.isStarting
            ? "Iniciando cámara…"
            : camera.isActive
              ? "Cerrar cámara"
              : "Abrir cámara"}
        </button>

        <div className={styles.feedback} aria-live="polite">
          {error && <p className={styles.error}>{error}</p>}
          {camera.error && <p className={styles.error}>{camera.error}</p>}
          {result && <QrResult result={result} />}
        </div>
      </section>
      <Toaster
        position="top-right"
        toastOptions={{
          duration: 2600,
          style: {
            borderRadius: "10px",
            fontSize: "0.875rem",
            background: "var(--surface)",
            color: "var(--text-primary)",
            border: "1px solid var(--border)",
          },
        }}
      />
    </main>
  );
};
