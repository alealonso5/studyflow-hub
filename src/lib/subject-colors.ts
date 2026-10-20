import type { SubjectColor } from "./mock-data";

/** Decorative per-subject accent classes (chips/icons only). */
export const subjectColorMap: Record<
  SubjectColor,
  { bg: string; text: string; bar: string; ring: string; soft: string }
> = {
  blue: {
    bg: "bg-blue-500",
    text: "text-blue-600",
    bar: "bg-blue-500",
    ring: "ring-blue-500/20",
    soft: "bg-blue-500/10",
  },
  green: {
    bg: "bg-emerald-500",
    text: "text-emerald-600",
    bar: "bg-emerald-500",
    ring: "ring-emerald-500/20",
    soft: "bg-emerald-500/10",
  },
  amber: {
    bg: "bg-amber-500",
    text: "text-amber-600",
    bar: "bg-amber-500",
    ring: "ring-amber-500/20",
    soft: "bg-amber-500/10",
  },
  violet: {
    bg: "bg-violet-500",
    text: "text-violet-600",
    bar: "bg-violet-500",
    ring: "ring-violet-500/20",
    soft: "bg-violet-500/10",
  },
  rose: {
    bg: "bg-rose-500",
    text: "text-rose-600",
    bar: "bg-rose-500",
    ring: "ring-rose-500/20",
    soft: "bg-rose-500/10",
  },
  cyan: {
    bg: "bg-cyan-500",
    text: "text-cyan-600",
    bar: "bg-cyan-500",
    ring: "ring-cyan-500/20",
    soft: "bg-cyan-500/10",
  },
};
