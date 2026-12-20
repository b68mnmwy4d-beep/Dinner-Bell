import type { Settings } from '../types';

export function defaultSettings(): Settings {
  return {
    weekStartsOn: 0,
    defaultTimes: { 0: 60, 1: 30, 2: 30, 3: 45, 4: 30, 5: 'leftovers', 6: 60 },
    avoidRepeatWeeks: 3,
    householdSize: 4,
    updatedAt: new Date(0).toISOString(),
  };
}
