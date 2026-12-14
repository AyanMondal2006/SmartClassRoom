import axios from "axios";
import { useCallback, useEffect, useState } from "react";
export const api = axios.create({
  baseURL: (import.meta.env.VITE_API_URL || "") + "/api",
  withCredentials: true,
  timeout: 35000,
});
let csrf = "";
export const setCsrf = (value) => {
  csrf = value || "";
};
api.interceptors.request.use((config) => {
  if (csrf) config.headers["x-csrf-token"] = csrf;
  return config;
});
api.interceptors.response.use(
  (r) => r,
  (error) => {
    if (
      error.response?.status === 401 &&
      !error.config?.url?.includes("/auth/")
    )
      window.dispatchEvent(new Event("session-expired"));
    return Promise.reject(error);
  },
);
export function errorMessage(e) {
  const data = e?.response?.data?.error;
  return data?.details?.length
    ? `${data.message} ${data.details.map((d) => `${d.field}: ${d.message}`).join(" ")}`
    : data?.message ||
        (e?.code === "ERR_NETWORK"
          ? "Cannot reach the server. Check that the API is running."
          : e?.message || "Something went wrong. Please try again.");
}
export function useApi(url) {
  const [data, setData] = useState(null),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(true),
    [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion((v) => v + 1), []);
  useEffect(() => {
    if (!url) {
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    setError("");
    api
      .get(url, { signal: controller.signal })
      .then((r) => setData(r.data))
      .catch((e) => {
        if (e.code !== "ERR_CANCELED") setError(errorMessage(e));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [url, version]);
  return { data, error, loading, reload, setData };
}
export async function download(url, filename) {
  const r = await api.get(url, { responseType: "blob" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(r.data);
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
export function multipart(values) {
  const form = new FormData();
  for (const [key, value] of Object.entries(values))
    if (value !== undefined && value !== null && value !== "")
      form.append(key, value);
  return form;
}
