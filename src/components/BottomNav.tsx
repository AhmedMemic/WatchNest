import { NavLink } from 'react-router-dom'
import { useT } from '../i18n/I18nProvider'
import type { MessageKey } from '../i18n/en'
import { Icon, type IconName } from './Icon'
import styles from './BottomNav.module.css'

const items: { to: string; icon: IconName; label: MessageKey }[] = [
  { to: '/', icon: 'home', label: 'nav.home' },
  { to: '/library', icon: 'library', label: 'nav.library' },
  { to: '/upcoming', icon: 'upcoming', label: 'nav.upcoming' },
  { to: '/for-you', icon: 'star', label: 'nav.forYou' },
]

export function BottomNav() {
  const { t } = useT()
  return (
    <nav className={styles.nav}>
      {items.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          end={item.to === '/'}
          className={({ isActive }) => (isActive ? `${styles.link} ${styles.active}` : styles.link)}
        >
          <Icon name={item.icon} />
          <span>{t(item.label)}</span>
        </NavLink>
      ))}
    </nav>
  )
}
