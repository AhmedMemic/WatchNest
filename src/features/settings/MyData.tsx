import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Section } from '../../components/Page'
import { titlePath } from '../../components/Poster'
import { importBackup, importMarks, type ImportResult } from '../../db/actions'
import { useTitles, useTmdbKey } from '../../db/queries'
import { useT } from '../../i18n/I18nProvider'
import { makeBackup, parseBackup } from '../../logic/backup'
import { parseChecklist } from '../../logic/checklist'
import { checkIfDue } from '../../releases/check'
import { today } from '../../logic/dates'
import type { Title } from '../../types'
import ui from '../../components/ui.module.css'
import styles from './Settings.module.css'

export function MyData() {
  const { t } = useT()
  const titles = useTitles()
  const [message, setMessage] = useState<{ ok: boolean; text: string }>()

  async function open(file: File | undefined) {
    if (!file) return
    let rows: Title[]
    try {
      rows = parseBackup(await file.text())
    } catch {
      setMessage({ ok: false, text: t('data.badFile') })
      return
    }
    setMessage({ ok: true, text: t('data.imported', { n: await importBackup(rows) }) })
  }

  return (
    <>
      <Section title={t('data.title')}>
        <p>{t('data.count', { n: titles?.filter((x) => x.status !== 'hidden').length ?? 0 })}</p>
        <div className={styles.buttons}>
          <button type="button" className={ui.secondary} disabled={!titles?.length} onClick={() => titles && download(titles)}>{t('data.export')}</button>
          <label className={`${ui.secondary} ${styles.file}`}>
            {t('data.import')}
            <input type="file" accept="application/json,.json" onChange={(e) => { void open(e.target.files?.[0]); e.target.value = '' }} />
          </label>
        </div>
        <div role="status">{message && <p className={message.ok ? undefined : ui.error}>{message.text}</p>}</div>
      </Section>
      <Section title={t('add.title')}>
        <p className={ui.muted}>{t('add.help')}</p>
        <Link to="/add" className={ui.secondary}>{t('add.title')}</Link>
      </Section>
      <Section title={t('data.checklist')}><Checklist /></Section>
    </>
  )
}

function Checklist() {
  const { t } = useT()
  const key = useTmdbKey()
  const [code, setCode] = useState('')
  const [progress, setProgress] = useState<{ done: number; total: number }>()
  const [result, setResult] = useState<ImportResult>()
  const [bad, setBad] = useState(false)
  const busy = !!progress && !result

  async function run() {
    const marks = parseChecklist(code)
    setBad(!marks.length)
    setResult(undefined)
    setProgress(undefined)
    if (!marks.length || !key) return
    setResult(await importMarks(marks, key, (done, total) => setProgress({ done, total })))
    void checkIfDue(true)
  }

  return (
    <>
      <p className={ui.muted}>{t('data.checklistHelp')}</p>
      <label className={styles.form}>
        {t('data.checklistLabel')}
        <textarea id="checklist" className={ui.input} rows={2} value={code} disabled={busy} autoComplete="off" spellCheck={false} onChange={(e) => setCode(e.target.value)} />
      </label>
      {key === null && <p className={ui.error}>{t('data.needKey')}</p>}
      <button type="button" className={ui.primary} disabled={busy || !key || !code.trim()} onClick={() => void run()}>
        {busy ? t('data.progress', { a: progress.done, b: progress.total }) : t('data.checklistRun')}
      </button>
      <div role="status">
        {busy && <p className={ui.muted}>{t('data.keepOpen')}</p>}
        {bad && <p className={ui.error}>{t('data.checklistBad')}</p>}
        {result && <p>{t('data.checklistDone', { a: result.added, s: result.skipped })}{result.seasons > 0 && ` ${t('data.checklistSeasons', { n: result.seasons })}`}</p>}
        {!!result?.failed.length && (
          <p className={ui.error}>
            {t('data.checklistFailed', { n: result.failed.length })}{' '}
            {result.failed.slice(0, 5).map((id) => <Link key={id} to={titlePath(id)} className={styles.failed}>{id}</Link>)}
          </p>
        )}
      </div>
    </>
  )
}

function download(titles: Title[]) {
  const json = JSON.stringify(makeBackup(titles, new Date().toISOString()))
  const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }))
  const a = document.createElement('a')
  a.href = url
  a.download = `watchnest-backup-${today()}.json`
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
