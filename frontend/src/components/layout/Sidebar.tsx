import { useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import {
  Bookmark,
  ChartColumn,
  FileUser,
  House,
  Layers,
  List,
  LogOut,
  Menu,
  Moon,
  Radar,
  Send,
  Settings,
  Sun,
} from "lucide-react";
import { useAuth } from "../../hooks/useAuth";
import { useTheme } from "../../hooks/useTheme";
import { Brand } from "../Brand";

const GROUPS = [
  {
    title: "Buscar",
    links: [
      { to: "/inicio", label: "Inicio", icon: House },
      { to: "/descubrir", label: "Descubrir", icon: Layers },
      { to: "/ofertas", label: "Ofertas encontradas", icon: List },
      { to: "/busquedas", label: "Búsqueda automática", icon: Radar },
    ],
  },
  {
    title: "Seguimiento",
    links: [
      { to: "/guardadas", label: "Guardadas", icon: Bookmark },
      { to: "/postulaciones", label: "Postulaciones", icon: Send },
      { to: "/analisis", label: "Análisis", icon: ChartColumn },
    ],
  },
  {
    title: "Tu cuenta",
    links: [
      { to: "/perfil", label: "Mi perfil", icon: FileUser },
      { to: "/ajustes", label: "Ajustes", icon: Settings },
    ],
  },
];

const BOTTOM = [
  { to: "/inicio", label: "Inicio", icon: House },
  { to: "/descubrir", label: "Descubrir", icon: Layers },
  { to: "/ofertas", label: "Ofertas", icon: List },
  { to: "/postulaciones", label: "Postulaciones", icon: Send },
];

export function Sidebar() {
  const [open, setOpen] = useState(false);
  const { user, name, logout } = useAuth();
  const { toggle, isDark } = useTheme();
  const initials = name
    .split(/\s+/)
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
  const close = () => setOpen(false);
  const { pathname } = useLocation();
  const elsewhere = !BOTTOM.some(({ to }) => pathname.startsWith(to));

  return (
    <>
      {open && <div className="scrim" onClick={close} />}
      <aside className={`sidebar${open ? " open" : ""}`}>
        <Brand />
        <nav className="sidebar-nav" aria-label="Principal">
          {GROUPS.map((group) => (
            <div key={group.title}>
              <p className="nav-title">{group.title}</p>
              {group.links.map(({ to, label, icon: Icon }) => (
                <NavLink key={to} to={to} className="nav-link" onClick={close}>
                  <Icon /> {label}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
        <div className="sidebar-foot">
          {user?.photo ? (
            <img
              src={user.photo}
              alt=""
              className="avatar"
              referrerPolicy="no-referrer"
            />
          ) : (
            <span className="avatar">{initials}</span>
          )}
          <span className="sidebar-user">
            <strong>{name}</strong>
            {user?.email && <small title={user.email}>{user.email}</small>}
          </span>
          <button
            className="icon-btn"
            onClick={toggle}
            aria-label={isDark ? "Usar tema claro" : "Usar tema oscuro"}
            title={isDark ? "Tema claro" : "Tema oscuro"}
          >
            {isDark ? <Sun size={16} /> : <Moon size={16} />}
          </button>
          <button
            className="icon-btn"
            onClick={() => void logout()}
            aria-label="Cerrar sesión"
            title="Cerrar sesión"
          >
            <LogOut size={16} />
          </button>
        </div>
      </aside>
      <nav className="bottom-nav" aria-label="Accesos">
        {BOTTOM.map(({ to, label, icon: Icon }) => (
          <NavLink key={to} to={to} onClick={close}>
            <Icon />
            {label}
          </NavLink>
        ))}
        <button
          className={elsewhere ? "active" : undefined}
          onClick={() => setOpen(true)}
          aria-expanded={open}
        >
          <Menu />
          Más
        </button>
      </nav>
    </>
  );
}
