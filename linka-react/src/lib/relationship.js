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

// the statuses that can be shared with a partner (invite someone, they confirm); same list as supabase/relationship.sql
const WITH_PARTNER = new Set(['in_relationship', 'engaged', 'married', 'civil_union', 'domestic_partnership', 'open_relationship', 'complicated']);

/** Can this status be shared with another person? (Single, Divorced and the like cannot.) */
export const canHavePartner = (key) => WITH_PARTNER.has(key);

const LABELS = Object.fromEntries(RELATIONSHIPS.map((r) => [r.key, r.label]));

/** "in_relationship" -> "In a relationship" ('' for nothing, or for a value this version does not know). */
export const relationshipLabel = (key) => LABELS[key] || '';
