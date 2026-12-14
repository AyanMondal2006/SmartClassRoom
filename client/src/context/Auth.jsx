import { createContext, useContext, useEffect, useRef, useState } from "react";
import { api, setCsrf } from "../lib/api";
import { clearResumeDrafts } from "../career/useResumeDraft";
const Context = createContext();
export function AuthProvider({ children }) {
  const restoreController = useRef(null);
  const [user, setUser] = useState(null),
    [profile, setProfile] = useState(null),
    [loading, setLoading] = useState(true);
  useEffect(() => {
    const controller = new AbortController();
    restoreController.current = controller;
    const { signal } = controller;
    let timer;
    async function restore(attempt = 0) {
      if (signal.aborted) return;
      try {
        const { data } = await api.get("/auth/me", { signal });
        if (signal.aborted) return;
        setUser(data.user);
        setProfile(data.profile);
        setCsrf(data.csrfToken);
      } catch (error) {
        if (signal.aborted) return;
        // Retry only session reads while the development proxy reconnects.
        if (
          import.meta.env.DEV &&
          !import.meta.env.TEST &&
          attempt < 4 &&
          (!error.response || error.response.status >= 500)
        ) {
          timer = setTimeout(() => restore(attempt + 1), 400 * (attempt + 1));
          return;
        }
      }
      setLoading(false);
    }
    restore();
    const expire = () => {
      controller.abort();
      clearTimeout(timer);
      setLoading(false);
      clearResumeDrafts();
      setUser(null);
      setCsrf("");
    };
    window.addEventListener("session-expired", expire);
    return () => {
      controller.abort();
      clearTimeout(timer);
      window.removeEventListener("session-expired", expire);
    };
  }, []);
  const signIn = async (path, values) => {
    const { data } = await api.post(path, values);
    restoreController.current?.abort();
    setLoading(false);
    setUser(data.user);
    setCsrf(data.csrfToken);
    setProfile(null);
    return data.user;
  };
  const logout = async () => {
    await api.post("/auth/logout");
    clearResumeDrafts();
    setCsrf("");
    setUser(null);
    setProfile(null);
  };
  return (
    <Context.Provider
      value={{ user, profile, loading, signIn, logout, setUser }}
    >
      {children}
    </Context.Provider>
  );
}
export const useAuth = () => useContext(Context);
