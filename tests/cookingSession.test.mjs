import { loadRecipeDetails } from '../src/data/loadRecipeDetails.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import { PLANNER_RECIPES } from '../src/data/plannerRecipes.ts';
import { createCookingSession, formatTimer, getStepTimerPresets, getTimerRemainingMs, restoreCookingSession } from '../src/lib/cookingSession.ts';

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

test('drops invalid saved step IDs and timer durations while keeping valid portions and progress', () => {
  const steps = recipe('ukrainian-borscht').steps;
  const restored = restoreCookingSession({
    servings: 3, index: 500, completed: ['01', '01', 'unknown'], finished: true,
    timers: { '01': { seconds: 4, endsAt: 500 }, '02': { seconds: 5, endsAt: 550 },
      '03': { seconds: 720, remainingMs: 720_001 }, '04': { seconds: 480, remainingMs: 200 },
      'not-a-step': { seconds: 30, endsAt: 800 } },
  }, steps);
  assert.deepEqual(restored, { ...createCookingSession(3), completed: ['01'], timers: { '04': { seconds: 480, remainingMs: 200 } } });
  assert.deepEqual(restoreCookingSession(null, steps), createCookingSession());
});

test('preserves valid progress recorded out of step order', () => {
  const steps = recipe('ukrainian-borscht').steps;
  const saved = { ...createCookingSession(4), completed: ['03', '01', '02'] };
  assert.deepEqual(restoreCookingSession(saved, steps), saved);
});
