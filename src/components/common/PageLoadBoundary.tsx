import { Component, type ReactNode } from 'react';
import { Button } from '@/src/components/ui/button';
import { useSettings } from '@/src/context/SettingsContext';

export function PageLoadFallback() {
  const { t } = useSettings();
  return <p role="status" className="mx-auto max-w-[1200px] px-4 py-10 text-sm text-muted-foreground sm:px-6">
    {t('Завантаження…', 'Loading…')}
  </p>;
}

function PageLoadError() {
  const { t } = useSettings();
  return <div className="mx-auto max-w-[1200px] space-y-3 px-4 py-10 sm:px-6">
    <p role="alert" className="text-sm text-[var(--text-secondary)]">
      {t('Не вдалося відкрити цей розділ. Можна перейти до іншого або оновити сторінку.',
        'This section could not be opened. You can use another section or reload the page.')}
    </p>
    <Button type="button" variant="outline" onClick={() => window.location.reload()}>
      {t('Оновити сторінку', 'Reload page')}
    </Button>
  </div>;
}

export class PageLoadBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }

  render() {
    return this.state.failed ? <PageLoadError /> : this.props.children;
  }
}
