import mongoose from "mongoose";
const { Schema, model } = mongoose;
export const ref = (name, required = true) => ({
  type: Schema.Types.ObjectId,
  ref: name,
  required,
});
export const text = (max = 200, required = true) => ({
  type: String,
  trim: true,
  maxlength: max,
  required,
});
const opts = { timestamps: true, strict: "throw" };
export const define = (name, fields, indexes = []) => {
  const s = new Schema(fields, opts);
  for (const [key, options] of indexes) s.index(key, options);
  return model(name, s);
};
export const availability = new Schema(
  {
    day: { type: Number, min: 0, max: 6, required: true },
    startMinute: { type: Number, min: 0, max: 1439, required: true },
    endMinute: { type: Number, min: 1, max: 1440, required: true },
  },
  { _id: false },
);
export const file = new Schema(
  {
    key: text(300),
    name: text(180),
    mime: text(100),
    size: { type: Number, min: 1, max: 10485760, required: true },
    driver: { type: String, enum: ["local", "cloudinary"], required: true },
  },
  { _id: false, strict: "throw" },
);
