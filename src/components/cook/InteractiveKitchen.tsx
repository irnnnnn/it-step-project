import { useState } from 'react';
import { KITCHEN_APPLIANCES } from '@/src/data/planner';
import { localizeAppliance } from '@/src/data/translations';
import { useSettings } from '@/src/context/SettingsContext';
import type { KitchenApplianceId } from '@/src/types/supermarket';
import { KitchenIllustration, KITCHEN_POSITIONS, KITCHEN_VIEW } from './KitchenIllustration';
import './interactiveKitchen.css';

interface InteractiveKitchenProps {
  selected: readonly KitchenApplianceId[];
  onToggle: (id: KitchenApplianceId) => void;
}

export function InteractiveKitchen({ selected, onToggle }: InteractiveKitchenProps) {
  const { language, t } = useSettings();
  const [touchLabel, setTouchLabel] = useState<KitchenApplianceId | null>(null);
  const names = new Map(KITCHEN_APPLIANCES.map((appliance) => [
    appliance.id, localizeAppliance(appliance, language).name,
  ]));
  const selection = [...names].filter(([id]) => selected.includes(id)).map(([, name]) => name);

  return (
    <div className="space-y-3">
      <div className="kitchen-scene" role="group" aria-label={t('Кухонна техніка', 'Kitchen appliances')}>
        <KitchenIllustration selected={selected} />
        {KITCHEN_POSITIONS.map(({ id, area: [x, y, width, height] }) => (
          <button
            key={id}
            type="button"
            className="kitchen-hit"
            aria-label={names.get(id)}
            aria-pressed={selected.includes(id)}
            data-touch-label={touchLabel === id}
            style={{
              left: `${100 * x / KITCHEN_VIEW.width}%`,
              top: `${100 * y / KITCHEN_VIEW.height}%`,
              width: `${100 * width / KITCHEN_VIEW.width}%`,
              height: `${100 * height / KITCHEN_VIEW.height}%`,
            }}
            onClick={() => {
              setTouchLabel(id);
              onToggle(id);
            }}
            onBlur={() => setTouchLabel((active) => active === id ? null : active)}
          >
            <span className="kitchen-label" aria-hidden="true">{names.get(id)}</span>
          </button>
        ))}
      </div>

      <div role="status" aria-atomic="true" className="flex min-w-0 flex-col gap-1 text-sm sm:flex-row sm:gap-x-4 sm:gap-y-0">
        <p className="shrink-0 font-semibold tabular-nums">
          {t('Обрано техніки:', 'Selected appliances:')}{' '}
          {selection.length} {t('із', 'of')} {names.size}
        </p>
        <div className="grid min-w-0 text-[var(--text-secondary)]">
          {/* Reserve the longest list's height so a tap never moves the navigation. */}
          <p aria-hidden="true" className="invisible col-start-1 row-start-1">{[...names.values()].join(' · ')}</p>
          <p className="col-start-1 row-start-1">{selection.join(' · ') || t('Ще нічого не вибрано', 'No appliances selected')}</p>
        </div>
      </div>
    </div>
  );
}
