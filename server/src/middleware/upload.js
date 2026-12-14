import multer from "multer";
import { ApiError } from "../utils/errors.js";
const allowed = new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "text/plain",
]);
export const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1, fields: 8, fieldSize: 40000 },
  fileFilter: (req, file, cb) =>
    cb(
      allowed.has(file.mimetype)
        ? null
        : new ApiError(400, "Supported files: PDF, PNG, JPEG and plain text."),
      allowed.has(file.mimetype),
    ),
});
