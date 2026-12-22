/** Dates, counts and lists, written the same way everywhere. */

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
] as const;

/** "2 February 2023" */
export function onDay(day: string): string {
  const [year, month, date] = day.split("-").map(Number);
  return `${date} ${MONTHS[month! - 1]} ${year}`;
}

/** "2 Feb 2023" */
export function shortDay(day: string): string {
  const [year, month, date] = day.split("-").map(Number);
  return `${date} ${MONTHS[month! - 1]!.slice(0, 3)} ${year}`;
}

/** "February 2023" */
export function inMonth(day: string): string {
  const [year, month] = day.split("-").map(Number);
  return `${MONTHS[month! - 1]} ${year}`;
}

/** "Feb 2023" */
export function shortMonth(day: string): string {
  const [year, month] = day.split("-").map(Number);
  return `${MONTHS[month! - 1]!.slice(0, 3)} ${year}`;
}

export function number(value: number): string {
  return value.toLocaleString("en-US");
}

/** "1 lab", "4 labs". */
export function count(value: number, one: string, many = `${one}s`): string {
  return `${number(value)} ${value === 1 ? one : many}`;
}

/** "a, b and c" */
export function list(items: readonly string[]): string {
  if (items.length < 2) return items[0] ?? "";
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

/** "3 years and 2 months", "5 months", "12 days". */
export function duration(from: string, to: string): string {
  const days = daysBetween(from, to);
  if (days < 45) return count(days, "day");
  const months = Math.round(days / 30.44);
  if (months < 12) return count(months, "month");
  const years = Math.floor(months / 12);
  const rest = months % 12;
  return rest === 0 ? count(years, "year") : `${count(years, "year")} and ${count(rest, "month")}`;
}

/** Last day of a month given as "2022-03", but never later than `today`. */
export function endOfMonth(month: string, today: string): string {
  const [year, index] = month.split("-").map(Number);
  const last = new Date(Date.UTC(year!, index!, 0)).toISOString().slice(0, 10);
  return last < today ? last : today;
}

/** "1 in 377", for a share between 0 and 1. */
export function oneIn(hits: number, total: number): string {
  return `1 in ${number(Math.max(1, Math.round(total / hits)))}`;
}

/** "an intron variant", "a donor loss". */
export function withArticle(words: string): string {
  return `${/^[aeiou]/i.test(words) ? "an" : "a"} ${words}`;
}

/** Mitochondria have DNA of their own, which is not a chromosome of the cell. */
export function chromosome(chr: string): string {
  return chr === "MT" ? "mitochondrial DNA" : `chromosome ${chr}`;
}

/** "on chromosome 7", "in the mitochondrial DNA" */
export function onChromosome(chr: string): string {
  return chr === "MT" ? "in the mitochondrial DNA" : `on chromosome ${chr}`;
}

/** "chr7:117,559,590" */
export function coordinate(chr: string, position: number): string {
  return `${chr === "MT" ? "MT" : `chr${chr}`}:${number(position)}`;
}

export function capital(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
