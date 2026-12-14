import { useSettings } from '@/src/context/SettingsContext';
import type { PreparedStorage } from '@/src/lib/preparedDishes';

/**
 * General, conservative storage guidance. It is deliberately not a date for this dish and is never saved as one:
 * only the date the user entered is treated as the dish's use-by date.
 */
export function PreparedStorageNote({ storage }: { storage: PreparedStorage }) {
  const { t } = useSettings();
  return <p className="rounded-xl bg-[#EDF4EE]/70 px-3 py-2 text-xs text-[#5C695F] dark:bg-[#202A22] dark:text-[#A9B8AC]">
    <span className="font-semibold">{t('Загальна порада, не дата вашої страви. ', 'General advice, not a date for your dish. ')}</span>
    {storage === 'fridge'
      ? t('Готову їжу зазвичай радять охолодити протягом 2 годин і зʼїсти за 3–4 дні. Якщо сумніваєтеся — не вживайте.',
        'Cooked food is usually advised to be chilled within 2 hours and eaten within 3–4 days. When in doubt, throw it out.')
      : t('У морозильнику їжа довше зберігає безпечність, але з часом втрачає якість. Розморожуйте в холодильнику.',
        'Freezing keeps food safe for longer, but quality drops over time. Thaw it in the fridge.')}
  </p>;
}
