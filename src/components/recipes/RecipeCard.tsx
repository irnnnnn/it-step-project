import type { ReactNode } from 'react';
import { motion, useReducedMotion } from 'motion/react';

interface RecipeCardProps {
  children: ReactNode;
  className: string;
}

export function RecipeCard({ children, className }: RecipeCardProps) {
  const reduceMotion = useReducedMotion();

  return (
    <motion.article
      initial={reduceMotion ? false : { opacity: 0, y: 16 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.15 }}
      whileHover={reduceMotion ? undefined : { y: -4 }}
      transition={{ duration: 0.42, ease: 'easeOut' }}
      className={className}
    >
      {children}
    </motion.article>
  );
}
