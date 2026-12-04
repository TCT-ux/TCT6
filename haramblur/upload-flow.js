/** Keep the raw file out of storage: scan must return a new Blob first. */
export async function uploadScannedImage(file, { scan, upload }) {
  const result = await scan(file);
  const safeBlob = result?.blob;
  if (!(safeBlob instanceof Blob) || safeBlob === file || safeBlob.size === 0) {
    throw new Error("Image scan did not produce a safe processed file.");
  }
  await upload(safeBlob);
  return result;
}
