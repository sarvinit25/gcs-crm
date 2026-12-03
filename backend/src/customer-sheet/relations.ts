/**
 * How one person is related to another, as the banks list it (a brother, a mother-in-law), never a vague "parent" or "sibling".
 * The screens keep the same list in frontend/src/lib/relations.ts.
 */
export const RELATIONS = [
  "Spouse", "Father", "Mother", "Son", "Daughter", "Brother", "Sister", "Father-in-law", "Mother-in-law", "Brother-in-law", "Sister-in-law",
  "Uncle", "Aunt", "Cousin", "Grandfather", "Grandmother", "Business partner", "Friend", "Neighbour", "Colleague", "Other",
];

/** What a partner, director or other key person is to the firm or company. */
export const PARTY_ROLES = [
  "Proprietor", "Partner", "Designated partner", "Managing partner", "Director", "Managing director", "Whole-time director",
  "Promoter", "Karta (HUF)", "Trustee", "Authorised signatory", "Shareholder (not a director)", "Guarantor", "Other",
];
