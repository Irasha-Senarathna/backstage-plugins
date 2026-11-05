import {
  factFieldsOf,
  type FactSchema,
  type FactSchemaField,
} from '../../api/types';

/**
 * A retriever can collect the same facts from several scanners by tagging each
 * fact with `metadata: { scanner, scannerLabel, measure }`. `measure` names the
 * same fact across scanners, so a rule can move to another scanner without
 * relying on the shape of fact names. Nothing here knows any scanner by name.
 */
interface ScannerFact {
  scanner: string;
  label: string;
  measure: string;
}

export interface ScannerOption {
  scanner: string;
  label: string;
}

const isText = (value: unknown): value is string =>
  typeof value === 'string' && value !== '';

function scannerFactOf(field: FactSchemaField): ScannerFact | undefined {
  const { scanner, scannerLabel, measure } = field?.metadata ?? {};
  return isText(scanner) && isText(scannerLabel) && isText(measure)
    ? { scanner, label: scannerLabel, measure }
    : undefined;
}

function scannerFactsOf(
  factIds: string[],
  factSchemas: FactSchema[],
): Map<string, ScannerFact> {
  const facts = new Map<string, ScannerFact>();
  for (const schema of factSchemas) {
    if (factIds.includes(schema.id)) {
      for (const { name, field } of factFieldsOf(schema)) {
        const fact = scannerFactOf(field);
        if (fact) facts.set(name, fact);
      }
    }
  }
  return facts;
}

/** The scanners the selected retrievers offer, sorted by label. */
export function scannerOptions(
  factIds: string[],
  factSchemas: FactSchema[],
): ScannerOption[] {
  const options = new Map<string, ScannerOption>();
  for (const { scanner, label } of scannerFactsOf(
    factIds,
    factSchemas,
  ).values()) {
    if (!options.has(scanner)) options.set(scanner, { scanner, label });
  }
  return [...options.values()].sort((a, b) => a.label.localeCompare(b.label));
}

/**
 * Whether the rule editor should suggest a fact while `scanner` is selected.
 * Facts that belong to no scanner are always suggested.
 */
export function isFactForScanner(
  field: FactSchemaField,
  scanner: string | undefined,
): boolean {
  const fact = scannerFactOf(field);
  return !scanner || !fact || fact.scanner === scanner;
}

function parseRule(ruleJson: string): unknown {
  try {
    return JSON.parse(ruleJson);
  } catch {
    return undefined;
  }
}

/** Every condition with a `fact`, through `all`, `any` and `not`. */
function factConditionsIn(node: unknown): Array<{ fact: string }> {
  if (!node || typeof node !== 'object' || Array.isArray(node)) return [];
  const condition = node as Record<string, unknown>;
  if (Array.isArray(condition.all)) {
    return condition.all.flatMap(factConditionsIn);
  }
  if (Array.isArray(condition.any)) {
    return condition.any.flatMap(factConditionsIn);
  }
  if ('not' in condition) return factConditionsIn(condition.not);
  return typeof condition.fact === 'string'
    ? [condition as { fact: string }]
    : [];
}

const conditionsOf = (rule: unknown) =>
  factConditionsIn((rule as { conditions?: unknown } | null)?.conditions);

/** The scanners a rule reads, or `undefined` while its JSON is invalid. */
export function scannersInRule(
  ruleJson: string,
  factIds: string[],
  factSchemas: FactSchema[],
): string[] | undefined {
  const rule = parseRule(ruleJson);
  if (rule === undefined) return undefined;
  const facts = scannerFactsOf(factIds, factSchemas);
  const scanners = conditionsOf(rule).flatMap(({ fact }) => {
    const scanner = facts.get(fact)?.scanner;
    return scanner ? [scanner] : [];
  });
  return [...new Set(scanners)];
}

export type ScannerSwitch =
  /** The rule's facts now belong to the new scanner. */
  | { status: 'switched'; ruleJson: string; from: string; to: string }
  /** The rule reads no other scanner's facts, so it stays as it is. */
  | { status: 'unchanged' }
  | { status: 'invalid-json' }
  | { status: 'multiple-scanners' }
  /** Facts the new scanner has no equivalent for; the rule stays as it is. */
  | { status: 'no-equivalent'; facts: string[] };

/**
 * Moves a rule to another scanner by replacing each of its scanner's facts with
 * the new scanner's fact of the same `measure`. Only `fact` values change: the
 * operators, values and other retrievers' facts stay, and it's all or nothing.
 */
export function switchRuleScanner(
  ruleJson: string,
  to: string,
  factIds: string[],
  factSchemas: FactSchema[],
): ScannerSwitch {
  const rule = parseRule(ruleJson);
  if (rule === undefined) return { status: 'invalid-json' };

  const facts = scannerFactsOf(factIds, factSchemas);
  const conditions = conditionsOf(rule).filter(({ fact }) => facts.has(fact));
  const scanners = new Set(conditions.map(c => facts.get(c.fact)!.scanner));
  if (scanners.size > 1) return { status: 'multiple-scanners' };
  if (conditions.length === 0 || scanners.has(to)) {
    return { status: 'unchanged' };
  }

  const equivalents = new Map(
    [...facts]
      .filter(([, fact]) => fact.scanner === to)
      .map(([name, fact]) => [fact.measure, name]),
  );
  const missing = conditions
    .map(c => c.fact)
    .filter(name => !equivalents.has(facts.get(name)!.measure));
  if (missing.length > 0) {
    return { status: 'no-equivalent', facts: [...new Set(missing)] };
  }

  const labelOf = (scanner: string) =>
    [...facts.values()].find(fact => fact.scanner === scanner)?.label ??
    scanner;
  const from = facts.get(conditions[0].fact)!.scanner;
  for (const condition of conditions) {
    condition.fact = equivalents.get(facts.get(condition.fact)!.measure)!;
  }
  return {
    status: 'switched',
    ruleJson: JSON.stringify(rule, null, 2),
    from: labelOf(from),
    to: labelOf(to),
  };
}
