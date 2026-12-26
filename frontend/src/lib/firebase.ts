// Único punto de contacto con Firebase: el resto de la app solo conoce
// `SessionUser` y estas funciones.
import { initializeApp } from "firebase/app";
import {
  browserLocalPersistence,
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  setPersistence,
  signInAnonymously,
  signInWithPopup,
  signOut,
  type User,
} from "firebase/auth";

const config = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY ?? "",
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN ?? "",
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID ?? "",
  appId: import.meta.env.VITE_FIREBASE_APP_ID ?? "",
};

export interface SessionUser {
  uid: string;
  name: string;
  email: string;
  photo: string | null;
  isGuest: boolean;
}

export const isAuthConfigured = Boolean(
  config.apiKey && config.authDomain && config.projectId && config.appId,
);

const auth = isAuthConfigured ? getAuth(initializeApp(config)) : null;
const ready = auth
  ? setPersistence(auth, browserLocalPersistence).catch(() => undefined)
  : Promise.resolve();

function toSession(user: User | null): SessionUser | null {
  return (
    user && {
      uid: user.uid,
      name: user.displayName ?? "",
      email: user.email ?? "",
      photo: user.photoURL,
      isGuest: user.isAnonymous,
    }
  );
}

/** Avisa la sesión actual y cada cambio. Devuelve cómo dejar de oír. */
export function watchSession(
  onChange: (user: SessionUser | null) => void,
): () => void {
  if (!auth) {
    onChange(null);
    return () => undefined;
  }
  return onAuthStateChanged(auth, (user) => onChange(toSession(user)));
}

export async function getSessionToken(): Promise<string | null> {
  return (await auth?.currentUser?.getIdToken()) ?? null;
}

export async function signInGoogle(): Promise<void> {
  if (!auth) throw new Error("not-configured");
  await ready;
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  await signInWithPopup(auth, provider);
}

export async function signInGuest(): Promise<void> {
  if (!auth) throw new Error("not-configured");
  await ready;
  await signInAnonymously(auth);
}

export async function endSession(): Promise<void> {
  if (auth) await signOut(auth);
}

/** Mensaje claro para cada fallo al entrar ("" = lo canceló la persona). */
export function signInError(error: unknown): string {
  const code = (error as { code?: string })?.code ?? "";
  switch (code) {
    case "auth/popup-closed-by-user":
    case "auth/cancelled-popup-request":
    case "auth/user-cancelled":
      return "";
    case "auth/popup-blocked":
      return "Tu navegador bloqueó la ventana de Google. Permite las ventanas emergentes para esta página e inténtalo de nuevo.";
    case "auth/network-request-failed":
      return "No hay conexión a internet. Revisa tu red e inténtalo de nuevo.";
    case "auth/too-many-requests":
      return "Hubo demasiados intentos seguidos. Espera unos minutos.";
    case "auth/unauthorized-domain":
      return "Esta dirección web todavía no está autorizada para iniciar sesión con Google.";
    case "auth/operation-not-allowed":
    case "auth/admin-restricted-operation":
      return "La demostración no está disponible en este momento. Entra con Google.";
    case "auth/user-disabled":
      return "Esta cuenta está deshabilitada.";
    default:
      return "No pudimos iniciar la sesión. Inténtalo de nuevo.";
  }
}
