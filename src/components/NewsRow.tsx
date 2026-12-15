import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import type { Brief } from '../types'
import { Poster, titlePath } from './Poster'
import styles from './NewsRow.module.css'

interface NewsRowProps {
  info: Brief
  /** Lines under the title. */
  lines: (string | undefined)[]
  /** In place of the poster on the left, e.g. the day. */
  lead?: ReactNode
  fresh?: boolean
  onOpen?: () => void
}

export function NewsRow({ info, lines, lead, fresh, onOpen }: NewsRowProps) {
  return (
    <Link to={titlePath(info.id)} className={fresh ? `${styles.row} ${styles.fresh}` : styles.row} onClick={onOpen}>
      {lead}
      <div className={styles.thumb}><Poster info={info} /></div>
      <span className={styles.text}>
        <b>{info.title}</b>
        {lines.filter(Boolean).map((l, i) => <span key={i}>{l}</span>)}
      </span>
      {fresh && <span className={styles.dot} aria-hidden="true" />}
    </Link>
  )
}
