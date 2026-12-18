import { CIRCLE_COLOR_KEYS, CIRCLE_COLORS, type CircleColorKey } from "../shared/circle-color";

export function ColorSwatches({ value, onChange }: { value: string; onChange: (key: CircleColorKey) => void }) {
  return (
    <div className="swatches" role="radiogroup" aria-label="Circle color">
      {CIRCLE_COLOR_KEYS.map((key) => {
        const tone = CIRCLE_COLORS[key];
        const on = value === key;
        return (
          <button
            key={key}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={tone.label}
            data-testid={`color-${key}`}
            className={on ? "swatch on" : "swatch"}
            style={{ background: tone.stroke, boxShadow: on ? `0 0 0 3px #fff, 0 0 0 5px ${tone.stroke}` : undefined }}
            onClick={() => onChange(key)}
          />
        );
      })}
    </div>
  );
}
