import { readQrAll } from "fast-ts-qr";

const FALLBACK_CROP_SIZES = [1, 0.7, 0.45];
const MAX_CROP_DIMENSION = 2048;
const MAX_UPSCALE = 3;

export interface QrDecodeResult {
  text: string | null;
  all: string[];
}

export async function decodeQrFromImageData(
  image: ImageData,
): Promise<QrDecodeResult> {
  const all = await readQrAll(image);
  if (all.length > 0) {
    return { text: all[0], all };
  }

  for (const cropSize of FALLBACK_CROP_SIZES) {
    const zoomedImage = createZoomedCenterCrop(image, cropSize);
    const zoomedResults = await readQrAll(zoomedImage);
    if (zoomedResults.length > 0) {
      return { text: zoomedResults[0], all: zoomedResults };
    }
  }

  return { text: null, all: [] };
}

function createZoomedCenterCrop(image: ImageData, cropSize: number): ImageData {
  const sourceCanvas = document.createElement("canvas");
  sourceCanvas.width = image.width;
  sourceCanvas.height = image.height;

  const sourceContext = sourceCanvas.getContext("2d");
  if (!sourceContext) {
    throw new Error("No se pudo preparar la imagen para escanear.");
  }
  sourceContext.putImageData(image, 0, 0);

  const cropWidth = Math.max(1, Math.round(image.width * cropSize));
  const cropHeight = Math.max(1, Math.round(image.height * cropSize));
  const scale = Math.max(
    1,
    Math.min(
      MAX_UPSCALE,
      MAX_CROP_DIMENSION / Math.max(cropWidth, cropHeight),
    ),
  );
  const width = Math.max(1, Math.round(cropWidth * scale));
  const height = Math.max(1, Math.round(cropHeight * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;

  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("No se pudo ampliar la imagen para escanear.");
  }

  context.imageSmoothingEnabled = false;
  context.drawImage(
    sourceCanvas,
    (image.width - cropWidth) / 2,
    (image.height - cropHeight) / 2,
    cropWidth,
    cropHeight,
    0,
    0,
    width,
    height,
  );

  return context.getImageData(0, 0, width, height);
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
