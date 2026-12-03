import type { ReactNode } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { FavoriteRecipeButton } from '@/src/components/recipes/FavoriteRecipeButton';
import { cn } from '@/src/lib/utils';

interface RecipeCardProps {
  children: ReactNode;
  className: string;
  favorite: { recipeId: string; title: string; inset?: boolean };
}

export function RecipeCard({ children, className, favorite }: RecipeCardProps) {
  const reduceMotion = useReducedMotion();

  return (
    <motion.article
      initial={reduceMotion ? false : { opacity: 0, y: 16 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.15 }}
      whileHover={reduceMotion ? undefined : { y: -4 }}
      transition={{ duration: 0.42, ease: 'easeOut' }}
      className={cn('relative', className)}
    >
      <FavoriteRecipeButton recipeId={favorite.recipeId} title={favorite.title}
        className={cn('absolute z-10', favorite.inset ? 'right-6 top-6' : 'right-3 top-3')} />
      {children}
    </motion.article>
  );
}
