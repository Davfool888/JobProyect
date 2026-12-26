import { Link } from "react-router-dom";
import type { CvReport } from "../../services/applications";

function Terms({
  title,
  items,
  missing,
}: {
  title: string;
  items: string[];
  missing?: boolean;
}) {
  if (!items.length) return null;
  return (
    <div>
      <p className="card-sub">{title}</p>
      <ul className="cv-terms">
        {items.map((item) => (
          <li key={item} className={missing ? "chip chip-missing" : "chip"}>
            {item}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Qué pide la oferta, qué encontró un lector de PDF y qué completar. */
export function CvReportView({ report }: { report: CvReport }) {
  return (
    <div className="cv-report">
      {report.score === null ? (
        <p>La oferta no detalla suficientes requisitos para comparar.</p>
      ) : (
        <p>
          <strong>{report.score}%</strong> de lo que pide la oferta aparece en
          este PDF. Es un cálculo de Job Agent; cada empresa usa su propio
          filtro.
        </p>
      )}
      <Terms title="Aparece" items={report.found} />
      <Terms title="Está en tu perfil, pero no salió" items={report.unused} />
      <Terms
        title="No está en tu perfil. Agrégalo solo si de verdad lo sabes"
        items={report.missing}
        missing
      />
      {(report.checks.length > 0 || report.warnings.length > 0) && (
        <>
          <p className="card-sub">Para mejorar esta hoja de vida</p>
          <ul className="cv-checks">
            {report.checks.map((check) => (
              <li key={check.code}>{check.message}</li>
            ))}
            {report.warnings.map((text) => (
              <li key={text}>{text}</li>
            ))}
          </ul>
        </>
      )}
      {(report.checks.length > 0 || report.missing.length > 0) && (
        <Link className="btn btn-ghost btn-sm" to="/perfil">
          Completar mi perfil
        </Link>
      )}
    </div>
  );
}
