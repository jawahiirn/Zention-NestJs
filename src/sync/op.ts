import { isUuid } from "../http/parse.js";
import { isReserved, type Change } from "./merge.js";

/** A change to one row, as a device sends it. */
export interface Op extends Change {
  opId: string;
  collection: string;
}

const COLLECTION = /^[a-z0-9-]+\.[a-z0-9-]+$/;
const FIELD = /^[a-zA-Z][a-zA-Z0-9]*$/;
const STAMP = /^[0-9a-z]{9}-[0-9a-z]{4}-[0-9a-f]{8}$/;

export const isCollection = (name: string) => name.length <= 64 && COLLECTION.test(name);

/** Whether the op names a row that can exist. */
export const namesRow = ({ collection, key }: Op) => isCollection(collection) && isUuid(key);

/** The limits on names from section 4.1 of the contract. Reserved field names are ignored, not refused. */
export const isValid = (op: Op) =>
  namesRow(op) &&
  STAMP.test(op.at) &&
  Object.keys(op.fields).every((name) => isReserved(name) || (name.length <= 64 && FIELD.test(name)));
