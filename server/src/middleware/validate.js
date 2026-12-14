import { ApiError } from "../utils/errors.js";
import { id } from "../validation/schemas.js";
export const validate = (schema) => (req, res, next) => {
  const r = schema.safeParse(req.body);
  if (!r.success)
    return next(
      new ApiError(
        400,
        "Please check the form fields.",
        r.error.issues.map((i) => ({
          field: i.path.join("."),
          message: i.message,
        })),
      ),
    );
  req.body = r.data;
  next();
};
export function validateIds(req, res, next) {
  for (const [key, value] of Object.entries(req.params)) {
    if ((key === "id" || key.endsWith("Id")) && !id.safeParse(value).success)
      return next(new ApiError(400, "Invalid record identifier"));
  }
  next();
}
