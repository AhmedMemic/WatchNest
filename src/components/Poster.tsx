import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useT } from '../i18n/I18nProvider'
import { hasUnseen } from '../logic/library'
import type { Brief, Title, TitleInfo } from '../types'
import { Icon } from './Icon'
import styles from './Poster.module.css'

export const titlePath = (id: string) => `/title/${id}`

/** Poster picture; shows the title in its place when there is none. */
export function Poster({ info, eager }: { info: Pick<TitleInfo, 'title' | 'poster'>; eager?: boolean }) {
  const [failed, setFailed] = useState<string>()
  return (
    <div className={styles.poster}>
      {info.poster && failed !== info.poster ? (
        // crossOrigin lets the service worker keep a normal (not opaque) copy for offline
        <img
          src={info.poster} alt="" crossOrigin="anonymous" loading={eager ? 'eager' : 'lazy'} decoding="async"
          onError={() => setFailed(info.poster)}
        />
      ) : (
        <span>{info.title}</span>
      )}
    </div>
  )
}

export function StarsLabel({ rating }: { rating: number }) {
  const { t } = useT()
  return (
    <span className={styles.stars} role="img" aria-label={t('details.stars', { n: rating })}>
      {Array.from({ length: rating }, (_, i) => <Icon key={i} name="star" size={13} filled />)}
    </span>
  )
}

export interface Label {
  text: string
  strong?: boolean
}

export function PosterCard({ title, label }: { title: Brief & Partial<Title>; label?: Label }) {
  const { t } = useT()
  return (
    <Link to={titlePath(title.id)} className={styles.card}>
      <Poster info={title} />
      <span className={styles.name}>{title.title}</span>
      {label && <span className={label.strong ? styles.must : styles.label}>{label.text}</span>}
      {!label && hasUnseen(title) && <span className={styles.must}>{t('library.seasonsOf', { a: title.seasonsWatched!, b: title.seasonsReleased! })}</span>}
      {title.rating ? <StarsLabel rating={title.rating} /> : null}
      {title.mustWatch && <span className={styles.must}>{t('details.mustWatch')}</span>}
    </Link>
  )
}

export function PosterGrid({ titles }: { titles: Title[] }) {
  return <div className={styles.grid}>{titles.map((x) => <PosterCard key={x.id} title={x} />)}</div>
}

export function PosterRow<T extends Brief>({ titles, label }: { titles: T[]; label?: (t: T) => Label | undefined }) {
  return <div className={styles.row}>{titles.map((x) => <PosterCard key={x.id} title={x} label={label?.(x)} />)}</div>
}
