import { expect, test } from 'vitest'
import { dayPart } from './greeting'

test('day parts at their edges', () => {
  expect([4, 5, 11, 12, 17, 18, 0].map(dayPart)).toEqual([
    'evening', 'morning', 'morning', 'afternoon', 'afternoon', 'evening', 'evening',
  ])
})
