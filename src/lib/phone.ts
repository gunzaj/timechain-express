import { readable } from 'svelte/store';

/** True at 640 px wide and below; re-evaluates on resize or rotation. */
export const isPhone = readable(false, (set) => {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
  const mq = window.matchMedia('(max-width: 640px)');
  const update = () => set(mq.matches);
  update();
  if (typeof mq.addEventListener === 'function') {
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }
  // Older Safari
  mq.addListener(update);
  return () => mq.removeListener(update);
});
