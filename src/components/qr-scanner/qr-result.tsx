import toast from "react-hot-toast";
import type { QrDecodeResult } from "./qr-decoder";
import styles from "./qr-scanner.module.css";

export function QrResult({ result }: { result: QrDecodeResult }) {
  const text = result.text || result.all[0];
  if (!text) return null;

  const handleCopy = async () => {
    try {
      if (!navigator.clipboard) {
        throw new Error("Clipboard API is unavailable");
      }

      await navigator.clipboard.writeText(text);
      toast.success("Texto copiado.");
    } catch {
      toast.error("No se pudo copiar el texto.");
    }
  };

  return (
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
      <pre>{text}</pre>
      {result.all.length > 1 && (
        <details>
          <summary>Ver todos ({result.all.length})</summary>
          <ul>
            {result.all.map((code, index) => (
              <li key={`${code}-${index}`}>
                <code>{code}</code>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
