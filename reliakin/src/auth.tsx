import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { api, setToken } from "./api";
import type { Child, Config, Me, Review, User } from "./types";

type AuthValue = {
  user: User | null;
  children: Child[];
  reviews: Review[];
  config: Config | null;
  booting: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  applyToken: (token: string) => Promise<void>;
  refresh: () => Promise<void>;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [kids, setKids] = useState<Child[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [config, setConfig] = useState<Config | null>(null);
  const [booting, setBooting] = useState(true);

  async function loadMe() {
    const me = await api<Me>("/api/me");
    setUser(me.user);
    setKids(me.children);
    setReviews(me.reviews);
  }

  useEffect(() => {
    let cancel = false;
    const onUnauthorized = () => {
      setUser(null);
      setKids([]);
      setReviews([]);
    };
    window.addEventListener("reliakin-unauthorized", onUnauthorized);
    (async () => {
      try {
        const next = await api<Config>("/api/auth/config");
        if (!cancel) setConfig(next);
      } catch {
        /* config can load later */
      }
      if (!localStorage.getItem("reliakin.token")) {
        if (!cancel) setBooting(false);
        return;
      }
      try {
        const me = await api<Me>("/api/me");
        if (!cancel) {
          setUser(me.user);
          setKids(me.children);
          setReviews(me.reviews);
        }
      } catch {
        setToken(null);
      } finally {
        if (!cancel) setBooting(false);
      }
    })();
    return () => {
      cancel = true;
      window.removeEventListener("reliakin-unauthorized", onUnauthorized);
    };
  }, []);

  const value = useMemo<AuthValue>(
    () => ({
      user,
      children: kids,
      reviews,
      config,
      booting,
      async signIn(email, password) {
        const data = await api<{ token: string }>("/api/auth/login", { body: { email, password } });
        setToken(data.token);
        await loadMe();
      },
      async applyToken(token) {
        setToken(token);
        await loadMe();
      },
      async refresh() {
        await loadMe();
      },
      async logout() {
        await api("/api/auth/logout", { method: "POST" }).catch(() => undefined);
        setToken(null);
        setUser(null);
        setKids([]);
        setReviews([]);
      },
    }),
    [user, kids, reviews, config, booting],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error("Auth is missing.");
  return value;
}
