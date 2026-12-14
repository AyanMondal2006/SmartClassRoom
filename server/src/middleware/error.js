import { ApiError } from "../utils/errors.js";
import { env } from "../config/env.js";
export function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);
  let status = err.status || 500,
    message = err.message;
  if (err.code === 11000) {
    status = 409;
    message = "This record already exists. Duplicate entries are not allowed.";
  }
  if (["ValidationError", "CastError", "StrictModeError"].includes(err.name)) {
    status = 400;
    message = "Invalid data or identifier.";
  }
  if (err.name === "MulterError") {
    status = 400;
    message =
      err.code === "LIMIT_FILE_SIZE"
        ? "Files must be 10 MB or smaller."
        : "Invalid file upload.";
  }
  if (err.type === "entity.parse.failed") {
    status = 400;
    message = "Invalid JSON request.";
  }
  if (status >= 500) {
    if (!env.test) console.error(`[${req.method} ${req.path}]`, err.message);
    if (!(err instanceof ApiError))
      message = "The request could not be completed. Please try again.";
  }
  res.status(status).json({
    error: {
      code:
        err.apiCode ||
        {
          400: "INVALID_INPUT",
          401: "UNAUTHENTICATED",
          403: "FORBIDDEN",
          404: "NOT_FOUND",
          409: "CONFLICT",
          410: "EXPIRED",
          422: "INVALID_CONTENT",
          429: "QUOTA_REACHED",
          502: "PROVIDER_UNAVAILABLE",
          503: "PROVIDER_UNAVAILABLE",
        }[status] ||
        "REQUEST_FAILED",
      requestId: req.requestId,
      message,
      ...(err.details && status < 500 ? { details: err.details } : {}),
    },
  });
}
