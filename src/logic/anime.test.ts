import { expect, test } from 'vitest'
import { onePerShow, seasonsOf, type AnimeNode } from './anime'

const graph = (...list: [number, string, string, number[]][]) =>
  new Map<number, AnimeNode>(list.map(([id, format, start, links]) => [id, { id, format, start, links, status: 'FINISHED' }]))

test('seasons joined through a movie are one card, the movie is not a season', () => {
  const g = graph([1, 'TV', '2019', [2]], [2, 'MOVIE', '2020', [1, 3]], [3, 'TV', '2021', [2]])
  expect(seasonsOf(3, g).map((n) => n.id)).toEqual([1, 3])
  expect(seasonsOf(2, g).map((n) => n.id)).toEqual([2])
  expect(onePerShow([3, 2, 1], g)).toEqual([1, 2])
})

test('Naruto and Shippuden stay separate', () => {
  const g = graph([20, 'TV', '2002', [1735]], [1735, 'TV', '2007', [20, 97938]], [97938, 'TV', '2017', [1735]])
  expect(seasonsOf(20, g).map((n) => n.id)).toEqual([20])
  expect(seasonsOf(1735, g).map((n) => n.id)).toEqual([1735])
})
