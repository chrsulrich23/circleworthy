import { catalog } from "../shared/catalog.ts";
import { circleGroups } from "../shared/groups.ts";
import { run } from "./db.ts";

/** Keep the database categories in step with shared/catalog.ts. */
export function syncCatalog() {
  for (const item of catalog) {
    run(
      `INSERT INTO service_categories
        (slug, name, active, sort_order, fee_percent, client_noun, provider_noun, rate_label, age_gate, summary, fields_json)
       VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(slug) DO UPDATE SET
         name = excluded.name,
         active = 1,
         sort_order = excluded.sort_order,
         fee_percent = CASE WHEN service_categories.fee_custom = 1 THEN service_categories.fee_percent ELSE excluded.fee_percent END,
         client_noun = excluded.client_noun,
         provider_noun = excluded.provider_noun,
         rate_label = excluded.rate_label,
         age_gate = excluded.age_gate,
         summary = excluded.summary,
         fields_json = excluded.fields_json`,
      [
        item.slug,
        item.name,
        item.sort,
        item.feePercent,
        item.clientNoun,
        item.providerNoun,
        item.rateLabel,
        item.ageGate ? 1 : 0,
        item.summary,
        JSON.stringify(item.fields),
      ],
    );
  }
}

/** Group labels live in service_categories so the clubs.category foreign key still holds. They stay inactive so they never show up as a bookable service. */
export function ensureCircleGroups() {
  circleGroups.forEach((group, index) => {
    run(
      `INSERT INTO service_categories (slug, name, active, sort_order, summary)
       VALUES (?, ?, 0, ?, ?)
       ON CONFLICT(slug) DO UPDATE SET
         name = excluded.name,
         active = 0,
         sort_order = excluded.sort_order,
         summary = excluded.summary`,
      [group.slug, group.name, 80 + index, group.hint],
    );
  });
}
