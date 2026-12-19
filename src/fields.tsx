import type { FieldDef } from "./types";

export function PersonNameFields({
  firstName,
  lastName,
  onFirstName,
  onLastName,
}: {
  firstName: string;
  lastName: string;
  onFirstName: (value: string) => void;
  onLastName: (value: string) => void;
}) {
  return (
    <div className="row">
      <label className="field">
        <span>First name</span>
        <input value={firstName} onChange={(event) => onFirstName(event.target.value)} required autoComplete="given-name" />
      </label>
      <label className="field">
        <span>Last name</span>
        <input value={lastName} onChange={(event) => onLastName(event.target.value)} required autoComplete="family-name" />
      </label>
    </div>
  );
}

export function PhoneField({
  value,
  onChange,
  label = "Phone number",
}: {
  value: string;
  onChange: (value: string) => void;
  label?: string;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      <input type="tel" inputMode="tel" autoComplete="tel" value={value} onChange={(event) => onChange(event.target.value)} required />
    </label>
  );
}

export function FieldInputs({
  fields,
  values,
  onChange,
}: {
  fields: FieldDef[];
  values: Record<string, string | boolean>;
  onChange: (key: string, value: string | boolean) => void;
}) {
  return (
    <>
      {fields.map((field) => {
        if (field.type === "boolean") {
          return (
            <label key={field.key} className="check">
              <input
                type="checkbox"
                checked={values[field.key] === true}
                onChange={(event) => onChange(field.key, event.target.checked)}
              />
              {field.label}
            </label>
          );
        }
        if (field.type === "select") {
          return (
            <label key={field.key} className="field">
              <span>{field.label}</span>
              <select
                value={String(values[field.key] ?? "")}
                required={field.required}
                onChange={(event) => onChange(field.key, event.target.value)}
              >
                <option value="">Choose</option>
                {(field.options ?? []).map((option) => (
                  <option key={option}>{option}</option>
                ))}
              </select>
            </label>
          );
        }
        if (field.type === "textarea") {
          return (
            <label key={field.key} className="field">
              <span>{field.label}</span>
              <textarea
                value={String(values[field.key] ?? "")}
                required={field.required}
                onChange={(event) => onChange(field.key, event.target.value)}
              />
            </label>
          );
        }
        return (
          <label key={field.key} className="field">
            <span>{field.label}</span>
            <input
              type={field.type === "number" ? "number" : "text"}
              value={String(values[field.key] ?? "")}
              required={field.required}
              onChange={(event) => onChange(field.key, event.target.value)}
            />
          </label>
        );
      })}
    </>
  );
}

export function detailPayload(fields: FieldDef[], values: Record<string, string | boolean>) {
  const details: Record<string, string | number | boolean> = {};
  for (const field of fields) {
    const raw = values[field.key];
    if (raw === undefined || raw === "") continue;
    if (field.type === "boolean") details[field.key] = raw === true;
    else if (field.type === "number") details[field.key] = Number(raw);
    else details[field.key] = String(raw);
  }
  return details;
}
