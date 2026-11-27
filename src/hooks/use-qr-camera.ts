import { useCallback, useEffect, useRef, useState } from "react";
import { decodeQrFromImageData, type QrDecodeResult } from "../components/qr-scanner/qr-decoder";

export function useQrCamera(
  onQrDetected: (result: QrDecodeResult) => void,
) {
  const [isStarting, setIsStarting] = useState(false);
  const [isActive, setIsActive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const frameRef = useRef<number | null>(null);
  const mountedRef = useRef(true);
  const onQrDetectedRef = useRef(onQrDetected);

  useEffect(() => {
    onQrDetectedRef.current = onQrDetected;
  }, [onQrDetected]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    };
  }, []);

  const stop = useCallback(() => {
    setIsActive(false);
    setError(null);
  }, []);

  const start = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setError(
        "La cámara requiere un navegador compatible y una conexión segura (HTTPS).",
      );
      return;
    }

    setError(null);
    setIsStarting(true);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: "environment" } },
      });

      if (!mountedRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

      streamRef.current = stream;
      const video = videoRef.current;
      if (!video) {
        throw new Error("No se pudo iniciar la vista de cámara.");
      }

      video.srcObject = stream;
      await video.play();
      if (mountedRef.current) {
        setIsActive(true);
      }
    } catch {
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      if (videoRef.current) {
        videoRef.current.srcObject = null;
      }
      if (mountedRef.current) {
        setError("No se pudo abrir la cámara. Revisa los permisos del navegador.");
      }
    } finally {
      if (mountedRef.current) {
        setIsStarting(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!isActive) return;

    let active = true;
    let detected = false;
    let scanInProgress = false;
    let lastScanTime = 0;
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    const video = videoRef.current;

    if (!context || !video) {
      setError("No se pudo iniciar el escaneo de la cámara.");
      setIsActive(false);
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      if (video) {
        video.srcObject = null;
      }
      return;
    }

    const scanFrame = async (time: number) => {
      if (!active || detected) return;
      frameRef.current = requestAnimationFrame(scanFrame);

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
        const result = await decodeQrFromImageData(image);

        if (active && (result.text || result.all.length > 0)) {
          detected = true;
          onQrDetectedRef.current(result);
          setError(null);
          setIsActive(false);
        }
      } catch {
        if (active) {
          setError("No se pudo analizar el video de la cámara.");
          setIsActive(false);
        }
      } finally {
        scanInProgress = false;
      }
    };

    frameRef.current = requestAnimationFrame(scanFrame);
    return () => {
      active = false;
      if (frameRef.current !== null) {
        cancelAnimationFrame(frameRef.current);
        frameRef.current = null;
      }

      const stream = streamRef.current;
      stream?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      if (video.srcObject === stream) {
        video.srcObject = null;
      }
    };
  }, [isActive]);

  return { videoRef, isStarting, isActive, error, start, stop };
}
