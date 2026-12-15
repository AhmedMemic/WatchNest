import { NewsRow } from '../../components/NewsRow'
import { useT } from '../../i18n/I18nProvider'
import { monthOf } from '../../logic/dates'
import type { Upcoming } from '../../types'
import styles from './Upcoming.module.css'

export function UpcomingRow({ item }: { item: Upcoming }) {
  const { t, lang } = useT()
  const what = item.what === 'season' ? t(item.info.kind === 'anime' ? 'up.part' : 'up.season', { n: item.season ?? 1 }) : t(`up.${item.what}`)
  const why = item.reason === 'planned' ? t('up.planned') : item.because && t(item.reason === 'person' ? 'up.person' : 'up.sequel', { because: item.because })
  return (
    <NewsRow
      info={item.info} lines={[what, why || undefined]}
      lead={item.date && (
        <time dateTime={item.date} className={styles.day}>
          <span>{monthOf(item.date, lang)}</span>
          <b>{Number(item.date.slice(8))}</b>
        </time>
      )}
    />
  )
}
