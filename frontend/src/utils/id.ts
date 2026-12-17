export const uid = (prefix = '') => `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
export const pad = (n: number, w = 5) => String(n).padStart(w, '0');
