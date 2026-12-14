export async function readImage(file, { size = 240, square = true } = {}) {
  if (
    !file ||
    !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
    file.size > 5 * 1024 * 1024
  )
    throw new Error("Choose a JPG, PNG or WebP image up to 5 MB.");
  const image = await createImageBitmap(file).catch(() => {
    throw new Error("This image could not be opened. Try a different file.");
  });
  try {
    const w = square ? Math.min(image.width, image.height) : image.width;
    const h = square ? w : image.height;
    const ratio = Math.min(1, size / Math.max(w, h));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(w * ratio));
    canvas.height = Math.max(1, Math.round(h * ratio));
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(
      image,
      (image.width - w) / 2,
      (image.height - h) / 2,
      w,
      h,
      0,
      0,
      canvas.width,
      canvas.height,
    );
    return canvas.toDataURL("image/jpeg", 0.75);
  } finally {
    image.close();
  }
}
