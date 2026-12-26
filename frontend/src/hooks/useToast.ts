import { createContext, useContext } from "react";

export interface ToastOptions {
  tone?: "ok" | "error";
  action?: { label: string; run: () => void };
}

export type ShowToast = (text: string, options?: ToastOptions) => void;

export const ToastContext = createContext<ShowToast>(() => undefined);

export const useToast = (): ShowToast => useContext(ToastContext);
