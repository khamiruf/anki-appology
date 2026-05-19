/**
 * Anki nests decks with "::" — e.g. "Russian Sentences::Part 2::a. Read".
 * Split into a breadcrumb of ancestors plus a leaf for display.
 */
export interface DeckNameParts {
  leaf: string;
  ancestors: string[];
  full: string;
}

export function parseDeckName(name: string): DeckNameParts {
  const segments = name.split('::').map((s) => s.trim()).filter(Boolean);
  if (segments.length === 0) return { leaf: name, ancestors: [], full: name };
  const leaf = segments[segments.length - 1];
  const ancestors = segments.slice(0, -1);
  return { leaf, ancestors, full: name };
}
