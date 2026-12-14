import { asRecord } from '@/src/lib/localStorage';
import { readGenerated, readReply, type GeneratedRecipe, type Intent, type Reply } from './contract';
import { intents } from './contract';

export type ConversationMessage = { text: string; intent: Intent; reply?: Reply; recipeId?: string; personalized?: boolean };
export type Conversation = { id: string; title: string; messages: ConversationMessage[] };

function restoreConversations(value: Record<string, unknown>) {
  const enabled = value.enabled === true;
  const items: Conversation[] = [];
  if (enabled && Array.isArray(value.items)) for (const row of value.items.slice(0, 15)) {
    const { id, title, messages } = asRecord(row);
    if (typeof id !== 'string' || id.length > 100 || typeof title !== 'string' || !Array.isArray(messages)) continue;
    items.push({ id, title: title.slice(0, 90), messages: messages.slice(-24).flatMap((row): ConversationMessage[] => {
      const { text, intent, reply, recipeId, personalized } = asRecord(row);
      if (typeof text !== 'string' || !intents.includes(intent as Intent)) return [];
      try {
        // Stored drafts remain displayable. Action IDs are resolved against the current app data.
        const stored = reply ? readReply(reply, true) : undefined;
        return [{ text: text.slice(0, 1200), intent: intent as Intent, reply: stored,
          recipeId: typeof recipeId === 'string' && /^[a-z0-9][a-z0-9_-]{0,119}$/.test(recipeId) ? recipeId : undefined,
          personalized: typeof personalized === 'boolean' ? personalized : undefined }];
      } catch { return []; }
    }) });
  }
  return { enabled, items };
}

export const assistantHistorySchema = {
  key: 'assistant-history', version: 1, versions: [1], restore: restoreConversations,
};

export type SavedDraft = { id: string; recipe: GeneratedRecipe };
export function restoreDrafts(value: Record<string, unknown>) {
  const recipes = Array.isArray(value.recipes) ? value.recipes.slice(0, 60).flatMap((item): SavedDraft[] => {
    const { id, recipe } = asRecord(item);
    if (typeof id !== 'string' || id.length > 100) return [];
    try { return [{ id, recipe: readGenerated(recipe, undefined, true) }]; } catch { return []; }
  }) : [];
  return { recipes };
}
export const assistantRecipesSchema = {
  key: 'assistant-recipes', version: 1, versions: [1], restore: restoreDrafts,
};
