// Many browsers have no Bosnian date names ("2026 M12 15"), so these are our own.
const BS = ['januar', 'februar', 'mart', 'april', 'maj', 'juni', 'juli', 'august', 'septembar', 'oktobar', 'novembar', 'decembar']
const split = (day: string) => ({ y: day.slice(0, 4), m: BS[Number(day.slice(5, 7)) - 1], d: Number(day.slice(8, 10)) })
const en = (day: string, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('en-GB', { ...options, timeZone: 'UTC' }).format(new Date(`${day}T00:00:00Z`))

/** "9 Jan 2027", "9. jan 2027." */
export function longDay(day: string, lang: string): string {
  if (lang !== 'bs') return en(day, { day: 'numeric', month: 'short', year: 'numeric' })
  const { y, m, d } = split(day)
  return `${d}. ${m.slice(0, 3)} ${y}.`
}
export const monthOf = (day: string, lang: string) => (lang === 'bs' ? split(day).m.slice(0, 3) : en(day, { month: 'short' }))
/** "January 2027", "januar 2027." */
export const monthYear = (day: string, lang: string) => (lang === 'bs' ? `${split(day).m} ${split(day).y}.` : en(day, { month: 'long', year: 'numeric' }))

/** Local day as YYYY-MM-DD. */
export function today(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
