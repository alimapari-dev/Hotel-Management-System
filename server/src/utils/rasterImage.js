import sharp from "sharp";

export const RASTER_TYPES = new Set(["jpeg", "png", "webp"]);

export async function normalizeRaster(buffer, { panorama = false, maxWidth = 2400 } = {}) {
  const image = sharp(buffer, { limitInputPixels: 40_000_000, failOn: "error" });
  const metadata = await image.metadata();
  if (!RASTER_TYPES.has(metadata.format) || (metadata.pages || 1) !== 1) {
    throw new Error("Choose a single JPEG, PNG, or WebP image.");
  }
  if (panorama && (metadata.width !== 2 * metadata.height || metadata.width < 1024 ||
    (metadata.orientation && metadata.orientation !== 1))) {
    throw new Error("Use a landscape equirectangular 360° photo with a 2:1 aspect ratio and at least 1024 pixels of width.");
  }
  return image.autoOrient().resize({
    width: maxWidth, height: maxWidth, fit: "inside", withoutEnlargement: true,
  }).webp({ quality: 88 }).toBuffer();
}

export async function issuePhoto(dataUrl) {
  if (!dataUrl) return "";
  const match = /^data:image\/(?:jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!match || match[1].length > Math.ceil(2_097_152 / 3) * 4) {
    throw new Error("Choose a JPEG, PNG, or WebP photo up to 2 MB.");
  }
  const buffer = Buffer.from(match[1], "base64");
  if (buffer.length > 2_097_152) throw new Error("Photos must be at most 2 MB.");
  return "data:image/webp;base64," + (await normalizeRaster(buffer, { maxWidth: 1600 })).toString("base64");
}
