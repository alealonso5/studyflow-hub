import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import {
  Bell,
  Flame,
  GraduationCap,
  LogIn,
  LogOut,
  Search,
  Timer,
  TrendingUp,
  type LucideIcon,
} from "lucide-react";
import { useState } from "react";

import { useAuth } from "@/features/auth/useAuth";
import { navItems, student } from "@/lib/mock-data";
import { cn } from "@/lib/utils";

export function Sidebar() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const navigate = useNavigate();
  const { signOut, user } = useAuth();
  const [logoutError, setLogoutError] = useState<string | null>(null);
  const isActive = (to: string) => (to === "/" ? pathname === "/" : pathname.startsWith(to));

  async function handleSignOut() {
    setLogoutError(null);

    try {
      await signOut();
      await navigate({ to: "/login" });
    } catch (error) {
      setLogoutError(error instanceof Error ? error.message : "No se pudo cerrar sesion.");
    }
  }

  return (
    <aside className="sticky top-0 hidden h-screen w-72 shrink-0 border-r border-sidebar-border bg-sidebar text-sidebar-foreground md:flex">
      <div className="flex min-h-0 w-full flex-col bg-[var(--gradient-navy)]">
        <div className="px-5 pb-4 pt-5">
          <Link
            to="/"
            className="flex items-center gap-3 rounded-2xl px-2 py-2 transition-colors hover:bg-sidebar-accent/70"
          >
            <div className="grid size-11 place-items-center rounded-2xl bg-sidebar-primary text-sidebar-primary-foreground shadow-primary">
              <GraduationCap className="size-6" />
            </div>
            <div className="min-w-0 leading-tight">
              <p className="truncate text-base font-bold">Academia</p>
              <p className="truncate text-xs font-medium text-sidebar-muted">
                Study command center
              </p>
            </div>
          </Link>

          <div className="mt-5 flex items-center gap-2 rounded-2xl border border-sidebar-border bg-white/[0.06] px-3 py-2.5 text-sidebar-muted">
            <Search className="size-4 shrink-0" />
            <span className="truncate text-xs font-medium">Buscar asignaturas, apuntes...</span>
          </div>
        </div>

        <nav className="flex-1 space-y-1.5 overflow-y-auto px-4 py-2">
          {navItems.map((item) => {
            const active = isActive(item.to);
            return (
              <Link
                key={item.to}
                to={item.to}
                className={cn(
                  "group relative flex h-11 items-center gap-3 rounded-2xl px-3 text-sm font-semibold transition-all",
                  active
                    ? "bg-sidebar-primary text-sidebar-primary-foreground shadow-primary"
                    : "text-sidebar-muted hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
                )}
              >
                <span
                  className={cn(
                    "grid size-8 place-items-center rounded-xl transition-colors",
                    active ? "bg-white/[0.16]" : "bg-white/[0.04] group-hover:bg-white/[0.08]",
                  )}
                >
                  <item.icon className="size-[17px]" />
                </span>
                <span className="truncate">{item.label}</span>
                {active ? <span className="ml-auto size-1.5 rounded-full bg-white/90" /> : null}
              </Link>
            );
          })}
        </nav>

        <div className="space-y-3 px-4 pb-4">
          <div className="rounded-3xl border border-sidebar-border bg-white/[0.06] p-4 shadow-soft">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-[11px] font-bold uppercase text-sidebar-muted">Semana</p>
                <p className="mt-1 text-2xl font-bold">{student.weeklyDoneHours}h</p>
              </div>
              <div className="grid size-10 place-items-center rounded-2xl bg-success/[0.18] text-success">
                <TrendingUp className="size-5" />
              </div>
            </div>
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full bg-success transition-[width] duration-700"
                style={{ width: `${student.weeklyProgress}%` }}
              />
            </div>
            <p className="mt-2 text-xs font-medium text-sidebar-muted">
              {student.weeklyProgress}% del objetivo semanal
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <MiniStat icon={Flame} label="Racha" value={`${student.streak}d`} />
            <MiniStat icon={Timer} label="Hoy" value="95m" />
          </div>
        </div>

        <div className="border-t border-sidebar-border p-4">
          <div className="flex items-center gap-3 rounded-2xl bg-white/[0.05] p-2.5">
            <div className="grid size-10 shrink-0 place-items-center rounded-2xl bg-sidebar-primary text-sm font-bold text-sidebar-primary-foreground">
              {user ? getInitials(user.email) : student.initials}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">
                {user?.email ?? "Sesion no iniciada"}
              </p>
              <p className="truncate text-[11px] font-medium text-sidebar-muted">
                {user ? "Supabase Auth" : "Entra para guardar datos"}
              </p>
            </div>
            {user ? (
              <button
                type="button"
                aria-label="Cerrar sesion"
                className="grid size-9 shrink-0 place-items-center rounded-xl text-sidebar-muted transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
                onClick={handleSignOut}
              >
                <LogOut className="size-4" />
              </button>
            ) : (
              <Link
                to="/login"
                aria-label="Iniciar sesion"
                className="grid size-9 shrink-0 place-items-center rounded-xl text-sidebar-muted transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
              >
                <LogIn className="size-4" />
              </Link>
            )}
          </div>
          {logoutError ? (
            <p className="mt-2 px-2 text-xs font-medium text-destructive">{logoutError}</p>
          ) : null}
        </div>
      </div>
    </aside>
  );
}

function getInitials(email?: string) {
  if (!email) {
    return "US";
  }

  return email.slice(0, 2).toUpperCase();
}

function MiniStat({
  icon: Icon,
  label,
  value,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-2xl border border-sidebar-border bg-white/[0.05] p-3">
      <Icon className="size-4 text-sidebar-muted" />
      <p className="mt-2 text-lg font-bold">{value}</p>
      <p className="text-[11px] font-medium text-sidebar-muted">{label}</p>
    </div>
  );
}
