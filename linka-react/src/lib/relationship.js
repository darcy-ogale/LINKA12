/**
 * Relationship status, like Facebook's. `key` is what the database stores (profiles.relationship_status, see supabase/schema.sql);
 * no key = nothing is shown on the profile.
 */
export const RELATIONSHIPS = [
  { key: 'single', label: 'Single' },
  { key: 'in_relationship', label: 'In a relationship' },
  { key: 'engaged', label: 'Engaged' },
  { key: 'married', label: 'Married' },
  { key: 'civil_union', label: 'In a civil union' },
  { key: 'domestic_partnership', label: 'In a domestic partnership' },
  { key: 'open_relationship', label: 'In an open relationship' },
  { key: 'complicated', label: "It's complicated" },
  { key: 'separated', label: 'Separated' },
  { key: 'divorced', label: 'Divorced' },
  { key: 'widowed', label: 'Widowed' },
];

const LABELS = Object.fromEntries(RELATIONSHIPS.map((r) => [r.key, r.label]));

/** "in_relationship" -> "In a relationship" ('' for nothing, or for a value this version does not know). */
export const relationshipLabel = (key) => LABELS[key] || '';
