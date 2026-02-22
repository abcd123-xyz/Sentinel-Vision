import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";
import { format } from "date-fns";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatMilitaryTime(date: Date | string | number) {
  return format(new Date(date), "HH:mm:ss.SSS 'Z'");
}

export function formatSeverity(severity: string) {
  switch (severity.toLowerCase()) {
    case 'critical': return 'bg-destructive text-destructive-foreground animate-pulse glow-destructive';
    case 'high': return 'bg-orange-600 text-white';
    case 'medium': return 'bg-yellow-500 text-black';
    case 'low': return 'bg-blue-500 text-white';
    default: return 'bg-muted text-muted-foreground';
  }
}
