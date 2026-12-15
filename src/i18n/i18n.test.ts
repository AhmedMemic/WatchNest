import { expect, test } from 'vitest'
import { bs } from './bs'
import { en, type MessageKey } from './en'

test('both languages use the same {placeholders}', () => {
  const vars = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort()
  for (const key of Object.keys(en) as MessageKey[]) expect(vars(bs[key]), key).toEqual(vars(en[key]))
})
