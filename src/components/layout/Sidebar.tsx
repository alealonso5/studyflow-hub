import { Link, useRouterState } from "@tanstack/react-router";
import { GraduationCap, Flame } from "lucide-react";

import { navItems, student } from "@/lib/mock-data";
import { cn } from "@/lib/utils";

export function Sidebar() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  const isActive = (to: string) => (to === "/" ? pathname === "/" : pathname.startsWith(to));

  return (
    <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col bg-sidebar text-sidebar-foreground md:flex">
      {/* Brand */}
      <div className="flex items-center gap-3 px-6 py-6">
        <div className="grid size-9 place-items-center rounded-xl bg-sidebar-primary shadow-primary">
          <GraduationCap className="size-5 text-sidebar-primary-foreground" />
        </div>
        <div className="leading-tight">
          <p className="text-sm font-bold tracking-tight">Academia</p>
          <p className="text-[11px] text-sidebar-muted">Plan de estudio</p>
        </div>
      </div>

      {/* Nav */}
      <nav className="flex-1 space-y-1 px-3 py-2">
        {navItems.map((item) => {
          const active = isActive(item.to);
          return (
            <Link
              key={item.to}
              to={item.to}
              className={cn(
                "group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all",
                active
                  ? "bg-sidebar-primary text-sidebar-primary-foreground shadow-primary"
                  : "text-sidebar-muted hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
              )}
            >
              <item.icon
                className={cn(
                  "size-[18px] shrink-0 transition-transform group-hover:scale-110",
                  active ? "text-sidebar-primary-foreground" : "",
                )}
              />
              <span className="truncate">{item.label}</span>
            </Link>
          );
        })}
      </nav>

      {/* Streak widget */}
      <div className="px-4 pb-3">
        <div className="rounded-2xl bg-sidebar-accent p-4">
          <div className="flex items-center gap-2 text-sidebar-muted">
            <Flame className="size-4 text-amber-400" />
            <span className="text-[11px] font-semibold uppercase tracking-wider">Racha</span>
          </div>
          <p className="mt-1.5 text-2xl font-bold text-sidebar-foreground">
            {student.streak} <span className="text-base font-medium text-sidebar-muted">días</span>
          </p>
        </div>
      </div>

      {/* User */}
      <div className="border-t border-sidebar-border px-4 py-4">
        <div className="flex items-center gap-3">
          <div className="grid size-9 shrink-0 place-items-center rounded-full bg-sidebar-primary text-xs font-bold text-sidebar-primary-foreground">
            {student.initials}
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-sidebar-foreground">{student.fullName}</p>
            <p className="truncate text-[11px] text-sidebar-muted">{student.degree}</p>
          </div>
        </div>
      </div>
    </aside>
  );
}
