import { readQr, readQrAll } from "fast-ts-qr";

export interface QrDecodeResult {
  text: string | null;
  all: string[];
}

export async function decodeQrFromImageData(
  image: ImageData,
): Promise<QrDecodeResult> {
  const [text, all] = await Promise.all([readQr(image), readQrAll(image)]);
  return { text, all };
}

export async function decodeQrFromFile(file: File): Promise<QrDecodeResult> {
  const imageBitmap = await createImageBitmap(file);

  try {
    const canvas = document.createElement("canvas");
    canvas.width = imageBitmap.width;
    canvas.height = imageBitmap.height;

    const context = canvas.getContext("2d");
    if (!context) {
      throw new Error("No se pudo procesar la imagen.");
    }

    context.drawImage(imageBitmap, 0, 0);
    return decodeQrFromImageData(
      context.getImageData(0, 0, canvas.width, canvas.height),
    );
  } finally {
    imageBitmap.close();
  }
}
