// Arithmetic is done in integer pence to avoid floating point drift.
export const toPence = (v) => Math.round(Number(v || 0) * 100)
export const fromPence = (p) => p / 100
export const sum = (list, fn = (x) => x) => fromPence(list.reduce((t, x) => t + toPence(fn(x)), 0))
export const round2 = (v) => fromPence(toPence(v))
export const fmtMoney = (v, currency = 'GBP') => new Intl.NumberFormat('en-GB', { style: 'currency', currency }).format(Number(v || 0))
