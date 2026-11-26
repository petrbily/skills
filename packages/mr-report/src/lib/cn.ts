import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

/**
 * Merge conditional class names, letting later Tailwind utilities win over
 * earlier conflicting ones (the same helper as cn in petrbily/internal-apps).
 */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
