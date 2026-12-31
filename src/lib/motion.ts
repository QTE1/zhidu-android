export const EASE_OUT_TUPLE = [0.2, 0, 0, 1] as const;

export const SPRING_SNAPPY = {
  type: 'spring' as const,
  bounce: 0,
  duration: 0.32,
};

export const SPRING_POPOVER = {
  type: 'spring' as const,
  bounce: 0,
  duration: 0.22,
};

export const SPRING_SHEET = {
  type: 'spring' as const,
  bounce: 0.05,
  duration: 0.3,
};

export const SPRING_ISLAND = {
  type: 'spring' as const,
  bounce: 0,
  duration: 0.25,
};

export const VIEW_TRANSITION = {
  duration: 0.18,
  ease: EASE_OUT_TUPLE,
};
