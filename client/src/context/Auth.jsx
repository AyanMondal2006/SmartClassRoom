import { createContext, useContext, useEffect, useState } from "react";
import { api, setCsrf } from "../lib/api";
import {clearResumeDrafts} from "../career/useResumeDraft";
const Context = createContext();
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null),
    [profile, setProfile] = useState(null),
    [loading, setLoading] = useState(true);
  useEffect(() => {
    api
      .get("/auth/me")
      .then((r) => {
        setUser(r.data.user);
        setProfile(r.data.profile);
        setCsrf(r.data.csrfToken);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
    const expire = () => {
      clearResumeDrafts();
      setUser(null);
      setCsrf("");
    };
    window.addEventListener("session-expired", expire);
    return () => window.removeEventListener("session-expired", expire);
  }, []);
  const signIn = async (path, values) => {
    const { data } = await api.post(path, values);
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
