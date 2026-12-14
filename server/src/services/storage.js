import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { v2 as cloudinary } from "cloudinary";
import { env, serverRoot } from "../config/env.js";
import { assert } from "../utils/errors.js";
export const storageDir = path.join(serverRoot, "storage", "files");
cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
  secure: true,
});
export function validateFile(file) {
  const b = file.buffer;
  assert(
    b?.length > 0 && b.length <= 10 * 1024 * 1024,
    400,
    "File is empty or too large.",
  );
  const magic = {
    "application/pdf": () => b.subarray(0, 5).toString() === "%PDF-",
    "image/png": () =>
      b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])),
    "image/jpeg": () => b[0] === 255 && b[1] === 216 && b[2] === 255,
    "text/plain": () => {
      try {
        new TextDecoder("utf-8", { fatal: true }).decode(b);
        return !b.includes(0);
      } catch {
        return false;
      }
    },
  };
  assert(
    magic[file.mimetype]?.(),
    400,
    "File content does not match a supported file type.",
  );
}
export async function storeFile(file) {
  if (!file) return undefined;
  validateFile(file);
  const ext = {
    "application/pdf": ".pdf",
    "image/png": ".png",
    "image/jpeg": ".jpg",
    "text/plain": ".txt",
  }[file.mimetype];
  const key = `${crypto.randomUUID()}${ext}`;
  const meta = {
    key,
    name:
      path
        .basename(file.originalname)
        .replace(/[^\w. ()-]/g, "_")
        .slice(0, 180) || `document${ext}`,
    mime: file.mimetype,
    size: file.buffer.length,
    driver: env.storage,
  };
  if (env.storage === "local") {
    await fs.mkdir(storageDir, { recursive: true });
    await fs.writeFile(path.join(storageDir, key), file.buffer, {
      mode: 0o600,
    });
  } else {
    assert(
      process.env.CLOUDINARY_API_SECRET &&
        process.env.CLOUDINARY_CLOUD_NAME &&
        process.env.CLOUDINARY_API_KEY,
      503,
      "File storage has not been configured.",
    );
    const result = await new Promise((resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream(
        {
          resource_type: "raw",
          type: "private",
          public_id: `smartclassroom/${key}`,
          overwrite: false,
        },
        (err, r) => (err ? reject(err) : resolve(r)),
      );
      stream.end(file.buffer);
    });
    meta.key = result.public_id;
  }
  return meta;
}
export async function removeFile(file) {
  if (!file) return;
  if (file.driver === "local")
    await fs.rm(path.join(storageDir, path.basename(file.key)), {
      force: true,
    });
  else
    await cloudinary.uploader.destroy(file.key, {
      resource_type: "raw",
      type: "private",
      invalidate: true,
    });
}
export async function downloadFile(file, res) {
  assert(file, 404, "No file is attached.");
  res.setHeader("Cache-Control", "private, no-store");
  if (file.driver === "local") {
    res.type(file.mime);
    res.setHeader("X-Content-Type-Options", "nosniff");
    return res.download(
      path.join(storageDir, path.basename(file.key)),
      file.name,
    );
  }
  const url = cloudinary.utils.private_download_url(file.key, "", {
    resource_type: "raw",
    type: "private",
    expires_at: Math.floor(Date.now() / 1000) + 60,
    attachment: true,
  });
  const response = await fetch(url, { signal: AbortSignal.timeout(20000) });
  assert(response.ok, 502, "Unable to download this file.");
  const data = Buffer.from(await response.arrayBuffer());
  res.type(file.mime);
  res.setHeader(
    "Content-Disposition",
    `attachment; filename="${file.name.replace(/["\r\n]/g, "_")}"`,
  );
  res.send(data);
}
