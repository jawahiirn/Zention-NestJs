import { isUuid } from "../http/parse.js";
import { isCollection } from "../sync/op.js";

/** `{workspace}/{collection}/{key}`: which row the text belongs to (section 5 of the contract). */
export function docName(name: string) {
  const [workspaceId = "", collection = "", key = "", ...more] = name.split("/");
  return !more.length && isUuid(workspaceId) && isCollection(collection) && isUuid(key)
    ? { workspaceId, collection, key }
    : null;
}

/** `{workspace}/_changes`: a document with no content, where devices hear that rows changed. */
export function changesOf(name: string) {
  const [workspaceId = "", last, ...more] = name.split("/");
  return !more.length && last === "_changes" && isUuid(workspaceId) ? workspaceId : null;
}
