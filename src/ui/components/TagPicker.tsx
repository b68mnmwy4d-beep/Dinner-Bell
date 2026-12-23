export const COMMON_TAGS = ['chicken', 'beef', 'pork', 'vegetarian', 'kid-friendly', 'quick', 'slow cooker', 'grill', 'sheet pan', 'pasta', 'soup', 'freezer-friendly'];

export const splitTags = (s: string) => [...new Set(s.split(',').map((t) => t.trim().toLowerCase()).filter(Boolean))];

/** Comma-separated tags you can type, with chips to tap for the common ones. */
export function TagPicker({ label, value, onChange, placeholder = 'comma separated', tags = COMMON_TAGS }: {
  label: string; value: string; onChange: (v: string) => void; placeholder?: string; tags?: string[];
}) {
  const list = splitTags(value);
  const toggle = (t: string) => onChange((list.includes(t) ? list.filter((x) => x !== t) : [...list, t]).join(', '));
  return (
    <div class="field">
      <span>{label}</span>
      <input value={value} onInput={(e) => onChange((e.target as HTMLInputElement).value)} placeholder={placeholder} aria-label={label} />
      <div class="filters">
        {tags.map((t) => (
          <button type="button" class={`chip ${list.includes(t) ? 'on' : ''}`} aria-pressed={list.includes(t)} onClick={() => toggle(t)}>{t}</button>
        ))}
      </div>
    </div>
  );
}
