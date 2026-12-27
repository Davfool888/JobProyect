// Habilidades que suelen pedir las ofertas según el tipo de cargo, para
// agregarlas con un toque. Solo son sugerencias: la persona elige.
import { normText } from "./profileOptions";

const COMMON = [
  "Excel",
  "Atención al cliente",
  "Ventas",
  "Trabajo en equipo",
  "Word",
  "SAP",
  "Power BI",
  "SQL",
];

const BY_ROLE: Array<[RegExp, string[]]> = [
  [
    /\b(datos|data|bi|business intelligence|cientific)/,
    [
      "SQL",
      "Power BI",
      "Excel avanzado",
      "Python",
      "DAX",
      "Power Query",
      "ETL",
      "Estadística",
    ],
  ],
  [
    /\b(desarroll|program|software|frontend|backend|full ?stack|web)/,
    [
      "JavaScript",
      "TypeScript",
      "React",
      "Python",
      "Java",
      "SQL",
      "Git",
      "APIs REST",
    ],
  ],
  [
    /\b(soporte|sistemas|infraestructura|redes|mesa de ayuda)/,
    [
      "Soporte técnico",
      "Windows Server",
      "Redes",
      "Mesa de ayuda",
      "Active Directory",
      "Office 365",
      "Linux",
      "Hardware",
    ],
  ],
  [
    /\b(contab|contador|tesorer|cartera|financ|auditor)/,
    [
      "Excel",
      "Siigo",
      "SAP",
      "NIIF",
      "Conciliaciones bancarias",
      "Cuentas por pagar",
      "Facturación electrónica",
      "Causación",
    ],
  ],
  [
    /\b(nomina|talento humano|recursos humanos|gestion humana|seleccion)/,
    [
      "Nómina",
      "Seguridad social",
      "Selección de personal",
      "Contratación",
      "Excel",
      "Bienestar laboral",
      "Capacitación",
      "SG-SST",
    ],
  ],
  [
    /\b(venta|vendedor|comercial|mercader|impulsad|cajer|tienda)/,
    [
      "Ventas",
      "Atención al cliente",
      "Negociación",
      "CRM",
      "Punto de venta",
      "Manejo de caja",
      "Merchandising",
      "Prospección",
    ],
  ],
  [
    /\b(call|servicio al cliente|atencion al cliente|contact center)/,
    [
      "Atención al cliente",
      "Servicio al cliente",
      "PQRS",
      "CRM",
      "Telemercadeo",
      "Excel",
      "Comunicación asertiva",
      "Inglés",
    ],
  ],
  [
    /\b(logistic|bodega|almacen|inventario|conductor|despach|transport|operari)/,
    [
      "Inventarios",
      "Logística",
      "Despachos",
      "Control de calidad",
      "SAP",
      "Excel",
      "Montacargas",
      "BPM",
    ],
  ],
  [
    /\b(marketing|mercadeo|redes sociales|community|publicidad|contenid)/,
    [
      "Redes sociales",
      "Google Ads",
      "Meta Ads",
      "SEO",
      "Google Analytics",
      "Canva",
      "Copywriting",
      "Email marketing",
    ],
  ],
  [
    /\b(disen|grafic|ux|ui|audiovisual)/,
    [
      "Photoshop",
      "Illustrator",
      "Figma",
      "Canva",
      "InDesign",
      "Premiere",
      "After Effects",
      "Diseño gráfico",
    ],
  ],
  [
    /\b(enfermer|salud|medic|farmac|odontolog)/,
    [
      "Atención al paciente",
      "Historia clínica",
      "Administración de medicamentos",
      "Bioseguridad",
      "Primeros auxilios",
      "Signos vitales",
      "Habilitación",
      "Facturación en salud",
    ],
  ],
  [
    /\b(administrativ|secretari|recepcion|asistente|archivo)/,
    [
      "Excel",
      "Word",
      "Atención al cliente",
      "Gestión documental",
      "Archivo",
      "Facturación",
      "Outlook",
      "Agenda",
    ],
  ],
  [
    /\b(proyecto|project|product|scrum)/,
    [
      "Gestión de proyectos",
      "Scrum",
      "Jira",
      "MS Project",
      "Excel",
      "Presupuestos",
      "Liderazgo",
      "Indicadores",
    ],
  ],
];

export function skillsForRoles(roles: string[]): string[] {
  const hits = roles.flatMap((role) => {
    const text = normText(role);
    return BY_ROLE.filter(([is]) => is.test(text)).slice(0, 2);
  });
  if (!hits.length) return COMMON;
  return [...new Set(hits.flatMap(([, skills]) => skills))].slice(0, 12);
}
