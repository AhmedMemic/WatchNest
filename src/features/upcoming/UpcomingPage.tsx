import { Empty, Page } from '../../components/Page'
import { useT } from '../../i18n/I18nProvider'

export function UpcomingPage() {
  const { t } = useT()
  return (
    <Page title={t('nav.upcoming')}>
      <Empty title={t('upcoming.empty')} text={t('upcoming.emptyText')} />
    </Page>
  )
}
