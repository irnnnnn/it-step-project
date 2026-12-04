import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { ArrowLeft, ArrowRight, Check, ChevronLeft, CookingPot, List, RotateCcw, Sun, Timer } from 'lucide-react';
import { useSettings } from '@/src/context/SettingsContext';
import { Button } from '@/src/components/ui/button';
import { DialogDescription, DialogTitle } from '@/src/components/ui/dialog';
import { RecipeIngredientList } from '@/src/components/recipes/RecipeIngredientList';
import { useCookingScreenLock } from '@/src/components/recipes/useCookingScreenLock';
import { formatTimer, getTimerRemainingMs, type CookingSession, type StepTimer } from '@/src/lib/cookingSession';
import { formatServings } from '@/src/lib/recipePortions';
import type { DemoRecipe, RecipeStep } from '@/src/types/navigation';

interface CookingModeProps {
  recipe: DemoRecipe;
  presets: Readonly<Record<string, number[]>>;
  session: CookingSession;
  setSession: Dispatch<SetStateAction<CookingSession>>;
  formatInstruction: (step: RecipeStep, servings: number) => string;
  blockedChoice: boolean;
  transient: boolean;
  onSubstitute: (index: number) => void;
  canSubstitute: (index: number) => boolean;
  recorded: boolean;
  onRecord: () => void;
  onBack: () => void;
}

export function CookingMode({ recipe, presets, session, setSession, formatInstruction, recorded, transient, blockedChoice, canSubstitute, onSubstitute, onRecord, onBack }: CookingModeProps) {
  const { language, t } = useSettings();
  const { supported, enabled, status, toggle } = useCookingScreenLock();
  const [ingredientsOpen, setIngredientsOpen] = useState(false);
  const [now, setNow] = useState(Date.now);
  const scroller = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const { index, finished, timers, completed } = session;
  const servings = session.servings ?? recipe.baseServings;
  const totalSteps = recipe.steps.length;
  const step = recipe.steps[index];
  const stepPresets = presets[step.stepNumber];
  const currentTimer = timers[step.stepNumber];
  const showStep = !ingredientsOpen && !finished;
  const anyRunning = Object.values(timers).some((timer) => 'endsAt' in timer && timer.endsAt > now);
  const lastStep = index === totalSteps - 1;

  useEffect(() => {
    if (!anyRunning) return;
    const tick = () => setNow(Date.now());
    const interval = window.setInterval(tick, 200);
    document.addEventListener('visibilitychange', tick);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [anyRunning]);

  useEffect(() => {
    if (scroller.current) scroller.current.scrollTop = 0;
    heading.current?.focus({ preventScroll: true });
  }, [index, ingredientsOpen, finished]);

  function setTimer(timer: StepTimer) {
    setNow(Date.now());
    setSession((previous) => ({ ...previous, timers: { ...previous.timers, [step.stepNumber]: timer } }));
  }

  function goTo(index: number) {
    setIngredientsOpen(false);
    setSession((previous) => ({ ...previous, index, finished: false }));
  }

  function goForward() {
    setSession((previous) => ({
      ...previous,
      completed: previous.completed.includes(step.stepNumber) ? previous.completed : [...previous.completed, step.stepNumber],
      index: lastStep ? index : index + 1,
      finished: lastStep,
    }));
  }

  const otherTimers = recipe.steps.flatMap(({ stepNumber }, position) => {
    if (showStep && position === index) return [];
    const timer = timers[stepNumber];
    if (!timer || !('endsAt' in timer)) return [];
    return [{ position, remaining: getTimerRemainingMs(timer, now) }];
  });

  return (
    <>
      <header className="shrink-0 space-y-3 border-b border-[#E3EAE4] px-4 pb-3 pt-[max(1rem,env(safe-area-inset-top))] dark:border-[#2A372D] sm:px-8 sm:pt-6">
        <div className="pr-14">
          <DialogTitle className="text-xl sm:text-2xl">{recipe.title}</DialogTitle>
          <DialogDescription className="mt-1">{t('Режим готування', 'Cooking mode')} · {formatServings(servings, language)}</DialogDescription>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Button type="button" variant="ghost" size="sm" className="h-11 px-2" onClick={onBack}>
            <ChevronLeft className="size-4" aria-hidden="true" />{t('До рецепта', 'Back to recipe')}
          </Button>
          <Button type="button" variant={ingredientsOpen ? 'secondary' : 'outline'} size="sm" className="h-11 px-3"
            aria-expanded={ingredientsOpen} aria-controls="cooking-ingredients" onClick={() => setIngredientsOpen((value) => !value)}>
            <List className="size-4" aria-hidden="true" />{ingredientsOpen ? t('До кроку', 'Back to step') : t('Інгредієнти', 'Ingredients')}
          </Button>
        </div>
        <div className="flex items-center justify-between gap-2 text-xs font-medium tabular-nums text-[#5C695F] dark:text-[#A9B8AC]">
          <span>{t(`Крок ${index + 1} із ${totalSteps}`, `Step ${index + 1} of ${totalSteps}`)}</span>
          <span>{t(`Виконано ${completed.length} із ${totalSteps}`, `Completed ${completed.length} of ${totalSteps}`)}</span>
        </div>
        <div role="progressbar" aria-label={t('Прогрес готування', 'Cooking progress')}
          aria-valuemin={0} aria-valuemax={totalSteps} aria-valuenow={completed.length}
          className="h-2 overflow-hidden rounded-full bg-[#EDF4EE] dark:bg-[#202A22]">
          <div className="h-full rounded-full bg-[#568362] motion-safe:transition-[width] dark:bg-[#82B38E]"
            style={{ width: `${(completed.length / totalSteps) * 100}%` }} />
        </div>
      </header>

      <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-5 sm:px-8 sm:py-7">
        <section id="cooking-ingredients" hidden={!ingredientsOpen}>
          {ingredientsOpen && <>
            <h2 ref={heading} tabIndex={-1} className="font-serif text-2xl font-semibold outline-none">
              {t('Інгредієнти', 'Ingredients')}
            </h2>
            <RecipeIngredientList ingredients={recipe.ingredients} baseServings={recipe.baseServings} servings={servings} className="mt-4 text-base"
              renderAction={(index) => !recorded && canSubstitute(index) && <Button variant="outline" size="sm" className="mt-2" onClick={() => onSubstitute(index)}>
                {t('Чим замінити?', 'What can I substitute?')}
              </Button>} />
          </>}
        </section>
        {showStep && <article>
          <h2 ref={heading} tabIndex={-1} className="font-serif text-2xl font-semibold leading-snug outline-none sm:text-3xl">
            {step.title ?? t(`Крок ${index + 1}`, `Step ${index + 1}`)}
          </h2>
          <p className="mt-3 whitespace-pre-line text-xl leading-relaxed sm:text-[1.375rem]">{formatInstruction(step, servings)}</p>
          {stepPresets.length > 0 && (
            <CookingTimer key={step.stepNumber} presets={stepPresets} timer={currentTimer} now={now} onChange={setTimer} />
          )}
        </article>}
        {finished && !ingredientsOpen && (
          <div className="py-6 text-center">
            <span className="mx-auto mb-4 flex size-14 items-center justify-center rounded-full bg-[#EDF4EE] text-[#487253] dark:bg-[#202A22] dark:text-[#9AC9A6]">
              <Check className="size-7" aria-hidden="true" />
            </span>
            <h2 ref={heading} tabIndex={-1} className="font-serif text-3xl font-semibold outline-none">{t('Страва готова!', 'Your dish is ready!')}</h2>
            {recorded && <p role="status" className="mt-3 text-sm">{t('Збережено в історії приготувань', 'Saved to cooking history')}</p>}
          </div>
        )}
      </div>

      <footer className="shrink-0 space-y-2.5 border-t border-[#E3EAE4] bg-[#FDFCFA] px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2.5 dark:border-[#2A372D] dark:bg-[#181F1A] sm:px-8 sm:py-4">
        {otherTimers.length > 0 && <div className="flex max-h-16 flex-wrap gap-1.5 overflow-y-auto" aria-label={t('Таймери кроків', 'Step timers')} role="group">
          {otherTimers.map(({ position, remaining }) => (
            <Button key={position} type="button" variant="secondary" size="sm" className="min-h-11 px-2.5 text-xs tabular-nums" onClick={() => goTo(position)}>
              <Timer className="size-4" aria-hidden="true" />
              {t(`Крок ${position + 1}`, `Step ${position + 1}`)} · {remaining ? formatTimer(remaining) : t('Час вийшов', 'Time is up')}
            </Button>
          ))}
        </div>}
        <div className="sr-only" role="status">
          {otherTimers.filter(({ remaining }) => remaining === 0).map(({ position }) =>
            t(`Крок ${position + 1}. Час вийшов.`, `Step ${position + 1}. Time is up.`)).join(' ')}
        </div>
        {supported && <div className="flex flex-wrap items-center gap-x-2">
          <Button type="button" variant={enabled ? 'secondary' : 'ghost'} size="sm" className="h-11 px-2.5" aria-pressed={enabled} onClick={toggle}>
            <Sun className="size-4" aria-hidden="true" />{t('Не вимикати екран', 'Keep screen on')}
          </Button>
          {enabled && <span role="status" className="text-xs text-[#5C695F] dark:text-[#A9B8AC]">
            {status === 'active' ? t('Екран залишиться ввімкненим', 'Screen will stay on')
              : status === 'failed' || status === 'released' ? t('Браузер не утримує екран увімкненим', 'The browser is not keeping the screen on')
                : t('Вмикаємо…', 'Turning on…')}
          </span>}
        </div>}
        {showStep && <nav aria-label={t('Кроки готування', 'Cooking steps')} className="grid grid-cols-2 gap-2">
          <Button type="button" variant="outline" className="h-12 px-2" disabled={index === 0} onClick={() => goTo(index - 1)}>
            <ArrowLeft className="size-4" aria-hidden="true" />{t('Назад', 'Previous')}
          </Button>
          <Button type="button" className="h-12 px-2" onClick={goForward}>
            {lastStep ? t('Завершити', 'Finish') : t('Далі', 'Next')}
            {lastStep ? <Check className="size-4" aria-hidden="true" /> : <ArrowRight className="size-4" aria-hidden="true" />}
          </Button>
        </nav>}
        {transient && <p className="text-xs text-[#8E4234] dark:text-[#F0A698]" role="status">
          {t('Прогрес цього сеансу доступний лише у відкритому вікні.', 'Progress for this session is available while this dialog is open.')}
        </p>}
        {blockedChoice && <p className="text-sm text-[#8E4234] dark:text-[#F0A698]" role="status">
          {t('Збережена заміна конфліктує з поточними обмеженнями. Перегляньте її в інгредієнтах.', 'A saved substitution conflicts with your current restrictions. Review it in the ingredients.')}
        </p>}
        {finished && !ingredientsOpen && <div className="flex flex-wrap gap-2">
          {!recorded && <Button type="button" className="h-12 grow" onClick={onRecord} disabled={blockedChoice}>
            <Check className="size-4" aria-hidden="true" />{t('Позначити приготованим', 'Mark as cooked')}
          </Button>}
          <Button type="button" variant={recorded ? 'default' : 'outline'} className="h-12 grow" onClick={onBack}>
            <CookingPot className="size-4" aria-hidden="true" />{t('Повернутися до рецепта', 'Return to recipe')}
          </Button>
        </div>}
      </footer>
    </>
  );
}

function CookingTimer({ presets, timer, now, onChange }: {
  presets: number[];
  timer?: StepTimer;
  now: number;
  onChange: (timer: StepTimer) => void;
}) {
  const { t } = useSettings();
  const seconds = timer?.seconds ?? presets[0];
  const remaining = timer ? getTimerRemainingMs(timer, now) : seconds * 1000;
  const running = Boolean(timer && 'endsAt' in timer && remaining > 0);
  const ended = remaining === 0;
  const atStart = remaining === seconds * 1000;

  function toggleTimer() {
    const time = Date.now();
    const left = timer ? getTimerRemainingMs(timer, time) : seconds * 1000;
    onChange(running ? { seconds, remainingMs: left } : { seconds, endsAt: time + (left || seconds * 1000) });
  }

  return (
    <section className="mt-5 rounded-2xl border border-[#D2DDD4] bg-[#EDF4EE]/70 p-3.5 dark:border-[#3A4B3E] dark:bg-[#202A22]" aria-label={t('Таймер кроку', 'Step timer')}>
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-sm font-semibold"><Timer className="size-4" aria-hidden="true" />{t('Таймер', 'Timer')}</p>
        <span role="timer" aria-label={t('Залишилося часу', 'Time remaining')} className="text-3xl font-semibold leading-none tabular-nums text-[#487253] dark:text-[#9AC9A6]">
          {formatTimer(remaining)}
        </span>
      </div>
      {ended && <p role="status" className="mt-2 text-sm font-semibold text-[#487253] dark:text-[#9AC9A6]">{t('Час вийшов', 'Time is up')}</p>}
      {presets.length > 1 && <div role="group" aria-label={t('Тривалість таймера', 'Timer duration')} className="mt-3 flex flex-wrap gap-1.5">
        {presets.map((preset) => (
          <Button key={preset} type="button" variant={seconds === preset ? 'secondary' : 'outline'} size="sm" className="min-h-11 px-2.5 tabular-nums"
            aria-pressed={seconds === preset} disabled={running} onClick={() => onChange({ seconds: preset, remainingMs: preset * 1000 })}>
            {formatTimer(preset * 1000)}
          </Button>
        ))}
      </div>}
      <div className="mt-3 flex flex-wrap gap-2">
        <Button type="button" size="sm" className="h-11 flex-1" onClick={toggleTimer}>
          {running ? t('Пауза', 'Pause') : atStart || ended ? t('Запустити', 'Start timer') : t('Продовжити', 'Resume timer')}
        </Button>
        <Button type="button" variant="outline" size="sm" className="h-11" disabled={!running && atStart}
          onClick={() => onChange({ seconds, remainingMs: seconds * 1000 })}>
          <RotateCcw className="size-4" aria-hidden="true" />{t('Скинути', 'Reset timer')}
        </Button>
      </div>
    </section>
  );
}
