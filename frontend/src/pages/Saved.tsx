import { Link } from "react-router-dom";
import { Bookmark } from "lucide-react";
import { EmptyState } from "../components/jobs/States";
import { OfferList } from "../components/offers/OfferList";
import { Page } from "../components/ui";

export function Saved() {
  return (
    <Page
      title="Guardadas"
      subtitle="Las que quieres pensar con calma antes de postularte."
    >
      <OfferList
        query={{ view: "saved" }}
        empty={
          <EmptyState
            icon={<Bookmark />}
            title="No tienes ofertas guardadas"
            hint="Guarda una oferta con el marcador para encontrarla aquí."
            action={
              <Link className="btn btn-primary" to="/descubrir">
                Ir a descubrir
              </Link>
            }
          />
        }
      />
    </Page>
  );
}
