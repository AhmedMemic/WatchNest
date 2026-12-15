import { expect, test } from 'vitest'
import { longDay, monthOf, monthYear } from './dates'

test('dates in both languages, without relying on the browser for Bosnian', () => {
  expect([longDay('2027-01-09', 'en'), monthOf('2027-01-09', 'en'), monthYear('2027-01-09', 'en')]).toEqual(['9 Jan 2027', 'Jan', 'January 2027'])
  expect([longDay('2026-12-15', 'bs'), monthOf('2026-12-15', 'bs'), monthYear('2026-12-15', 'bs')]).toEqual(['15. dec 2026.', 'dec', 'decembar 2026.'])
})
