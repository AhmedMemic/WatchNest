import { Empty, Page } from '../../components/Page'
import { useT } from '../../i18n/I18nProvider'

export function ForYouPage() {
  const { t } = useT()
  return (
    <Page title={t('nav.forYou')}>
      <Empty title={t('forYou.empty')} text={t('forYou.emptyText')} />
    </Page>
  )
}
