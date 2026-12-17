type V = string | boolean | null | undefined | number | bigint;
export const cn = (...v: V[]) => v.filter(Boolean).join(' ');
