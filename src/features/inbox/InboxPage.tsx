import { Empty, Page } from '../../components/Page'
import { useT } from '../../i18n/I18nProvider'

export function InboxPage() {
  const { t } = useT()
  return (
    <Page title={t('inbox.title')} back>
      <Empty title={t('inbox.empty')} text={t('inbox.emptyText')} />
    </Page>
  )
}
