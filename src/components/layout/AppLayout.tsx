import { type ReactNode } from "react";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { GraduationCap, LogIn, LogOut, Search } from "lucide-react";

import { Sidebar } from "./Sidebar";
import { useAuth } from "@/features/auth/useAuth";
import { navItems } from "@/lib/mock-data";
import { cn } from "@/lib/utils";

export function AppLayout({
  children,
  viewportFit = false,
}: {
  children: ReactNode;
  viewportFit?: boolean;
}) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const navigate = useNavigate();
  const { signOut, user } = useAuth();
  const isActive = (to: string) => (to === "/" ? pathname === "/" : pathname.startsWith(to));

  async function handleSignOut() {
    try {
      await signOut();
      await navigate({ to: "/login" });
    } catch (error) {
      window.alert(error instanceof Error ? error.message : "No se pudo cerrar sesion.");
    }
  }

  return (
    <div
      className={cn(
        "app-canvas flex min-h-screen w-full bg-background",
        viewportFit && "lg:h-dvh lg:min-h-0 lg:overflow-hidden",
      )}
    >
      <Sidebar />

      <div className={cn("flex min-w-0 flex-1 flex-col", viewportFit && "lg:min-h-0")}>
        <header className="sticky top-0 z-20 border-b border-border/70 bg-background/[0.88] px-4 py-3 backdrop-blur-xl md:hidden">
          <div className="flex items-center justify-between gap-3">
            <Link to="/" className="flex min-w-0 items-center gap-2">
              <div className="grid size-9 shrink-0 place-items-center rounded-xl bg-primary text-primary-foreground shadow-primary">
                <GraduationCap className="size-5" />
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-foreground">Academia</p>
                <p className="truncate text-[11px] font-semibold text-muted-foreground">
                  Plan universitario
                </p>
              </div>
            </Link>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                aria-label="Buscar"
                className="grid size-9 place-items-center rounded-xl border border-border bg-card text-muted-foreground shadow-soft transition-colors hover:bg-accent hover:text-accent-foreground"
              >
                <Search className="size-4" />
              </button>
              {user ? (
                <button
                  type="button"
                  aria-label="Cerrar sesion"
                  className="grid size-9 place-items-center rounded-xl border border-border bg-card text-muted-foreground shadow-soft transition-colors hover:bg-accent hover:text-accent-foreground"
                  onClick={handleSignOut}
                >
                  <LogOut className="size-4" />
                </button>
              ) : (
                <Link
                  to="/login"
                  aria-label="Iniciar sesion"
                  className="grid size-9 place-items-center rounded-xl border border-border bg-card text-muted-foreground shadow-soft transition-colors hover:bg-accent hover:text-accent-foreground"
                >
                  <LogIn className="size-4" />
                </Link>
              )}
            </div>
          </div>

          <nav className="-mx-1 mt-3 flex gap-1 overflow-x-auto pb-1">
            {navItems.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                className={cn(
                  "flex h-9 shrink-0 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold transition-colors",
                  isActive(item.to)
                    ? "bg-primary text-primary-foreground shadow-primary"
                    : "bg-card/70 text-muted-foreground hover:bg-accent hover:text-accent-foreground",
                )}
              >
                <item.icon className="size-3.5" />
                {item.label}
              </Link>
            ))}
          </nav>
        </header>

        <main
          className={cn(
            "flex-1 px-4 py-6 sm:px-6 md:px-8 lg:px-10 lg:py-8 xl:px-12",
            viewportFit && "lg:min-h-0 lg:overflow-hidden lg:py-3",
          )}
        >
          <div className={cn("mx-auto w-full max-w-7xl", viewportFit && "lg:h-full lg:min-h-0")}>
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}

interface PageHeaderProps {
  title: ReactNode;
  subtitle?: ReactNode;
  action?: ReactNode;
}

export function PageHeader({ title, subtitle, action }: PageHeaderProps) {
  return (
    <header className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <h1 className="text-2xl font-bold text-foreground sm:text-3xl">{title}</h1>
        {subtitle ? (
          <p className="mt-1.5 text-sm text-muted-foreground sm:text-base">{subtitle}</p>
        ) : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </header>
  );
}
