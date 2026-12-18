import { circleAreaPlaceholder, suggestedCircleAreas } from "../shared/circle-area";

export function AreaCityField({
  value,
  onChange,
  required = true,
}: {
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
}) {
  return (
    <div className="stack" data-testid="area-city-field">
      <label className="field">
        <span>Area / City</span>
        <input
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder={circleAreaPlaceholder}
          maxLength={80}
          required={required}
          data-testid="area-city-input"
        />
      </label>
      <p className="small muted">City, county, or metro area this circle covers. Transaction pros stay scoped to this market.</p>
      <div className="chips" data-testid="area-city-suggestions">
        {suggestedCircleAreas.map((area) => (
          <button
            key={area}
            type="button"
            className={value.trim().toLowerCase() === area.toLowerCase() ? "chip on" : "chip"}
            onClick={() => onChange(area)}
          >
            {area}
          </button>
        ))}
      </div>
    </div>
  );
}
