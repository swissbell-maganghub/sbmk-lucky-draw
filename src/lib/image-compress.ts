const ALLOWED_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);
const MAX_INPUT_BYTES = 8 * 1024 * 1024; // 8 MB
const MAX_DIMENSION = 960;

export async function compressPrizeImage(file: File): Promise<string> {
  if (!ALLOWED_TYPES.has(file.type)) {
    throw new Error("Unsupported image format. Use PNG, JPG, or WebP.");
  }
  if (file.size > MAX_INPUT_BYTES) {
    throw new Error("Image file is too large (max 8 MB).");
  }

  const dataUrl = await readFileAsDataUrl(file);
  const img = await loadImage(dataUrl);

  const longest = Math.max(img.width, img.height);
  const scale = longest > MAX_DIMENSION ? MAX_DIMENSION / longest : 1;
  const targetWidth = Math.max(1, Math.round(img.width * scale));
  const targetHeight = Math.max(1, Math.round(img.height * scale));

  const canvas = document.createElement("canvas");
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Canvas image processing is not supported in this browser.");
  }

  ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

  // Preserve PNG transparency if output remains compact; otherwise encode WebP.
  if (file.type === "image/png") {
    const pngUrl = canvas.toDataURL("image/png");
    if (pngUrl.length <= 280_000) return pngUrl;
  }

  const webpUrl = canvas.toDataURL("image/webp", 0.82);
  if (webpUrl.startsWith("data:image/webp")) {
    return webpUrl;
  }

  return canvas.toDataURL("image/jpeg", 0.82);
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Failed to read image file."));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Image file is corrupted or unreadable."));
    img.src = src;
  });
}
