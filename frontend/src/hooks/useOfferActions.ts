import { useState } from "react";
import { errorText } from "../services/api";
import {
  deleteApplication,
  recordSent,
  startApplication,
  type Application,
} from "../services/applications";
import {
  setOfferStatus,
  type Offer,
  type OfferStatus,
} from "../services/offers";
import { useToast } from "./useToast";

/** Postularse, guardar o descartar desde listas y detalle. */
export function useOfferActions(onDone: () => void) {
  const toast = useToast();
  const [panel, setPanel] = useState<Application | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const attempt = async (id: string, work: () => Promise<void>) => {
    setBusy(id);
    try {
      await work();
      onDone();
    } catch (error) {
      toast(errorText(error), { tone: "error" });
    } finally {
      setBusy(null);
    }
  };

  const mark = (offer: Offer, status: OfferStatus, text: string) =>
    attempt(offer.id, async () => {
      const before = offer.status;
      await setOfferStatus(offer.id, status);
      toast(text, {
        action: {
          label: "Deshacer",
          run: () =>
            void attempt(offer.id, () => setOfferStatus(offer.id, before)),
        },
      });
    });

  return {
    busy,
    panel,
    setPanel,
    apply: (offer: Offer) =>
      attempt(offer.id, async () => setPanel(await startApplication(offer.id))),
    /** La persona ya se postuló por su cuenta en el portal. */
    sent: (offer: Offer) =>
      attempt(offer.id, async () => {
        const before = offer.status;
        await recordSent(offer.id);
        toast("Quedó en tus postulaciones enviadas.", {
          action: {
            label: "Deshacer",
            run: () =>
              void attempt(offer.id, async () => {
                await deleteApplication(offer.id);
                if (before !== "new") await setOfferStatus(offer.id, before);
              }),
          },
        });
      }),
    save: (offer: Offer) => mark(offer, "kept", "Oferta guardada."),
    discard: (offer: Offer) => mark(offer, "discarded", "Oferta descartada."),
    restore: (offer: Offer) =>
      mark(offer, "new", "La oferta volvió a tus pendientes."),
  };
}
