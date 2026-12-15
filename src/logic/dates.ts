const part = (day: string, lang: string, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat(lang === 'bs' ? 'bs-Latn' : 'en-GB', { ...options, timeZone: 'UTC' }).format(new Date(`${day}T00:00:00Z`))

/** "9 Jan 2027" */
export const longDay = (day: string, lang: string) => part(day, lang, { day: 'numeric', month: 'short', year: 'numeric' })
export const monthOf = (day: string, lang: string) => part(day, lang, { month: 'short' }).replace('.', '')
/** "January 2027" */
export const monthYear = (day: string, lang: string) => part(day, lang, { month: 'long', year: 'numeric' })

/** Local day as YYYY-MM-DD. */
export function today(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
