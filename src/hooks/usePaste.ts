import { useCallback, useState } from "react";

export type QrPasteKind = "image" | "file";

export interface PastedQrSource {
  kind: QrPasteKind;
  file: File;
}

export const usePaste = ({
  onFileReceived,
  onInvalidPaste,
  preventDefault = false,
}: {
  onFileReceived: (source: PastedQrSource) => void;
  onInvalidPaste?: () => void;
  preventDefault?: boolean;
}) => {
  const [pastedFile, setPastedFile] = useState<File | null>(null);

  const handlePaste = useCallback(
    (event: React.ClipboardEvent<HTMLElement>) => {
      const items = event.clipboardData?.items;
      if (!items) return;

      if (preventDefault) {
        event.preventDefault();
      }

      for (let i = 0; i < items.length; i++) {
        const item = items[i];

        if (item.kind === "file") {
          const file = item.getAsFile();
          if (!file) continue;

          const kind: QrPasteKind = file.type.startsWith("image/")
            ? "image"
            : "file";

          setPastedFile(file);
          onFileReceived({ kind, file });
          return;
        }
      }

      onInvalidPaste?.();
    },
    [onFileReceived, onInvalidPaste, preventDefault],
  );

  return { handlePaste, pastedFile };
};
