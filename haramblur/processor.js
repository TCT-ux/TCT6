/*
 * Browser-only adapter for HaramBlur's detector. Original detector logic is
 * distributed under AGPL-3.0; see LICENSE-HaramBlur-AGPL-3.0.txt.
 */
import { Detector, containsNsfw } from "./detector.js";

const MAX_DIMENSION = 4096;
const MAX_PIXELS = 16_000_000;
const MAX_OUTPUT_BYTES = 5 * 1024 * 1024;
const NSFW_INPUT_SIZE = 224;
const NSFW_STRICTNESS = 0.5;
const detector = new Detector();
let readyPromise;

export function selectAdultFemaleFaces(faces) {
  return faces.filter((face) =>
    face.age > 20 && face.gender === "female" && face.genderScore > 0.25,
  );
}

export function initializeHaramBlur() {
  if (!readyPromise) {
    readyPromise = (async () => {
      if (!globalThis.Human?.Human) {
        throw new Error("HaramBlur's local Human detector did not load.");
      }
      await detector.initHuman();
      await detector.initNsfwModel();
    })().catch((error) => {
      readyPromise = undefined;
      throw error;
    });
  }
  return readyPromise;
}

function dimensions(width, height) {
  if (!width || !height) throw new Error("This image has no readable pixels.");
  const scale = Math.min(
    1,
    MAX_DIMENSION / width,
    MAX_DIMENSION / height,
    Math.sqrt(MAX_PIXELS / (width * height)),
  );
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

async function decodeBlob(blob) {
  if (typeof createImageBitmap === "function") return createImageBitmap(blob);
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return image;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function faceRect(face, width, height, detectionWidth = width, detectionHeight = height) {
  const box = face?.box;
  const values = Array.isArray(box)
    ? box
    : box && [box.x, box.y, box.width, box.height];
  if (!values || values.length < 4) return null;
  let [x, y, w, h] = values.map(Number);
  if (![x, y, w, h].every(Number.isFinite) || w <= 0 || h <= 0) return null;

  // Human reports source-image pixel coordinates. Accommodate normalized
  // coordinates as well, in case a future model changes that representation.
  if (Math.max(Math.abs(x), Math.abs(y), Math.abs(w), Math.abs(h)) <= 1.5) {
    x *= detectionWidth;
    y *= detectionHeight;
    w *= detectionWidth;
    h *= detectionHeight;
  }
  x *= width / detectionWidth;
  y *= height / detectionHeight;
  w *= width / detectionWidth;
  h *= height / detectionHeight;
  const padX = Math.max(12, w * 0.3);
  const padY = Math.max(12, h * 0.3);
  const left = Math.max(0, x - padX);
  const top = Math.max(0, y - padY);
  const right = Math.min(width, x + w + padX);
  const bottom = Math.min(height, y + h + padY);
  return right > left && bottom > top
    ? { x: left, y: top, width: right - left, height: bottom - top }
    : null;
}

function fullBlur(source, target, width, height) {
  const ctx = target.getContext("2d");
  const radius = Math.max(18, Math.min(42, Math.round(Math.min(width, height) * 0.04)));
  ctx.save();
  ctx.filter = `blur(${radius}px)`;
  ctx.drawImage(source, -radius, -radius, width + radius * 2, height + radius * 2);
  ctx.restore();
}

function blurredRegions(source, target, width, height, faces, detectionWidth = width, detectionHeight = height) {
  const ctx = target.getContext("2d");
  ctx.drawImage(source, 0, 0, width, height);
  let count = 0;
  for (const face of faces) {
    const rect = faceRect(face, width, height, detectionWidth, detectionHeight);
    if (!rect) continue;
    const radius = Math.max(14, Math.min(36, Math.round(Math.min(rect.width, rect.height) * 0.28)));
    ctx.save();
    ctx.beginPath();
    ctx.rect(rect.x, rect.y, rect.width, rect.height);
    ctx.clip();
    ctx.filter = `blur(${radius}px)`;
    ctx.drawImage(source, 0, 0, width, height);
    ctx.restore();
    count++;
  }
  return count;
}

function toJpeg(canvas) {
  const qualities = [0.9, 0.82, 0.72, 0.6];
  return new Promise((resolve, reject) => {
    const attempt = (index) => {
      canvas.toBlob((blob) => {
        if (!blob) return reject(new Error("The processed image could not be encoded."));
        if (blob.size <= MAX_OUTPUT_BYTES) return resolve(blob);
        if (index + 1 === qualities.length) {
          return reject(new Error("The processed image is still larger than 5 MB."));
        }
        attempt(index + 1);
      }, "image/jpeg", qualities[index]);
    };
    attempt(0);
  });
}

/** Scan a local image and return a new, metadata-free JPEG Blob. */
export async function scanAndSanitizeImage(inputBlob, onStatus = () => {}) {
  if (!(inputBlob instanceof Blob) || inputBlob.size === 0) {
    throw new Error("Choose a readable image file.");
  }
  await initializeHaramBlur();
  onStatus("Scanning on this device…");
  const source = await decodeBlob(inputBlob);
  try {
    const size = dimensions(source.width || source.naturalWidth, source.height || source.naturalHeight);
    const canvas = document.createElement("canvas");
    canvas.width = size.width;
    canvas.height = size.height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("Image processing is unavailable in this browser.");
    ctx.drawImage(source, 0, 0, size.width, size.height);

    const tf = detector.human.tf;
    // HaramBlur's extension loads each image as `new Image(224, 224)` before
    // `fromPixels`. Use that same browser-resampled input for both detectors,
    // rather than TFJS nearest-neighbor resizing a larger tensor internally.
    const nsfwCanvas = document.createElement("canvas");
    nsfwCanvas.width = NSFW_INPUT_SIZE;
    nsfwCanvas.height = NSFW_INPUT_SIZE;
    const nsfwContext = nsfwCanvas.getContext("2d");
    if (!nsfwContext) throw new Error("Image processing is unavailable in this browser.");
    nsfwContext.drawImage(source, 0, 0, NSFW_INPUT_SIZE, NSFW_INPUT_SIZE);
    const nsfwTensor = tf.browser.fromPixels(nsfwCanvas);
    let isNsfw;
    let femaleFaces = [];
    try {
      const nsfw = await detector.nsfwModelClassify(nsfwTensor, {
        size: NSFW_INPUT_SIZE,
        tfScalar: 255,
        topK: 3,
        skipTime: 0,
        skipFrames: 0,
        cacheSensitivity: 0,
      });
      if (!Array.isArray(nsfw) || !nsfw.length) {
        throw new Error("The NSFW scan did not return a result.");
      }
      isNsfw = containsNsfw(nsfw, NSFW_STRICTNESS);
      if (!isNsfw) {
        const result = await detector.humanModelClassify(nsfwTensor);
        if (!result || !Array.isArray(result.face)) {
          throw new Error("The face scan did not return a result.");
        }
        // Match HaramBlur's adult-female predicate. Male and unclassified
        // faces remain untouched.
        femaleFaces = selectAdultFemaleFaces(result.face);
      }
    } finally {
      tf.dispose(nsfwTensor);
    }

    onStatus(isNsfw ? "Blurring the image…" : femaleFaces.length ? "Blurring detected women…" : "Preparing image…");
    const output = document.createElement("canvas");
    output.width = size.width;
    output.height = size.height;
    if (isNsfw) fullBlur(canvas, output, size.width, size.height);
    else if (blurredRegions(canvas, output, size.width, size.height, femaleFaces, NSFW_INPUT_SIZE, NSFW_INPUT_SIZE) === 0 && femaleFaces.length) {
      fullBlur(canvas, output, size.width, size.height);
    }
    const safeBlob = await toJpeg(output);
    return { blob: safeBlob, blurred: isNsfw || femaleFaces.length > 0, reason: isNsfw ? "content" : femaleFaces.length ? "female-face" : "clear" };
  } finally {
    source.close?.();
  }
}
