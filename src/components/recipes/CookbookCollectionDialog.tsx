import { useState, type FormEvent } from 'react';
import { useCookbook } from '@/src/context/CookbookContext';
import { useSettings } from '@/src/context/SettingsContext';
import { hasCollectionName } from '@/src/lib/cookbook';
import { Button } from '@/src/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/src/components/ui/dialog';

export type CollectionDialogTarget =
  | { kind: 'new' }
  | { kind: 'edit'; collectionId: string }
  | { kind: 'assign'; recipeId: string; title: string };

export function CookbookCollectionDialog({ target, onClose, onCreate, onDelete }: {
  target: CollectionDialogTarget;
  onClose: () => void;
  onCreate: (id: string) => void;
  onDelete: (id: string) => void;
}) {
  const { cookbook, editCookbook } = useCookbook();
  const { t } = useSettings();
  const existing = target.kind === 'edit' ? cookbook.collections.find(({ id }) => id === target.collectionId) : undefined;
  const [name, setName] = useState(existing?.name ?? '');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);
  const duplicate = name.trim() !== '' && hasCollectionName(cookbook.collections, name, existing?.id);
  const assigning = target.kind === 'assign';
  const deleted = target.kind === 'edit' && !existing;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!name.trim() || duplicate || deleted || saving) return;
    const id = existing?.id ?? (globalThis.crypto?.randomUUID?.() ?? `collection-${Date.now()}-${Math.random().toString(36).slice(2)}`);
    setSaving(true);
    setError(false);
    const result = await editCookbook({ type: 'collection', id, name, recipeId: assigning ? target.recipeId : undefined });
    setSaving(false);
    if (!result.collections.some((item) => item.id === id && item.name === name.trim())) { setError(true); return; }
    if (target.kind === 'new') onCreate(id);
    onClose();
  }

  async function remove(id: string) {
    if (!confirmDelete) { setConfirmDelete(true); return; }
    setSaving(true);
    setError(false);
    const result = await editCookbook({ type: 'deleteCollection', id });
    setSaving(false);
    if (result.collections.some((item) => item.id === id)) { setError(true); return; }
    onDelete(id);
    onClose();
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !saving) onClose(); }}>
      <DialogContent className="max-w-md">
        <div className="space-y-4 overflow-y-auto p-5 sm:p-6">
          <div className="space-y-1.5 pr-10">
            <DialogTitle>{assigning ? t('Добірки рецепта', 'Recipe collections')
              : target.kind === 'edit' ? t('Редагувати добірку', 'Edit collection') : t('Нова добірка', 'New collection')}</DialogTitle>
            <DialogDescription>
              {assigning ? target.title : t('Добірка об’єднує рецепти за обраною темою.', 'Use a collection to group recipes around a theme.')}
            </DialogDescription>
          </div>
          {assigning && cookbook.collections.length > 0 && (
            <fieldset className="max-h-52 space-y-1.5 overflow-y-auto rounded-xl border border-[#E3EAE4] p-3 dark:border-[#2A372D]">
              <legend className="px-1 text-sm font-semibold">{t('Додати до добірок', 'Add to collections')}</legend>
              {cookbook.collections.map((collection) => (
                <label key={collection.id} className="flex cursor-pointer items-center gap-2 rounded-lg px-1.5 py-1 text-sm">
                  <input type="checkbox" className="size-4 shrink-0 accent-[#568362]" checked={collection.recipeIds.includes(target.recipeId)}
                    onChange={async (event) => {
                      const expected = event.target.checked;
                      const result = await editCookbook({ type: 'membership', id: collection.id, recipeId: target.recipeId });
                      const actual = result.collections.find(({ id }) => id === collection.id)?.recipeIds.includes(target.recipeId);
                      setError(actual !== expected);
                    }} />
                  <span className="min-w-0 break-words">{collection.name}</span>
                </label>
              ))}
            </fieldset>
          )}
          {deleted ? (
            <p role="status" className="text-sm">{t('Цю добірку видалено.', 'This collection was deleted.')}</p>
          ) : (
            <form onSubmit={(event) => { void submit(event); }} className="space-y-3">
              <label className="block text-sm font-semibold">
                {assigning ? t('Назва нової добірки', 'Name of new collection') : t('Назва добірки', 'Collection name')}
                <input type="text" maxLength={160} value={name} onChange={(event) => setName(event.target.value)}
                  className="mt-1.5 h-11 w-full rounded-xl border border-[#D2DDD4] bg-[#FDFCFA] px-3 font-normal focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362] dark:border-[#3A4B3E] dark:bg-[#202A22]" />
              </label>
              {duplicate && <p role="status" className="text-sm text-[#8E4234] dark:text-[#F0A698]">{t('Добірка з такою назвою вже є.', 'A collection with this name already exists.')}</p>}
              <div className="flex flex-wrap justify-end gap-2">
                {assigning && <Button type="button" variant="secondary" size="sm" onClick={onClose}>{t('Готово', 'Done')}</Button>}
                <Button type="submit" size="sm" disabled={saving || !name.trim() || duplicate}>
                  {existing ? t('Зберегти назву', 'Save name') : assigning ? t('Створити й додати рецепт', 'Create and add recipe') : t('Створити добірку', 'Create collection')}
                </Button>
              </div>
            </form>
          )}
          {error && <p role="alert" className="text-sm text-destructive">{t('Зміни добірки не збережено. Повторіть спробу.', 'Collection changes could not be saved. Try again.')}</p>}
          {existing && (
            <div className="space-y-2 border-t border-[#E3EAE4] pt-3 dark:border-[#2A372D]">
              {confirmDelete && <p className="text-sm">{t(
                'Видалити цю добірку? Рецепти та нотатки залишаться в кулінарній книзі.',
                'Delete this collection? Recipes and notes will stay in your cookbook.',
              )}</p>}
              <div className="flex flex-wrap justify-end gap-2">
                {confirmDelete && <Button type="button" variant="secondary" size="sm" onClick={() => setConfirmDelete(false)}>
                  {t('Скасувати', 'Cancel')}
                </Button>}
                <Button type="button" variant="outline" size="sm" className="text-[#8E4234] dark:text-[#F0A698]"
                  disabled={saving} onClick={() => { void remove(existing.id); }}>
                  {confirmDelete ? t('Підтвердити видалення', 'Confirm deletion') : t('Видалити добірку', 'Delete collection')}
                </Button>
              </div>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
