import { loadRecipeDetails } from '../src/data/loadRecipeDetails.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import { PLANNER_RECIPES } from '../src/data/plannerRecipes.ts';
import {
  MAX_COOKING_TIMERS, MAX_TIMER_SECONDS, addTimerTime, createCookingSession, dueTimers, formatTimer, getStepTimerPresets, getTimerRemainingMs,
  isTimerRunning, newCustomTimerId, pauseTimer, resetTimer, restoreCookingSession, startTimer,
} from '../src/lib/cookingSession.ts';

const detailedRecipes = await Promise.all(PLANNER_RECIPES.map(loadRecipeDetails));
const recipe = (id) => detailedRecipes.find((item) => item.id === id);

test('uses timed steps from the catalog without changing the original bilingual instructions', () => {
  for (const { steps, english } of detailedRecipes) {
    assert.ok(steps.length > 0);
    assert.deepEqual(english.steps.map(({ stepNumber }) => stepNumber), steps.map(({ stepNumber }) => stepNumber));
    for (const step of steps.filter(({ minutes }) => minutes > 0)) {
      assert.deepEqual(getStepTimerPresets(step), [step.minutes * 60]);
    }
  }
});

test('extracts distinct durations, ranges and seconds when timing is only in the instructions', () => {
  const steps = recipe('ukrainian-borscht').steps;
  assert.deepEqual(getStepTimerPresets(steps[0]), [3600]);
  assert.deepEqual(getStepTimerPresets(steps[1]), []);
  assert.deepEqual(getStepTimerPresets(steps[2]), [300, 720]);
  assert.deepEqual(getStepTimerPresets(recipe('homemade-plov').steps[1]), [360, 480, 240]);
  assert.deepEqual(getStepTimerPresets(recipe('banana-berry-smoothie').steps[3]), [30, 45]);
  assert.deepEqual(getStepTimerPresets(recipe('tomato-basil-pasta').steps[3]), [60]);
  assert.deepEqual(getStepTimerPresets({ instruction: 'Тушкуйте 1,5 години. Подавайте за 74 °C.' }), [5400]);
});

test('running and paused timers survive a session restore and handle elapsed wall-clock time', () => {
  const steps = recipe('ukrainian-borscht').steps;
  const session = { ...createCookingSession(8), index: 2, completed: ['01', '02'], timers: {
    '01': { seconds: 3600, endsAt: 4_000_000 },
    '03': { seconds: 720, remainingMs: 5_010 },
  } };
  const restored = restoreCookingSession(JSON.parse(JSON.stringify(session)), steps);
  assert.deepEqual(restored, session);
  assert.equal(getTimerRemainingMs(restored.timers['01'], 3_999_100), 900);
  assert.equal(getTimerRemainingMs(restored.timers['01'], 4_200_000), 0);
  assert.equal(getTimerRemainingMs(restored.timers['03'], 4_200_000), 5_010);
  assert.equal(formatTimer(5_010), '00:06');
  assert.equal(formatTimer(90_010_000), '25:00:10');
});

test('drops invalid saved step IDs and timer durations while keeping valid portions, manual times and progress', () => {
  const steps = recipe('ukrainian-borscht').steps;
  const restored = restoreCookingSession({
    servings: 3, index: 500, completed: ['01', '01', 'unknown'], finished: true,
    timers: { '01': { seconds: 4, endsAt: 500 }, '02': { seconds: MAX_TIMER_SECONDS + 1, endsAt: 550 },
      '03': { seconds: 720, remainingMs: 720_001 }, '04': { seconds: 480, remainingMs: 200 },
      'not-a-step': { seconds: 30, endsAt: 800 }, '05': { seconds: 0, remainingMs: 0 } },
  }, steps);
  assert.deepEqual(restored, { ...createCookingSession(3), completed: ['01'], timers: {
    '01': { seconds: 4, endsAt: 500 }, '04': { seconds: 480, remainingMs: 200 },
  } });
  assert.deepEqual(restoreCookingSession(null, steps), createCookingSession());
  assert.deepEqual(restoreCookingSession({ timers: { '01': { seconds: 60, endsAt: 1 } } }, steps).timers, {}, 'timers need a started attempt');
});

test('restores named custom timers, signal flags, prepared ingredients and the sound setting', () => {
  const { steps, ingredients } = recipe('ukrainian-borscht');
  const saved = {
    ...createCookingSession(4), index: 1, completed: ['01'], prepared: ['0', '2'], muted: true,
    timers: {
      '02': { seconds: 600, endsAt: 9_000, alerted: true },
      'custom-abc123': { seconds: 300, label: 'Бульйон', step: '01', remainingMs: 120_000 },
      'custom-def456': { seconds: 90, label: 'Буряк', step: '03', endsAt: 20_000 },
    },
  };
  assert.deepEqual(restoreCookingSession(JSON.parse(JSON.stringify(saved)), steps, 'ukrainian-borscht', ingredients.length), saved);
  const damaged = restoreCookingSession({
    ...saved, muted: 'yes', prepared: ['0', '0', '999', 'x', 3],
    timers: {
      'custom-noStep': { seconds: 60, label: 'x', remainingMs: 1 },
      'custom-badstep': { seconds: 60, step: 'zz', remainingMs: 1 },
      'custom-long': { seconds: 60, step: '01', label: '  ' + 'д'.repeat(80) + '  ', remainingMs: 60_000, alerted: 'yes' },
      'evil-key': { seconds: 60, step: '01', remainingMs: 1 },
    },
  }, steps, 'ukrainian-borscht', ingredients.length);
  assert.deepEqual(damaged.prepared, ['0']);
  assert.equal(damaged.muted, undefined);
  assert.deepEqual(Object.keys(damaged.timers), ['custom-long']);
  assert.equal(damaged.timers['custom-long'].label.length, 40);
  assert.equal(damaged.timers['custom-long'].alerted, undefined);
  const many = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`custom-t${i}`, { seconds: 60, step: '01', remainingMs: 60_000 }]));
  assert.equal(Object.keys(restoreCookingSession({ servings: 2, timers: many }, steps).timers).length, MAX_COOKING_TIMERS);
  assert.match(newCustomTimerId(), /^custom-[a-z0-9]{1,24}$/);
});

test('timer controls use wall-clock end times: start, pause, resume, add time and reset', () => {
  let timer = { seconds: 300, label: 'Соус', step: '01', remainingMs: 300_000 };
  timer = startTimer(timer, 1_000);
  assert.deepEqual(timer, { seconds: 300, label: 'Соус', step: '01', endsAt: 301_000 });
  assert.ok(isTimerRunning(timer, 300_999));
  // A throttled background tab that wakes up late still sees the exact remaining time.
  assert.equal(getTimerRemainingMs(timer, 241_000), 60_000);
  timer = pauseTimer(timer, 241_000);
  assert.deepEqual(timer, { seconds: 300, label: 'Соус', step: '01', remainingMs: 60_000 });
  assert.equal(getTimerRemainingMs(timer, 9_999_999), 60_000, 'paused time does not run');
  timer = addTimerTime(timer, 60, 500_000);
  assert.deepEqual(timer, { seconds: 300, label: 'Соус', step: '01', remainingMs: 120_000 });
  timer = startTimer(timer, 600_000);
  assert.equal(timer.endsAt, 720_000);
  timer = addTimerTime(timer, 60, 700_000);
  assert.deepEqual(timer, { seconds: 360, label: 'Соус', step: '01', endsAt: 780_000 });
  const ended = { ...timer, alerted: true };
  const restarted = addTimerTime(ended, 60, 900_000);
  assert.deepEqual(restarted, { seconds: 360, label: 'Соус', step: '01', endsAt: 960_000 }, 'adding time to a finished timer restarts it');
  assert.deepEqual(resetTimer(ended), { seconds: 360, label: 'Соус', step: '01', remainingMs: 360_000 });
  assert.deepEqual(resetTimer(ended, 45), { seconds: 45, label: 'Соус', step: '01', remainingMs: 45_000 });
  assert.equal(addTimerTime({ seconds: MAX_TIMER_SECONDS, remainingMs: MAX_TIMER_SECONDS * 1000 }, 60, 0).seconds, MAX_TIMER_SECONDS);
});

test('three independent timers finish in order and each one signals only once', () => {
  const timers = {
    '01': { seconds: 60, endsAt: 61_000 },
    'custom-a': { seconds: 120, label: 'Тісто', step: '01', endsAt: 121_000 },
    'custom-b': { seconds: 180, label: 'Соус', step: '02', remainingMs: 100_000 },
  };
  assert.deepEqual(dueTimers(timers, 60_999), []);
  assert.deepEqual(dueTimers(timers, 61_000), ['01']);
  assert.deepEqual(dueTimers(timers, 500_000), ['01', 'custom-a'], 'a paused timer never ends');
  const signalled = { ...timers, '01': { ...timers['01'], alerted: true } };
  assert.deepEqual(dueTimers(signalled, 500_000), ['custom-a']);
  assert.deepEqual(dueTimers(restoreCookingSession({ servings: 2, timers: signalled }, recipe('ukrainian-borscht').steps).timers, 500_000), ['custom-a'],
    'the signal flag survives a reload');
});

test('preserves valid progress recorded out of step order', () => {
  const steps = recipe('ukrainian-borscht').steps;
  const saved = { ...createCookingSession(4), completed: ['03', '01', '02'] };
  assert.deepEqual(restoreCookingSession(saved, steps), saved);
});
