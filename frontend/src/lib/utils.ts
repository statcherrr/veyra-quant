export function cn(c: string[]): string;
 export function cn(...c: (string | false | null | undefined)[]): string;
 export function cn(...c: any[]) {
  return c.filter(Boolean).join(" ");
}
