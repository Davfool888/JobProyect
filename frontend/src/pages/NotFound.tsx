import { Link } from "react-router-dom";
import { EmptyState } from "../components/jobs/States";
import { Page } from "../components/ui";

export function NotFound() {
  return (
    <Page title="Página no encontrada">
      <EmptyState
        title="Esta página no existe"
        hint="Puede que el enlace haya cambiado."
        action={
          <Link className="btn btn-primary" to="/inicio">
            Ir al inicio
          </Link>
        }
      />
    </Page>
  );
}
