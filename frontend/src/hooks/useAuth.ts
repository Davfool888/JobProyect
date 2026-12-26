import { createContext, useContext } from "react";
import type { SessionUser } from "../lib/firebase";

export interface AuthState {
  loading: boolean;
  user: SessionUser | null;
  /** Nombre para mostrar (el de la cuenta o el de Google). */
  name: string;
  /** El servidor no respondió o rechazó la sesión. */
  serverError: string | null;
  retry: () => void;
  logout: () => Promise<void>;
}

export const AuthContext = createContext<AuthState | null>(null);

export function useAuth(): AuthState {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth fuera de AuthProvider");
  return value;
}
