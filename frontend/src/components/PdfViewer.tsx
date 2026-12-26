import { useEffect, useState } from "react";
import { Download } from "lucide-react";
import { ErrorState, LoadingState } from "./jobs/States";
import { Sheet } from "./ui";
import { errorText, fetchFile } from "../services/api";

/** Muestra y descarga un PDF protegido por la sesión. */
export function PdfViewer({
  path,
  filename,
  title,
  onClose,
}: {
  path: string;
  filename: string;
  title: string;
  onClose: () => void;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    let created: string | null = null;
    fetchFile(path).then(
      (blob) => {
        if (!alive) return;
        created = URL.createObjectURL(blob);
        setUrl(created);
      },
      (e) => alive && setError(errorText(e)),
    );
    return () => {
      alive = false;
      if (created) URL.revokeObjectURL(created);
    };
  }, [path]);

  return (
    <Sheet
      title={title}
      onClose={onClose}
      wide
      footer={
        url && (
          <a className="btn btn-primary" href={url} download={filename}>
            <Download /> Descargar PDF
          </a>
        )
      }
    >
      {error ? (
        <ErrorState message={error} />
      ) : url ? (
        <iframe className="pdf-frame" src={url} title={title} />
      ) : (
        <LoadingState label="Abriendo el PDF…" />
      )}
    </Sheet>
  );
}
