import { RETAIL_BRANDS, type RetailBrandId } from '@/src/data/retailBrands';
import { PRICE_REGION, PRICE_REGIONS } from '@/src/data/retailTypes';
import { useSettings } from '@/src/context/SettingsContext';
import { getLocalPriceDate, getRecordedPriceStatus } from '@/src/lib/priceSnapshot';
import type { SupermarketProduct } from '@/src/types/supermarket';

export function ProductPriceSource({ source, brandId, lastPrice, priceUah }: {
  source?: SupermarketProduct['priceSource']; brandId?: RetailBrandId;
  lastPrice?: SupermarketProduct['lastRecordedPrice']; priceUah?: number;
}) {
  const { language, t } = useSettings();
  const formatter = new Intl.DateTimeFormat(language === 'uk' ? 'uk-UA' : 'en-GB', {
    dateStyle: 'short',
    timeZone: 'UTC',
  });
  if (!source) {
    const status = lastPrice && getRecordedPriceStatus(lastPrice, getLocalPriceDate());
    return <span>{t('Довідкова оцінка', 'Reference estimate')}{lastPrice && (
      <> · <a href={lastPrice.source.url} target="_blank" rel="noreferrer" className="underline underline-offset-2">
        {status === 'expired' ? t('Акція завершилася', 'Promotion expired')
          : status === 'conditional' ? t('Акція з умовами', 'Conditional offer') : t('Попередня ціна застаріла', 'Previous price is stale')}
        {' · '}{formatter.format(new Date(lastPrice.asOf))}
      </a>{status === 'conditional' && lastPrice.promotion?.terms && <span> · {lastPrice.promotion.terms}</span>}</>
    )}</span>;
  }
  const verifiedDate = formatter.format(new Date(source.checkedOn));
  const endDate = source.validThrough && formatter.format(new Date(source.validThrough));
  const regular = source.promotion?.regularPriceUah;
  const discount = regular && priceUah !== undefined ? Math.round((1 - priceUah / regular) * 100) : 0;

  return (
    <a
      href={source.url}
      target="_blank"
      rel="noreferrer"
      title={source.offerName}
      className="underline underline-offset-2"
    >
      {brandId && <>{RETAIL_BRANDS[brandId]} · </>}{source.manufacturer && <>{source.manufacturer} · </>}
      {(source.region ? PRICE_REGIONS[source.region] : PRICE_REGION)[language]} {t(`· перевірено ${verifiedDate}`, `· checked ${verifiedDate}`)}
      {endDate && t(` · акція до ${endDate}`, ` · offer through ${endDate}`)}
      {regular !== undefined && <> · {t('Звичайна ціна', 'Regular price')} {regular.toLocaleString(language)} {t('₴', 'UAH')}{discount > 0 && ` (−${discount}%)`}</>}
    </a>
  );
}
