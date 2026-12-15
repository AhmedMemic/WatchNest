import { useEffect, useLayoutEffect } from 'react'
import { HashRouter, Navigate, Route, Routes, useLocation, useNavigationType } from 'react-router-dom'
import { checkIfDue } from './releases/check'
import { startSync } from './sync/sync'
import { BottomNav } from './components/BottomNav'
import { HomePage } from './features/home/HomePage'
import { LibraryPage } from './features/library/LibraryPage'
import { UpcomingPage } from './features/upcoming/UpcomingPage'
import { ForYouPage } from './features/foryou/ForYouPage'
import { InboxPage } from './features/inbox/InboxPage'
import { SearchPage } from './features/search/SearchPage'
import { AddPage } from './features/add/AddPage'
import { PickPage } from './features/pick/PickPage'
import { StatsPage } from './features/stats/StatsPage'
import { DetailsPage } from './features/details/DetailsPage'
import { SettingsPage } from './features/settings/SettingsPage'

export function App() {
  useEffect(() => {
    void startSync()
    const look = () => { if (document.visibilityState === 'visible') void checkIfDue() }
    // a moment later, so the first screen is not slowed down
    const timer = setTimeout(look, 3000)
    document.addEventListener('visibilitychange', look)
    // ask the browser not to clear the library when storage runs low
    void navigator.storage?.persist?.().catch(() => false)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', look)
    }
  }, [])

  return (
    <HashRouter>
      <ScrollToTop />
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/library" element={<LibraryPage />} />
        <Route path="/upcoming" element={<UpcomingPage />} />
        <Route path="/for-you" element={<ForYouPage />} />
        <Route path="/inbox" element={<InboxPage />} />
        <Route path="/search" element={<SearchPage />} />
        <Route path="/title/:id" element={<DetailsPage />} />
        <Route path="/add" element={<AddPage />} />
        <Route path="/pick" element={<PickPage />} />
        <Route path="/stats" element={<StatsPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <BottomNav />
    </HashRouter>
  )
}

const scrolls = new Map<string, number>()

/** New pages start at the top; going back returns to the old position. */
function ScrollToTop() {
  const { key } = useLocation()
  const type = useNavigationType()
  useLayoutEffect(() => {
    const y = type === 'POP' ? (scrolls.get(key) ?? 0) : 0
    window.scrollTo(0, y)
    // the list comes from IndexedDB a moment later, so try once more when it is there
    const timer = y ? setTimeout(() => window.scrollTo(0, y), 120) : undefined
    const save = () => scrolls.set(key, window.scrollY)
    window.addEventListener('scroll', save, { passive: true })
    return () => {
      clearTimeout(timer)
      window.removeEventListener('scroll', save)
    }
  }, [key, type])
  return null
}
