import { useCallback, useEffect, useState, type ReactNode } from "react";
import { AuthContext } from "../hooks/useAuth";
import { clearData } from "../hooks/useData";
import { endSession, watchSession, type SessionUser } from "../lib/firebase";
import { api, errorText } from "../services/api";

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [account, setAccount] = useState<{ uid: string; nombre: string }>();
  const [serverError, setServerError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(
    () =>
      watchSession((next) => {
        clearData(); // nada de una cuenta se ve en otra
        setServerError(null);
        setUser(next);
        setLoading(false);
      }),
    [],
  );

  // Crea o lee la cuenta en el servidor. No hay paso de registro.
  const uid = user?.uid;
  useEffect(() => {
    if (!uid) return;
    let alive = true;
    api.get<{ uid: string; nombre: string }>("/auth/me").then(
      ({ data }) => {
        if (!alive) return;
        setAccount(data);
        setServerError(null);
      },
      (error) => alive && setServerError(errorText(error)),
    );
    return () => {
      alive = false;
    };
  }, [uid, tick]);

  const retry = useCallback(() => setTick((t) => t + 1), []);
  const saved = account && account.uid === uid ? account.nombre : "";
  const name = user?.isGuest
    ? "Demostración"
    : saved || user?.name || user?.email.split("@")[0] || "";

  return (
    <AuthContext.Provider
      value={{ loading, user, name, serverError, retry, logout: endSession }}
    >
      {children}
    </AuthContext.Provider>
  );
}
