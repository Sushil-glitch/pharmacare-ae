export const DAY = 86_400_000;
export const today = () => new Date().toISOString().slice(0, 10);
export const isoDate = (d: Date) => d.toISOString().slice(0, 10);
export const addDays = (d: Date | string, n: number) => new Date(new Date(d).getTime() + n * DAY);
export const startOfDay = (d: Date | string) => {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
};
/** whole days from today until date (negative when in the past) */
export const daysUntil = (d: string) => Math.floor((startOfDay(d).getTime() - startOfDay(new Date()).getTime()) / DAY);
export const inRange = (d: string, from?: string, to?: string) => {
  const t = d.slice(0, 10);
  return (!from || t >= from) && (!to || t <= to);
};
