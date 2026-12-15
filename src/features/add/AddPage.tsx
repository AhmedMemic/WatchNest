import { useSearchParams } from 'react-router-dom'
import { Page } from '../../components/Page'
import { useTitles, useTmdbKey } from '../../db/queries'
import { useT } from '../../i18n/I18nProvider'
import ui from '../../components/ui.module.css'
import { PastedList } from './PastedList'
import { PopularGrid } from './PopularGrid'

/** Two fast ways to fill the library: tapping known titles, or pasting a list. */
export function AddPage() {
  const { t } = useT()
  const key = useTmdbKey()
  const titles = useTitles()
  const [params, setParams] = useSearchParams()
  const pasted = params.get('mode') === 'list'
  return (
    <Page title={t('add.title')} back>
      <div className={ui.chips}>
        <button type="button" aria-pressed={!pasted} onClick={() => setParams({}, { replace: true })}>{t('add.popular')}</button>
        <button type="button" aria-pressed={pasted} onClick={() => setParams({ mode: 'list' }, { replace: true })}>{t('add.list')}</button>
      </div>
      {key === null && <p className={ui.error}>{t('data.needKey')}</p>}
      {key && titles && (pasted ? <PastedList apiKey={key} titles={titles} /> : <PopularGrid apiKey={key} titles={titles} />)}
    </Page>
  )
}
