// Exact fixed-point arithmetic. Monetary fields are integer cents; rates,
// quantities and prices retain 18 fractional digits until the final division.
export const scale = 10n ** 18n
export function decimal(text: string, digits = 18): bigint | undefined {
  if (text.length > 64 || !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(text)) return
  const [whole, frac = ''] = text.replace(/^[+-]/, '').split('.')
  if (frac.length > digits) return
  return BigInt(whole + frac.padEnd(digits, '0')) * (text.startsWith('-') ? -1n : 1n)
}
export const abs = (x: bigint) => (x < 0n ? -x : x)
export function round(num: bigint, den: bigint) {
  return (num < 0n ? -1n : 1n) * ((abs(num) + den / 2n) / den)
}
export function money(cents: bigint) {
  const n = abs(cents)
  return `${cents < 0n ? '-' : ''}${n / 100n}.${String(n % 100n).padStart(2, '0')}`
}
