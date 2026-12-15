import { useEffect, useRef, useState, type Dispatch, type FormEvent, type SetStateAction } from 'react';
import {
  ArrowLeft, ArrowRight, BellRing, Check, ChevronLeft, CookingPot, Minus, Pause, Play, Plus, RotateCcw, Sun,
  Timer, Volume2, VolumeX, X,
} from 'lucide-react';
import { useSettings } from '@/src/context/SettingsContext';
import { useCart } from '@/src/context/CartContext';
import { HOME_PANTRY_ITEMS } from '@/src/data/planner';
import { Button } from '@/src/components/ui/button';
import { DialogDescription, DialogTitle } from '@/src/components/ui/dialog';
import { AppliedSubstitutionNotes } from '@/src/components/recipes/AppliedSubstitutionNotes';
import { useCookingScreenLock } from '@/src/components/recipes/useCookingScreenLock';
import { useCriticalAction } from '@/src/components/account/criticalMessages';
import {
  MAX_COOKING_TIMERS, MAX_TIMER_LABEL, MAX_TIMER_SECONDS, addTimerTime, dueTimers, formatTimer, getTimerRemainingMs, isTimerRunning,
  newCustomTimerId, pauseTimer, resetTimer, startTimer, type CookingSession, type StepTimer,
} from '@/src/lib/cookingSession';
import { canVibrate, playTimerSound, primeTimerSound, vibrateForTimer } from '@/src/lib/cookingAlerts';
import { MAX_SERVINGS } from '@/src/lib/domainValidation';
import { formatIngredientAmount, formatServings, scaleIngredientAmount } from '@/src/lib/recipePortions';
import type { CookedDish } from '@/src/lib/inventoryTransactions';
import { cn } from '@/src/lib/utils';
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
  onServingsChange: (servings: number) => void;
  recorded: boolean;
  recordedDish?: CookedDish;
  onRecord: () => void;
  onBack: () => void;
}

type View = 'step' | 'ingredients' | 'steps';

/** A timer that ended longer ago than this (closed tab, long sleep) is shown, but no longer rings. */
const LATE_SIGNAL_MS = 90_000;
const pantryNames = new Map(HOME_PANTRY_ITEMS.map(({ id, label }) => [id, label]));
const panelClass = 'rounded-2xl border border-[#D2DDD4] bg-[#EDF4EE]/70 dark:border-[#3A4B3E] dark:bg-[#202A22]';
const mutedText = 'text-[#5C695F] dark:text-[#A9B8AC]';
const accentText = 'text-[#487253] dark:text-[#9AC9A6]';

export function CookingMode({
  recipe, presets, session, setSession, formatInstruction, recorded, recordedDish, transient, blockedChoice, canSubstitute, onSubstitute,
  onServingsChange, onRecord, onBack,
}: CookingModeProps) {
  const { language, t } = useSettings();
  const screen = useCookingScreenLock();
  const [view, setView] = useState<View>('step');
  const [now, setNow] = useState(Date.now);
  const [adding, setAdding] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const signalled = useRef(new Set<string>());
  const { index, finished, timers, completed } = session;
  const prepared = session.prepared ?? [];
  const muted = Boolean(session.muted);
  const servings = session.servings ?? recipe.baseServings;
  const totalSteps = recipe.steps.length;
  const step = recipe.steps[index];
  const stepPresets = presets[step.stepNumber] ?? [];
  const stepTimer = timers[step.stepNumber];
  const showStep = view === 'step' && !finished;
  const lastStep = index === totalSteps - 1;
  const timerEntries = Object.entries(timers);
  const anyRunning = timerEntries.some(([, timer]) => isTimerRunning(timer, now));
  const pendingEnds = timerEntries.flatMap(([, timer]) => 'endsAt' in timer && !timer.alerted ? [timer.endsAt] : []);
  const nextEnd = pendingEnds.length ? Math.min(...pendingEnds) : null;
  const ended = timerEntries.filter(([, timer]) => 'endsAt' in timer && timer.endsAt <= now).map(([id]) => id);

  // Remaining time is always derived from the saved end time; the interval only refreshes the display.
  useEffect(() => {
    if (nextEnd === null && !anyRunning) return;
    const tick = () => setNow(Date.now());
    tick();
    const interval = window.setInterval(tick, 250);
    const timeout = nextEnd === null ? undefined : window.setTimeout(tick, Math.max(0, nextEnd - Date.now()) + 20);
    const events = ['visibilitychange', 'focus', 'pageshow'] as const;
    for (const event of events) window.addEventListener(event, tick);
    document.addEventListener('visibilitychange', tick);
    return () => {
      window.clearInterval(interval);
      window.clearTimeout(timeout);
      for (const event of events) window.removeEventListener(event, tick);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [nextEnd, anyRunning]);

  // Each finished timer signals once: the flag is saved with the progress, so a reload or another tab does not ring again.
  useEffect(() => {
    const due = dueTimers(timers, now).filter((id) => {
      const timer = timers[id] as StepTimer & { endsAt: number };
      return !signalled.current.has(`${id}:${timer.endsAt}`);
    });
    if (!due.length) return;
    const fresh = due.some((id) => now - (timers[id] as { endsAt: number }).endsAt < LATE_SIGNAL_MS);
    for (const id of due) signalled.current.add(`${id}:${(timers[id] as { endsAt: number }).endsAt}`);
    if (fresh) {
      if (!muted) playTimerSound();
      vibrateForTimer();
    }
    setSession((previous) => {
      const next = { ...previous.timers };
      for (const id of due) {
        const timer = next[id];
        if (timer && 'endsAt' in timer && timer.endsAt <= Date.now()) next[id] = { ...timer, alerted: true };
      }
      return { ...previous, timers: next };
    });
  }, [now, timers, muted, setSession]);

  // A hidden tab cannot show the alert, so the tab title carries it until the timer is dismissed.
  const anyEnded = ended.length > 0;
  const endedTitle = t('Час вийшов', 'Time is up');
  useEffect(() => {
    if (!anyEnded) return;
    const original = document.title;
    document.title = `⏰ ${endedTitle} · ${original}`;
    return () => { document.title = original; };
  }, [anyEnded, endedTitle]);

  const { enabled: screenOn, release: releaseScreen } = screen;
  useEffect(() => {
    if (finished && screenOn && !anyRunning) releaseScreen();
  }, [finished, screenOn, anyRunning, releaseScreen]);

  useEffect(() => {
    if (scroller.current) scroller.current.scrollTop = 0;
    heading.current?.focus({ preventScroll: true });
  }, [index, view, finished]);

  function stepPosition(stepNumber: string) {
    return recipe.steps.findIndex((item) => item.stepNumber === stepNumber);
  }

  function timerName(id: string, timer: StepTimer) {
    const position = stepPosition(timer.step ?? id);
    return timer.label ?? recipe.steps[position]?.title ?? t(`Крок ${position + 1}`, `Step ${position + 1}`);
  }

  function updateTimer(id: string, change: (timer: StepTimer | undefined, time: number) => StepTimer | null) {
    const time = Date.now();
    setNow(time);
    setSession((previous) => {
      const next = change(previous.timers[id], time);
      const timers = { ...previous.timers };
      if (next) timers[id] = next;
      else delete timers[id];
      return { ...previous, timers };
    });
  }

  function dismissTimer(id: string) {
    updateTimer(id, (timer) => !timer || id.startsWith('custom-') ? null : resetTimer(timer));
  }

  function toggleTimer(id: string, fallbackSeconds?: number) {
    primeTimerSound();
    updateTimer(id, (timer, time) => {
      const current = timer ?? (fallbackSeconds ? { seconds: fallbackSeconds, remainingMs: fallbackSeconds * 1000 } : undefined);
      if (!current) return null;
      return isTimerRunning(current, time) ? pauseTimer(current, time) : startTimer(current, time);
    });
  }

  function addTime(id: string, seconds: number, fallbackSeconds?: number) {
    updateTimer(id, (timer, time) => {
      const current = timer ?? (fallbackSeconds ? { seconds: fallbackSeconds, remainingMs: fallbackSeconds * 1000 } : undefined);
      return current ? addTimerTime(current, seconds, time) : null;
    });
  }

  function addCustomTimer(label: string, seconds: number) {
    primeTimerSound();
    const time = Date.now();
    setNow(time);
    setAdding(false);
    setSession((previous) => Object.keys(previous.timers).length >= MAX_COOKING_TIMERS ? previous : {
      ...previous,
      timers: { ...previous.timers, [newCustomTimerId()]: { seconds, label, step: step.stepNumber, endsAt: time + seconds * 1000 } },
    });
  }

  function goTo(position: number) {
    setView('step');
    setAdding(false);
    setSession((previous) => ({ ...previous, index: position, finished: false }));
  }

  function goForward() {
    setAdding(false);
    setSession((previous) => ({
      ...previous,
      completed: previous.completed.includes(step.stepNumber) ? previous.completed : [...previous.completed, step.stepNumber],
      index: lastStep ? index : index + 1,
      finished: lastStep,
    }));
  }

  function toggleCompleted(stepNumber: string) {
    setSession((previous) => previous.completed.includes(stepNumber)
      ? { ...previous, finished: false, completed: previous.completed.filter((item) => item !== stepNumber) }
      : { ...previous, completed: [...previous.completed, stepNumber] });
  }

  function togglePrepared(position: number) {
    const id = String(position);
    setSession((previous) => {
      const current = previous.prepared ?? [];
      const next = current.includes(id) ? current.filter((item) => item !== id) : [...current, id];
      const { prepared: _prepared, ...rest } = previous;
      return next.length ? { ...rest, prepared: next } : rest;
    });
  }

  function toggleSound() {
    if (muted) primeTimerSound();
    setSession((previous) => {
      const { muted: wasMuted, ...rest } = previous;
      return wasMuted ? rest : { ...rest, muted: true };
    });
  }

  const trayTimers = timerEntries
    .filter(([id, timer]) => !(showStep && id === step.stepNumber) &&
      ('endsAt' in timer || timer.remainingMs < timer.seconds * 1000))
    .map(([id, timer]) => ({ id, timer, remaining: getTimerRemainingMs(timer, now) }))
    .sort((a, b) => a.remaining - b.remaining);
  const endedNames = ended.map((id) => timerName(id, timers[id]));

  return (
    <>
      <header className="shrink-0 space-y-2.5 border-b border-[#E3EAE4] px-4 pb-3 pt-[max(1rem,env(safe-area-inset-top))] dark:border-[#2A372D] sm:px-8 sm:pt-6">
        <div className="pr-14">
          <DialogTitle className="text-xl sm:text-2xl">{recipe.title}</DialogTitle>
          <DialogDescription className="mt-1">{t('Режим готування', 'Cooking mode')} · {formatServings(servings, language)}</DialogDescription>
        </div>
        <div className="flex items-center gap-1.5">
          <Button type="button" variant="ghost" size="sm" className="h-11 px-2" onClick={onBack}>
            <ChevronLeft className="size-4" aria-hidden="true" />{t('До рецепта', 'Back to recipe')}
          </Button>
          <span className="grow" />
          <Button type="button" variant={muted ? 'ghost' : 'secondary'} size="icon" className="size-11" aria-pressed={!muted}
            aria-label={t('Звук таймерів', 'Timer sound')} title={muted ? t('Звук вимкнено', 'Sound off') : t('Звук увімкнено', 'Sound on')}
            onClick={toggleSound}>
            {muted ? <VolumeX className="size-5" aria-hidden="true" /> : <Volume2 className="size-5" aria-hidden="true" />}
          </Button>
          {screen.supported && <Button type="button" variant={screen.enabled ? 'secondary' : 'ghost'} size="icon" className="size-11"
            aria-pressed={screen.enabled} aria-label={t('Не вимикати екран', 'Keep screen on')} title={t('Не вимикати екран', 'Keep screen on')}
            onClick={screen.toggle}>
            <Sun className="size-5" aria-hidden="true" />
          </Button>}
        </div>
        <div role="group" aria-label={t('Розділи режиму готування', 'Cooking mode sections')} className="grid grid-cols-3 gap-1 rounded-xl bg-[#EDF4EE] p-1 dark:bg-[#202A22]">
          {([
            ['step', t('Крок', 'Step'), null],
            ['ingredients', t('Інгредієнти', 'Ingredients'), `${prepared.length}/${recipe.ingredients.length}`],
            ['steps', t('Усі кроки', 'All steps'), null],
          ] as const).map(([value, label, count]) => (
            <button key={value} type="button" aria-pressed={view === value} onClick={() => { setView(value); setAdding(false); }}
              className={cn('flex min-h-11 items-center justify-center gap-1 rounded-lg px-1 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362]',
                view === value ? 'bg-[#FDFCFA] text-[#222B24] shadow-sm dark:bg-[#181F1A] dark:text-[#F1F5F1]' : mutedText)}>
              {label}
              {count && <span aria-hidden="true" className="text-xs font-medium tabular-nums opacity-75">{count}</span>}
            </button>
          ))}
        </div>
        <div className={cn('flex items-center justify-between gap-2 text-xs font-medium tabular-nums', mutedText)}>
          <span>{t(`Крок ${index + 1} із ${totalSteps}`, `Step ${index + 1} of ${totalSteps}`)}</span>
          <span>{t(`Виконано ${completed.length} із ${totalSteps}`, `Completed ${completed.length} of ${totalSteps}`)}</span>
        </div>
        <div role="progressbar" aria-label={t('Прогрес готування', 'Cooking progress')}
          aria-valuemin={0} aria-valuemax={totalSteps} aria-valuenow={completed.length}
          className="h-2 overflow-hidden rounded-full bg-[#EDF4EE] dark:bg-[#202A22]">
          <div className="h-full rounded-full bg-[#568362] motion-safe:transition-[width] dark:bg-[#82B38E]"
            style={{ width: `${(completed.length / totalSteps) * 100}%` }} />
        </div>
        {screen.enabled && <p role="status" className={cn('text-xs', mutedText)}>
          {screen.status === 'active' ? t('Екран залишиться ввімкненим', 'Screen will stay on')
            : screen.status === 'failed' || screen.status === 'released' ? t('Браузер не утримує екран увімкненим', 'The browser is not keeping the screen on')
              : t('Вмикаємо…', 'Turning on…')}
        </p>}
      </header>

      {anyEnded && <div role="alert" className="mx-4 mt-3 flex shrink-0 items-center gap-3 sm:mx-8 rounded-2xl border border-[#E0B85C] bg-[#FBF1D9] p-3 text-[#5E4512] dark:border-[#8A6D2C] dark:bg-[#3D3321] dark:text-[#F3DC9E]">
        <BellRing className="size-5 shrink-0 motion-safe:animate-pulse" aria-hidden="true" />
        <p className="min-w-0 grow text-sm font-semibold">{t('Час вийшов', 'Time is up')}: {endedNames.join(', ')}</p>
        <Button type="button" size="sm" variant="outline" className="h-10 shrink-0" onClick={() => ended.forEach(dismissTimer)}>
          {t('Зрозуміло', 'Got it')}
        </Button>
      </div>}
      <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-5 sm:px-8 sm:py-7">

        {view === 'ingredients' && <section aria-labelledby="cooking-ingredients-heading">
          <h2 id="cooking-ingredients-heading" ref={heading} tabIndex={-1} className="font-serif text-2xl font-semibold outline-none">
            {t('Інгредієнти', 'Ingredients')}
          </h2>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <p className={cn('text-sm', mutedText)}>{t(`Підготовлено ${prepared.length} із ${recipe.ingredients.length}`, `Prepared ${prepared.length} of ${recipe.ingredients.length}`)}</p>
            <div role="group" aria-label={t('Порції', 'Servings')} className="flex items-center gap-1">
              <Button type="button" variant="outline" size="icon" className="size-11" disabled={recorded || servings <= 1}
                aria-label={t('Менше порцій', 'Fewer servings')} onClick={() => onServingsChange(servings - 1)}>
                <Minus className="size-4" aria-hidden="true" />
              </Button>
              <span className="min-w-24 text-center text-sm font-semibold tabular-nums" aria-live="polite">{formatServings(servings, language)}</span>
              <Button type="button" variant="outline" size="icon" className="size-11" disabled={recorded || servings >= MAX_SERVINGS}
                aria-label={t('Більше порцій', 'More servings')} onClick={() => onServingsChange(servings + 1)}>
                <Plus className="size-4" aria-hidden="true" />
              </Button>
            </div>
          </div>
          <ul className="mt-3 divide-y divide-[#E3EAE4] rounded-2xl bg-[#EDF4EE]/65 px-3 dark:divide-[#2A372D] dark:bg-[#202A22]/85">
            {recipe.ingredients.map((item, position) => {
              const done = prepared.includes(String(position));
              const amount = formatIngredientAmount(scaleIngredientAmount(item.amount, recipe.baseServings, servings), language);
              return (
                <li key={position} className="py-1.5">
                  <label className="flex min-h-12 cursor-pointer items-center gap-3 py-1.5">
                    <input type="checkbox" checked={done} onChange={() => togglePrepared(position)}
                      className="size-6 shrink-0 cursor-pointer accent-[#568362]" />
                    <span className={cn('min-w-0 grow text-base', done && 'text-[#5C695F] line-through decoration-1 dark:text-[#A9B8AC]')}>
                      {item.name}
                      {item.note && <span className={cn('mt-0.5 block text-sm no-underline', mutedText)}>{item.note}</span>}
                    </span>
                    <span className="max-w-[45%] shrink-0 text-right text-base font-semibold tabular-nums text-[#568362] dark:text-[#82B38E]">{amount}</span>
                  </label>
                  {!recorded && canSubstitute(position) && <Button variant="outline" size="sm" className="mb-1.5 ml-9" onClick={() => onSubstitute(position)}>
                    {t('Чим замінити?', 'What can I substitute?')}
                  </Button>}
                </li>
              );
            })}
          </ul>
        </section>}

        {view === 'steps' && <section aria-labelledby="cooking-steps-heading">
          <h2 id="cooking-steps-heading" ref={heading} tabIndex={-1} className="font-serif text-2xl font-semibold outline-none">
            {t('Усі кроки', 'All steps')}
          </h2>
          <AppliedSubstitutionNotes recipe={recipe} className="mt-3" />
          <ol className="mt-3 space-y-2">
            {recipe.steps.map((item, position) => {
              const done = completed.includes(item.stepNumber);
              const timer = Object.entries(timers).find(([id, value]) => (value.step ?? id) === item.stepNumber && 'endsAt' in value);
              return (
                <li key={item.stepNumber} className={cn('flex items-start gap-2 rounded-2xl p-2', position === index && 'bg-[#EDF4EE] dark:bg-[#202A22]')}>
                  <button type="button" aria-pressed={done} onClick={() => toggleCompleted(item.stepNumber)}
                    aria-label={t(`Виконано · Крок ${position + 1}`, `Done · Step ${position + 1}`)}
                    className={cn('flex size-11 shrink-0 items-center justify-center rounded-full border-2 text-sm font-semibold tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362]',
                      done ? 'border-[#568362] bg-[#568362] text-white dark:border-[#82B38E] dark:bg-[#82B38E] dark:text-[#181F1A]' : 'border-[#C2D1C5] dark:border-[#3A4B3E]')}>
                    {done ? <Check className="size-5" aria-hidden="true" /> : position + 1}
                  </button>
                  <button type="button" onClick={() => goTo(position)} aria-current={position === index ? 'step' : undefined}
                    className="min-h-11 min-w-0 grow rounded-lg px-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362]">
                    <span className="block font-semibold">{item.title ?? t(`Крок ${position + 1}`, `Step ${position + 1}`)}</span>
                    <span className={cn('line-clamp-2 text-sm', mutedText)}>{formatInstruction(item, servings)}</span>
                    {timer && <span className={cn('mt-1 inline-flex items-center gap-1 text-xs font-semibold tabular-nums', accentText)}>
                      <Timer className="size-3.5" aria-hidden="true" />{formatTimer(getTimerRemainingMs(timer[1], now)) }
                    </span>}
                  </button>
                </li>
              );
            })}
          </ol>
        </section>}

        {showStep && <article>
          <div className="flex items-start justify-between gap-3">
            <h2 ref={heading} tabIndex={-1} className="font-serif text-2xl font-semibold leading-snug outline-none sm:text-3xl">
              {step.title ?? t(`Крок ${index + 1}`, `Step ${index + 1}`)}
            </h2>
            <Button type="button" variant={completed.includes(step.stepNumber) ? 'secondary' : 'outline'} size="sm" className="h-11 shrink-0 px-2.5"
              aria-pressed={completed.includes(step.stepNumber)} onClick={() => toggleCompleted(step.stepNumber)}>
              <Check className="size-4" aria-hidden="true" />{completed.includes(step.stepNumber) ? t('Виконано', 'Done') : t('Позначити', 'Mark done')}
            </Button>
          </div>
          <p className="mt-3 whitespace-pre-line text-[1.375rem] leading-relaxed sm:text-2xl">{formatInstruction(step, servings)}</p>
          {(stepPresets.length > 0 || stepTimer) && (
            <StepTimerCard key={step.stepNumber} presets={stepPresets} timer={stepTimer} now={now} name={timerName(step.stepNumber, stepTimer ?? { seconds: 0, remainingMs: 0 })}
              onToggle={(seconds) => toggleTimer(step.stepNumber, seconds)}
              onAdd={(seconds, fallback) => addTime(step.stepNumber, seconds, fallback)}
              onSet={(seconds) => updateTimer(step.stepNumber, (timer) => timer ? resetTimer(timer, seconds) : { seconds, remainingMs: seconds * 1000 })}
              onReset={() => dismissTimer(step.stepNumber)} />
          )}
          {adding ? <NewTimerForm defaultLabel={step.title ?? t(`Крок ${index + 1}`, `Step ${index + 1}`)} onCancel={() => setAdding(false)} onStart={addCustomTimer} />
            : <Button type="button" variant="ghost" size="sm" className="mt-3 h-11 px-2" disabled={timerEntries.length >= MAX_COOKING_TIMERS}
              onClick={() => setAdding(true)}>
              <Plus className="size-4" aria-hidden="true" />{stepPresets.length || stepTimer ? t('Ще один таймер', 'Another timer') : t('Додати таймер', 'Add timer')}
            </Button>}
          {timerEntries.length >= MAX_COOKING_TIMERS && <p className={cn('text-xs', mutedText)}>
            {t(`Можна запустити до ${MAX_COOKING_TIMERS} таймерів одночасно.`, `Up to ${MAX_COOKING_TIMERS} timers can run at once.`)}
          </p>}
          {(index > 0 || !lastStep) && <div className="mt-6 grid gap-2 sm:grid-cols-2">
            {index > 0 && <StepPreview label={t('Попередній крок', 'Previous step')} step={recipe.steps[index - 1]} position={index - 1}
              text={formatInstruction(recipe.steps[index - 1], servings)} onOpen={() => goTo(index - 1)} />}
            {!lastStep && <StepPreview label={t('Наступний крок', 'Next step')} step={recipe.steps[index + 1]} position={index + 1}
              text={formatInstruction(recipe.steps[index + 1], servings)} onOpen={() => goTo(index + 1)} className={index === 0 ? 'sm:col-start-2' : undefined} />}
          </div>}
        </article>}

        {finished && view === 'step' && (
          <div className="py-6 text-center">
            <span className="mx-auto mb-4 flex size-14 items-center justify-center rounded-full bg-[#EDF4EE] text-[#487253] dark:bg-[#202A22] dark:text-[#9AC9A6]">
              <Check className="size-7" aria-hidden="true" />
            </span>
            <h2 ref={heading} tabIndex={-1} className="font-serif text-3xl font-semibold outline-none">{t('Страва готова!', 'Your dish is ready!')}</h2>
            {recorded && <p role="status" className="mt-3 text-sm">{t('Збережено в історії приготувань', 'Saved to cooking history')}</p>}
            {!recorded && <p className={cn('mx-auto mt-3 max-w-md text-sm', mutedText)}>
              {t('Позначте страву приготованою: перед збереженням ви побачите, що й скільки буде списано із запасів.',
                'Mark the dish as cooked: before saving you will see what will be deducted from your pantry and how much.')}
            </p>}
            {recordedDish && <DeductionSummary recipe={recipe} dish={recordedDish} />}
          </div>
        )}
      </div>

      <footer className="shrink-0 space-y-2.5 border-t border-[#E3EAE4] bg-[#FDFCFA] px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2.5 dark:border-[#2A372D] dark:bg-[#181F1A] sm:px-8 sm:py-4">
        {trayTimers.length > 0 && <ul aria-label={t('Активні таймери', 'Active timers')} className="max-h-36 space-y-1 overflow-y-auto">
          {trayTimers.map(({ id, timer, remaining }) => {
            const name = timerName(id, timer);
            const position = stepPosition(timer.step ?? id);
            const running = isTimerRunning(timer, now);
            const done = 'endsAt' in timer && remaining === 0;
            return (
              <li key={id} className={cn('flex items-center gap-1 rounded-xl py-0.5 pl-2 pr-0.5',
                done ? 'bg-[#FBF1D9] text-[#5E4512] dark:bg-[#3D3321] dark:text-[#F3DC9E]' : 'bg-[#EDF4EE] dark:bg-[#202A22]')}>
                <button type="button" className="min-h-10 min-w-0 grow text-left" onClick={() => goTo(position)}>
                  <span className="block truncate text-sm font-semibold">{name}</span>
                  <span className={cn('block text-xs', done ? undefined : mutedText)}>{t(`Крок ${position + 1}`, `Step ${position + 1}`)}</span>
                </button>
                <span role="timer" aria-label={t(`Залишилося · ${name}`, `Remaining · ${name}`)} className="shrink-0 px-1 text-base font-semibold tabular-nums">
                  {done ? t('Час вийшов', 'Time is up') : formatTimer(remaining)}
                </span>
                {!done && <Button type="button" variant="ghost" size="icon" className="size-10" onClick={() => toggleTimer(id)}
                  aria-label={running ? t(`Пауза · ${name}`, `Pause · ${name}`) : t(`Продовжити · ${name}`, `Resume · ${name}`)}>
                  {running ? <Pause className="size-4" aria-hidden="true" /> : <Play className="size-4" aria-hidden="true" />}
                </Button>}
                <Button type="button" variant="ghost" size="icon" className="size-10 text-xs font-semibold" onClick={() => addTime(id, 60)}
                  aria-label={t(`Додати 1 хвилину · ${name}`, `Add 1 minute · ${name}`)}>+1</Button>
                <Button type="button" variant="ghost" size="icon" className="size-10" onClick={() => dismissTimer(id)}
                  aria-label={id.startsWith('custom-') ? t(`Видалити таймер · ${name}`, `Remove timer · ${name}`) : t(`Скинути · ${name}`, `Reset · ${name}`)}>
                  <X className="size-4" aria-hidden="true" />
                </Button>
              </li>
            );
          })}
        </ul>}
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
        {finished && view === 'step' && <div className="flex flex-wrap gap-2">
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

function StepPreview({ label, step, position, text, onOpen, className }: {
  label: string; step: RecipeStep; position: number; text: string; onOpen: () => void; className?: string;
}) {
  const { t } = useSettings();
  return (
    <button type="button" onClick={onOpen} className={cn('min-h-11 rounded-2xl border border-[#E3EAE4] p-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362] dark:border-[#2A372D]', className)}>
      <span className={cn('block text-xs font-semibold uppercase tracking-wide', mutedText)}>{label} · {position + 1}</span>
      <span className="mt-0.5 block text-sm font-semibold">{step.title ?? t(`Крок ${position + 1}`, `Step ${position + 1}`)}</span>
      <span className={cn('mt-0.5 line-clamp-2 text-sm', mutedText)}>{text}</span>
    </button>
  );
}

function StepTimerCard({ presets, timer, now, name, onToggle, onAdd, onSet, onReset }: {
  presets: number[];
  timer?: StepTimer;
  now: number;
  name: string;
  onToggle: (fallbackSeconds: number) => void;
  onAdd: (seconds: number, fallbackSeconds: number) => void;
  onSet: (seconds: number) => void;
  onReset: () => void;
}) {
  const { t } = useSettings();
  const [editing, setEditing] = useState(false);
  const seconds = timer?.seconds ?? presets[0];
  const remaining = timer ? getTimerRemainingMs(timer, now) : seconds * 1000;
  const running = Boolean(timer && isTimerRunning(timer, now));
  const ended = Boolean(timer && 'endsAt' in timer && remaining === 0);
  const atStart = !timer || ('remainingMs' in timer && remaining === seconds * 1000);

  return (
    <section className={cn('mt-5 p-3.5', panelClass, ended && 'border-[#E0B85C] bg-[#FBF1D9] dark:border-[#8A6D2C] dark:bg-[#3D3321]')} aria-label={t('Таймер кроку', 'Step timer')}>
      <div className="flex items-center justify-between gap-2">
        <p className="flex min-w-0 items-center gap-1.5 text-sm font-semibold"><Timer className="size-4 shrink-0" aria-hidden="true" /><span className="truncate">{name}</span></p>
        <span role="timer" aria-label={t('Залишилося часу', 'Time remaining')} className={cn('text-4xl font-semibold leading-none tabular-nums', accentText)}>
          {formatTimer(remaining)}
        </span>
      </div>
      {ended && <p className="mt-2 text-sm font-semibold">{t('Час вийшов', 'Time is up')}</p>}
      {presets.length > 1 && !running && <div role="group" aria-label={t('Тривалість таймера', 'Timer duration')} className="mt-3 flex flex-wrap gap-1.5">
        {presets.map((preset) => (
          <Button key={preset} type="button" variant={seconds === preset ? 'secondary' : 'outline'} size="sm" className="min-h-11 px-2.5 tabular-nums"
            aria-pressed={seconds === preset} onClick={() => onSet(preset)}>
            {formatTimer(preset * 1000)}
          </Button>
        ))}
      </div>}
      {editing && !running ? <DurationForm initialSeconds={seconds} submitLabel={t('Встановити', 'Set time')}
        onCancel={() => setEditing(false)} onSubmit={(value) => { onSet(value); setEditing(false); }} /> : <div className="mt-3 flex flex-wrap gap-2">
        <Button type="button" size="sm" className="h-11 min-w-28 flex-1" onClick={() => onToggle(seconds)}>
          {running ? <Pause className="size-4" aria-hidden="true" /> : <Play className="size-4" aria-hidden="true" />}
          {running ? t('Пауза', 'Pause') : atStart || ended ? t('Запустити', 'Start timer') : t('Продовжити', 'Resume timer')}
        </Button>
        <Button type="button" variant="outline" size="sm" className="h-11 px-3" onClick={() => onAdd(60, seconds)}
          aria-label={t('Додати 1 хвилину', 'Add 1 minute')}>+1 {t('хв', 'min')}</Button>
        {!running && <Button type="button" variant="outline" size="sm" className="h-11 px-3" onClick={() => setEditing(true)}>
          {t('Свій час', 'Custom time')}
        </Button>}
        <Button type="button" variant="outline" size="sm" className="h-11 px-3" disabled={atStart} onClick={onReset}>
          <RotateCcw className="size-4" aria-hidden="true" />{t('Скинути', 'Reset timer')}
        </Button>
      </div>}
    </section>
  );
}

function DurationForm({ initialSeconds, submitLabel, onSubmit, onCancel, label }: {
  initialSeconds: number;
  submitLabel: string;
  onSubmit: (seconds: number, label: string) => void;
  onCancel: () => void;
  label?: string;
}) {
  const { t } = useSettings();
  const [name, setName] = useState(label ?? '');
  const [minutes, setMinutes] = useState(String(Math.floor(initialSeconds / 60)));
  const [seconds, setSeconds] = useState(String(initialSeconds % 60));
  const total = Math.round(Number(minutes || 0) * 60 + Number(seconds || 0));
  const valid = Number.isFinite(total) && total >= 1 && total <= MAX_TIMER_SECONDS && Number(minutes || 0) >= 0 && Number(seconds || 0) >= 0;
  const field = 'mt-1 min-h-11 w-full min-w-0 rounded-xl border border-[#D2DDD4] bg-[#FDFCFA] px-3 text-base tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362] dark:border-[#3A4B3E] dark:bg-[#181F1A]';

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (valid) onSubmit(total, name.trim().slice(0, MAX_TIMER_LABEL));
  }

  return (
    <form className="mt-3 space-y-2" onSubmit={submit}>
      {label !== undefined && <label className="block text-sm font-semibold">{t('Назва таймера', 'Timer name')}
        <input className={field} value={name} maxLength={MAX_TIMER_LABEL} onChange={(event) => setName(event.target.value)} />
      </label>}
      <div className="grid grid-cols-2 gap-2">
        <label className="block text-sm font-semibold">{t('Хвилини', 'Minutes')}
          <input className={field} type="number" inputMode="numeric" min="0" max={MAX_TIMER_SECONDS / 60} step="1" value={minutes}
            onChange={(event) => setMinutes(event.target.value)} />
        </label>
        <label className="block text-sm font-semibold">{t('Секунди', 'Seconds')}
          <input className={field} type="number" inputMode="numeric" min="0" max="59" step="1" value={seconds}
            onChange={(event) => setSeconds(event.target.value)} />
        </label>
      </div>
      {!valid && <p role="status" className="text-xs text-[#8E4234] dark:text-[#F0A698]">
        {t('Вкажіть від 1 секунди до 24 годин.', 'Enter between 1 second and 24 hours.')}
      </p>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" className="h-11 flex-1" disabled={!valid}>{submitLabel}</Button>
        <Button type="button" variant="outline" size="sm" className="h-11" onClick={onCancel}>{t('Скасувати', 'Cancel')}</Button>
      </div>
    </form>
  );
}

function NewTimerForm({ defaultLabel, onStart, onCancel }: {
  defaultLabel: string;
  onStart: (label: string, seconds: number) => void;
  onCancel: () => void;
}) {
  const { t } = useSettings();
  return (
    <section className={cn('mt-3 p-3.5', panelClass)} aria-label={t('Новий таймер', 'New timer')}>
      <p className="flex items-center gap-1.5 text-sm font-semibold"><Timer className="size-4" aria-hidden="true" />{t('Новий таймер', 'New timer')}</p>
      <DurationForm initialSeconds={300} label={defaultLabel.slice(0, MAX_TIMER_LABEL)} submitLabel={t('Запустити таймер', 'Start new timer')}
        onCancel={onCancel} onSubmit={(seconds, label) => onStart(label || defaultLabel.slice(0, MAX_TIMER_LABEL), seconds)} />
      <p className={cn('mt-2 text-xs', mutedText)}>
        {canVibrate() ? t('Сигнал: звук, вібрація та сповіщення на екрані.', 'Signal: sound, vibration and an on-screen alert.')
          : t('Сигнал: звук і сповіщення на екрані.', 'Signal: sound and an on-screen alert.')}
        {' '}{t('Якщо браузер повністю закрито, сигнал не пролунає — залишок часу буде видно після повернення.',
          'If the browser is fully closed, no signal can play — the remaining time is shown when you return.')}
      </p>
    </section>
  );
}

function DeductionSummary({ recipe, dish }: { recipe: DemoRecipe; dish: CookedDish }) {
  const { language, t } = useSettings();
  const { undoCookingDeduction, pantryLots } = useCart();
  const critical = useCriticalAction('undo-cook');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<[string, string] | null>(null);
  const totals = new Map<string, { value: number; unit: CookedDish['deductions'][number]['unit'] }>();
  for (const { pantryId, value, unit } of dish.deductions) {
    const current = totals.get(pantryId);
    totals.set(pantryId, { value: (current?.unit === unit ? current.value : 0) + value, unit });
  }
  const names = new Map(recipe.ingredients.flatMap(({ ingredientId, pantryId, name }) => {
    const id = ingredientId ?? pantryId;
    return id ? [[id, name] as const] : [];
  }));
  const legacy = Boolean(pantryLots && dish.deductions.some(({ lotId }) => !lotId));

  async function undo() {
    setPending(true);
    setError(null);
    critical.begin();
    try { setError(await undoCookingDeduction(dish.id) ? null : critical.explain()); }
    finally { setPending(false); }
  }

  return (
    <section aria-label={t('Списання із запасів', 'Pantry deductions')} className={cn('mx-auto mt-5 max-w-md p-4 text-left', panelClass)}>
      {dish.reversed ? <p role="status" className="text-sm">{t('Списання скасовано. Продукти повернуто в запаси.', 'Deduction undone. Ingredients were returned to the pantry.')}</p>
        : !totals.size ? <p className="text-sm">{t('Із запасів нічого не списано.', 'Nothing was deducted from the pantry.')}</p>
          : <>
            <p className="text-sm font-semibold">{t('Списано із запасів', 'Deducted from pantry')}</p>
            <ul className="mt-2 space-y-1 text-sm">
              {[...totals].map(([id, amount]) => (
                <li key={id} className="flex justify-between gap-3">
                  <span className="min-w-0">{names.get(id) ?? pantryNames.get(id) ?? id}</span>
                  <span className="shrink-0 font-semibold tabular-nums">−{formatIngredientAmount(amount, language, 'measured')}</span>
                </li>
              ))}
            </ul>
            {!legacy && <Button type="button" variant="outline" size="sm" className="mt-3 h-11" disabled={pending} onClick={() => { void undo(); }}>
              <RotateCcw className="size-4" aria-hidden="true" />{t('Скасувати списання', 'Undo deduction')}
            </Button>}
          </>}
      {error && !dish.reversed && <p role="alert" className="mt-2 text-sm">{t(...error)}</p>}
    </section>
  );
}
