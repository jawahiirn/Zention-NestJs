/** A row as it is sent and stored: its fields, and in `_at` the stamp of each field's last edit. */
export interface Row {
  id: string;
  _at: Record<string, string>;
  [field: string]: unknown;
}

/** All that is left of a permanently deleted row: its id, so an old device cannot bring it back. */
export const gone = (id: string) => ({ id, _gone: true }) as unknown as Row;
export const isGone = (row: Row | null) => row?._gone === true;

/** One edit of one row. All its fields were changed at the same moment, `at`. */
export interface Change {
  key: string;
  at: string;
  fields: Record<string, unknown>;
}

/** Names with a meaning of their own. They are ignored, and the other fields still count. */
export const isReserved = (name: string) => name.startsWith("_") || ["id", "constructor", "prototype"].includes(name);

/**
 * The one conflict rule (section 4.3 of the contract): for each field the higher stamp wins, and
 * an equal stamp changes nothing. So changes may arrive in any order, and more than once.
 *
 * Never alters `row`. Gives the same object back when nothing changed, so the caller can tell.
 */
export function merge(row: Row | null, { key, at, fields }: Change): Row {
  const winners = Object.entries(fields).filter(([name]) => !isReserved(name) && at > stampOf(row, name));
  if (row && winners.length === 0) return row;
  return {
    ...(row ?? { id: key }),
    ...Object.fromEntries(winners),
    _at: { ...row?._at, ...Object.fromEntries(winners.map(([name]) => [name, at])) },
  };
}

/** Looks only at the row's own stamps: a field may be called `toString`, which every object has. */
const stampOf = (row: Row | null, name: string) => (row && Object.hasOwn(row._at, name) ? row._at[name]! : "");
