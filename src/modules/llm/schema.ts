/**
 * Converts a JSON Schema (draft 2020-12) into the OpenAPI-style subset that
 * Gemini accepts for responseSchema, and keeps it small.
 *
 * Gemini compiles the schema into a decoding state machine. Large schemas and
 * many alternative branches exceed its limit (HTTP 400 "too many states"), so
 * the converter does not rewrite conditionals into anyOf branches, and it
 * strips description text by default (the task prompt carries the meaning).
 *
 * Dropped and REPORTED, so the task prompt can state them in words: pattern,
 * format, allOf/if/then/else/not (conditionals), contains, minContains,
 * maxContains, additionalProperties, uniqueItems. The B1 validator remains the
 * authority on every response.
 * Converted silently: $ref (inlined), const (to enum), union types (to anyOf).
 * Removed without a report: $schema, $id, $defs, and descriptions (by default).
 */

type Json = Record<string, unknown>;

/** A constraint the Gemini subset cannot carry. */
export interface DroppedConstraint {
  keyword: string;
  /** The constraint's value, e.g. the regex for `pattern`. */
  value: unknown;
  /** Where it was found, as JSON pointers into the source schema. */
  paths: string[];
}

export interface ConversionReport {
  schema: Json;
  dropped: DroppedConstraint[];
}

const REPORTED = new Set([
  "pattern",
  "format",
  "allOf",
  "if",
  "then",
  "else",
  "not",
  "contains",
  "minContains",
  "maxContains",
  "additionalProperties",
  "uniqueItems",
]);

const SILENT_DROP = new Set(["$schema", "$id", "$defs"]);

export interface ConversionOptions {
  /** Keep description strings. Default false: they double the size and add no constraint. */
  keepDescriptions?: boolean;
}

export function toGeminiSchema(schema: Json, options: ConversionOptions = {}): Json {
  return convertWithReport(schema, options).schema;
}

interface RawDrop {
  keyword: string;
  value: unknown;
  path: string;
}

export function convertWithReport(schema: Json, options: ConversionOptions = {}): ConversionReport {
  const collected: RawDrop[] = [];
  const out = convert(schema, schema, 0, "", collected, options.keepDescriptions ?? false);
  return { schema: out, dropped: groupDropped(collected) };
}

function groupDropped(entries: RawDrop[]): DroppedConstraint[] {
  const groups = new Map<string, DroppedConstraint>();
  for (const entry of entries) {
    const key = `${entry.keyword}\u0000${JSON.stringify(entry.value)}`;
    const group = groups.get(key);
    if (group) {
      if (!group.paths.includes(entry.path)) group.paths.push(entry.path);
    } else {
      groups.set(key, { keyword: entry.keyword, value: entry.value, paths: [entry.path] });
    }
  }
  return [...groups.values()];
}

function resolvePointer(root: Json, ref: string): Json {
  if (!ref.startsWith("#/")) throw new Error(`unsupported $ref: ${ref}`);
  let node: unknown = root;
  for (const part of ref.slice(2).split("/")) {
    if (typeof node !== "object" || node === null) throw new Error(`bad $ref: ${ref}`);
    node = (node as Json)[part];
  }
  if (typeof node !== "object" || node === null) throw new Error(`bad $ref: ${ref}`);
  return node as Json;
}

function convert(node: unknown, root: Json, depth: number, path: string, dropped: RawDrop[], keepDescriptions: boolean): Json {
  if (depth > 40) throw new Error("schema too deep (cyclic $ref?)");
  if (typeof node !== "object" || node === null || Array.isArray(node)) return {};
  let source = node as Json;

  // Follow chains such as personalityType -> freeTag. Bounded, so a cycle fails loudly.
  for (let hops = 0; typeof source.$ref === "string"; hops++) {
    if (hops > 40) throw new Error("schema too deep (cyclic $ref?)");
    const { $ref, ...rest } = source;
    source = { ...resolvePointer(root, $ref as string), ...rest };
  }

  const out: Json = {};
  for (const [key, value] of Object.entries(source)) {
    if (SILENT_DROP.has(key)) continue;
    if (key === "description" && !keepDescriptions) continue;
    if (REPORTED.has(key)) {
      dropped.push({ keyword: key, value, path: path || "/" });
      continue;
    }
    if (key === "const") {
      out.enum = [value];
      continue;
    }
    if (key === "type" && Array.isArray(value)) {
      const types = value.filter((t) => t !== "null");
      if (types.length === 1) out.type = types[0];
      else out.anyOf = types.map((t) => ({ type: t }));
      continue;
    }
    if (key === "properties") {
      const props: Json = {};
      for (const [name, child] of Object.entries(value as Json)) {
        props[name] = convert(child, root, depth + 1, `${path}/properties/${name}`, dropped, keepDescriptions);
      }
      out.properties = props;
      continue;
    }
    if (key === "items") {
      out.items = convert(value, root, depth + 1, `${path}/items`, dropped, keepDescriptions);
      continue;
    }
    if (key === "anyOf") {
      out.anyOf = (value as unknown[]).map((child, i) => convert(child, root, depth + 1, `${path}/anyOf/${i}`, dropped, keepDescriptions));
      continue;
    }
    out[key] = value;
  }

  if (out.properties && Array.isArray(out.required)) {
    const names = new Set(Object.keys(out.properties as Json));
    out.required = (out.required as string[]).filter((name) => names.has(name));
    if ((out.required as string[]).length === 0) delete out.required;
  }

  // Gemini needs an explicit type for enums, and every enum value must match it.
  if (Array.isArray(out.enum) && out.type === undefined && out.anyOf === undefined) {
    const kinds = new Set(out.enum.map((v) => typeof v));
    out.type = kinds.size === 1 && kinds.has("number") ? "number" : kinds.size === 1 && kinds.has("boolean") ? "boolean" : "string";
    if (out.type === "string") out.enum = out.enum.map(String);
  }

  return out;
}
