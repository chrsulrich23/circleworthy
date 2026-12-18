import { useState, type FormEvent } from "react";

export function SpecialtyTags({ items, limit = 3 }: { items: string[]; limit?: number }) {
  if (!items.length) return null;
  const shown = items.slice(0, limit);
  const extra = items.length - shown.length;
  return (
    <span className="specialty-row">
      {shown.map((item) => (
        <span key={item} className="pill pill-neutral">{item}</span>
      ))}
      {extra > 0 && <span className="pill pill-neutral">+{extra} more</span>}
    </span>
  );
}

export function SpecialtyPicker({
  presets,
  selected,
  onChange,
  label = "Specialties",
}: {
  presets: string[];
  selected: string[];
  onChange: (next: string[]) => void;
  label?: string;
}) {
  const [custom, setCustom] = useState("");
  const extras = selected.filter((item) => !presets.some((preset) => preset.toLowerCase() === item.toLowerCase()));

  function toggle(name: string) {
    const has = selected.some((item) => item.toLowerCase() === name.toLowerCase());
    onChange(has ? selected.filter((item) => item.toLowerCase() !== name.toLowerCase()) : [...selected, name]);
  }

  function add(event?: FormEvent) {
    event?.preventDefault();
    const text = custom.trim().replace(/\s+/g, " ").slice(0, 48);
    if (!text) return;
    if (!selected.some((item) => item.toLowerCase() === text.toLowerCase())) onChange([...selected, text]);
    setCustom("");
  }

  return (
    <fieldset className="stack specialty-picker" data-testid="specialty-picker">
      <legend>{label}</legend>
      {presets.map((name) => (
        <label key={name} className="check">
          <input
            type="checkbox"
            checked={selected.some((item) => item.toLowerCase() === name.toLowerCase())}
            onChange={() => toggle(name)}
          />
          {name}
        </label>
      ))}
      {extras.map((name) => (
        <label key={name} className="check">
          <input type="checkbox" checked onChange={() => toggle(name)} />
          {name}
        </label>
      ))}
      <div className="row">
        <input
          value={custom}
          placeholder="Add a specialty"
          onChange={(event) => setCustom(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              add();
            }
          }}
        />
        <button className="btn btn-ghost" type="button" onClick={() => add()}>Add</button>
      </div>
    </fieldset>
  );
}
