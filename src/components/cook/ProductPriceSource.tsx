import { PRICE_REGION } from '@/src/data/retailTypes';
import { useSettings } from '@/src/context/SettingsContext';
import type { SupermarketProduct } from '@/src/types/supermarket';

export function ProductPriceSource({ source }: { source?: SupermarketProduct['priceSource'] }) {
  const { language, t } = useSettings();

  if (!source) {
    return <span>{t('Довідкова оцінка', 'Reference estimate')}</span>;
  }

  const formatter = new Intl.DateTimeFormat(language === 'uk' ? 'uk-UA' : 'en-GB', {
    dateStyle: 'short',
    timeZone: 'UTC',
  });
  const verifiedDate = formatter.format(new Date(source.checkedOn));
  const endDate = source.validThrough && formatter.format(new Date(source.validThrough));

  return (
    <a
      href={source.url}
      target="_blank"
      rel="noreferrer"
      title={source.offerName}
      className="underline underline-offset-2"
    >
      {PRICE_REGION[language]} {t(`· перевірено ${verifiedDate}`, `· checked ${verifiedDate}`)}
      {endDate && t(` · акція до ${endDate}`, ` · offer through ${endDate}`)}
    </a>
  );
}
