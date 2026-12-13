import { useState } from 'react';
import { useCookbook } from '@/src/context/CookbookContext';
import { useSettings } from '@/src/context/SettingsContext';
import { readRecipeProfile, RECIPE_TAG_LENGTH, RECIPE_TAG_LIMIT } from '@/src/lib/personalRecipes';
import { Button } from '@/src/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/src/components/ui/dialog';
import { CookingRating } from './CookingRating';
import { RecipeNoteField } from './RecipeNoteField';

export function CookbookRecipeProfile({ recipeId, title, onClose }: { recipeId: string; title: string; onClose: () => void }) {
  const { t } = useSettings();
  const { personal, updatePersonal } = useCookbook();
  const saved = personal.profiles[recipeId];
  const [tags, setTags] = useState(saved?.tags.join(', ') ?? '');
  const [rating, setRating] = useState(saved?.rating ?? null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  async function save() {
    const profile = readRecipeProfile({ tags: tags.split(',').map((tag) => tag.trim()).filter(Boolean), rating });
    if (!profile) {
      setError(t('До 12 тегів, по 40 символів кожен.', 'Use up to 12 tags of 40 characters each.'));
      return;
    }
    setSaving(true);
    setError('');
    try {
      const result = await updatePersonal((current) => {
        const profiles = { ...current.profiles };
        if (profile.tags.length || profile.rating !== null) profiles[recipeId] = profile;
        else delete profiles[recipeId];
        return { ...current, profiles };
      });
      const persisted = result.profiles[recipeId] ?? { tags: [], rating: null };
      if (JSON.stringify(persisted) === JSON.stringify(profile)) onClose();
      else setError(t('Налаштування не збережено. Повторіть спробу.', 'Could not save recipe preferences. Try again.'));
    } finally { setSaving(false); }
  }

  return <Dialog open onOpenChange={(open) => { if (!open && !saving) onClose(); }}>
    <DialogContent className="max-w-md">
      <form className="space-y-4 overflow-y-auto p-5 sm:p-6" onSubmit={(event) => { event.preventDefault(); void save(); }}>
        <div className="space-y-1 pr-10">
          <DialogTitle>{t('Нотатка до рецепта', 'Recipe note')}</DialogTitle>
          <DialogDescription>{title}</DialogDescription>
        </div>
        <RecipeNoteField recipeId={recipeId} />
        <label className="block text-sm font-semibold">
          {t('Особисті теги через кому', 'Personal tags, separated by commas')}
          <input value={tags} onChange={(event) => setTags(event.target.value)}
            maxLength={RECIPE_TAG_LIMIT * (RECIPE_TAG_LENGTH + 2)}
            className="mt-2 min-h-11 w-full rounded-xl border border-border bg-background px-3 py-2 font-normal" />
        </label>
        <CookingRating rating={rating} onChange={setRating} />
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <div className="flex justify-end"><Button type="submit" disabled={saving}>{t('Готово', 'Done')}</Button></div>
      </form>
    </DialogContent>
  </Dialog>;
}
