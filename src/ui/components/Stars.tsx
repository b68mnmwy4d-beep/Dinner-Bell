import { Icon } from './Icon';

export function Stars({ value, onChange }: { value?: number; onChange?: (v: 1 | 2 | 3 | 4 | 5 | undefined) => void }) {
  return (
    <div class="stars" role={onChange ? 'radiogroup' : undefined} aria-label="Rating">
      {[1, 2, 3, 4, 5].map((n) =>
        onChange ? (
          <button
            class={`star ${value && n <= value ? 'on' : ''}`}
            role="radio"
            aria-checked={value === n}
            aria-label={`${n} star${n > 1 ? 's' : ''}`}
            onClick={() => onChange(value === n ? undefined : (n as 1 | 2 | 3 | 4 | 5))}
          >
            <Icon name="star" filled={!!value && n <= value} />
          </button>
        ) : (
          <span class={`star small ${value && n <= value ? 'on' : ''}`}>
            <Icon name="star" size={14} filled={!!value && n <= value} />
          </span>
        ),
      )}
    </div>
  );
}
