/**
 * How full a bar is after `seconds`, for work that can't say how far along it is. It moves quickly
 * at first, is about 70% full at the usual time, and never reaches the end until the work does.
 */
export const progressAt = (seconds: number, usual: number) => Math.min(95, Math.round(95 * (1 - Math.exp((-1.35 * Math.max(0, seconds)) / Math.max(1, usual)))));
