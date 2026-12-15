/** Runs `work` for every item, at most `size` at a time; results keep the order. */
export async function pool<T, R>(list: T[], size: number, work: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = []
  let i = 0
  const run = async () => {
    while (i < list.length) {
      const n = i++
      out[n] = await work(list[n])
    }
  }
  await Promise.all(Array.from({ length: size }, run))
  return out
}
