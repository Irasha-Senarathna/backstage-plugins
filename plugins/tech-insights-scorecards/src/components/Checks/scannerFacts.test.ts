import type { FactSchema } from '../../api/types';
import {
  isFactForScanner,
  scannerOptions,
  scannersInRule,
  switchRuleScanner,
} from './scannerFacts';

const fact = (scanner: string, scannerLabel: string, measure: string) => ({
  type: 'integer',
  metadata: { scanner, scannerLabel, measure },
});

const codeScanning: FactSchema = {
  id: 'scanning',
  version: '1.1.0',
  trivyOpenAlertCount: fact('trivy', 'Trivy', 'openAlertCount'),
  trivyOpenCriticalAlertCount: fact('trivy', 'Trivy', 'openCriticalAlertCount'),
  codeqlOpenAlertCount: fact('codeql', 'CodeQL', 'openAlertCount'),
  codeqlOpenCriticalAlertCount: fact(
    'codeql',
    'CodeQL',
    'openCriticalAlertCount',
  ),
  // An id that starts with another scanner's id, as a guard against matching
  // fact names by prefix.
  snykCodeOpenAlertCount: fact('snykCode', 'Snyk Code', 'openAlertCount'),
};
const repository: FactSchema = {
  id: 'repository',
  version: '0.1.0',
  githubIsArchived: { type: 'boolean' },
};
const schemas = [codeScanning, repository];
const factIds = ['scanning', 'repository'];

const rule = (conditions: unknown) => JSON.stringify({ conditions }, null, 2);
const leaf = (name: string, value: unknown = 0) => ({
  fact: name,
  operator: 'equal',
  value,
});

describe('scannerOptions', () => {
  it('lists each scanner once, sorted by label', () => {
    expect(scannerOptions(factIds, schemas)).toEqual([
      { scanner: 'codeql', label: 'CodeQL' },
      { scanner: 'snykCode', label: 'Snyk Code' },
      { scanner: 'trivy', label: 'Trivy' },
    ]);
  });

  it('only reads the selected retrievers', () => {
    expect(scannerOptions(['repository'], schemas)).toEqual([]);
    expect(scannerOptions([], schemas)).toEqual([]);
  });

  it.each([
    ['no metadata', { type: 'integer' }],
    ['no label', { type: 'integer', metadata: { scanner: 'a', measure: 'm' } }],
    [
      'no measure',
      { type: 'integer', metadata: { scanner: 'a', scannerLabel: 'A' } },
    ],
    [
      'an empty scanner',
      {
        type: 'integer',
        metadata: { scanner: '', scannerLabel: 'A', measure: 'm' },
      },
    ],
    [
      'a scanner that is not text',
      {
        type: 'integer',
        metadata: { scanner: 1, scannerLabel: 'A', measure: 'm' },
      },
    ],
  ])('skips a fact with %s', (_name, field) => {
    expect(
      scannerOptions(['other'], [{ id: 'other', version: '1.0.0', field }]),
    ).toEqual([]);
  });
});

describe('isFactForScanner', () => {
  const trivy = fact('trivy', 'Trivy', 'openAlertCount');

  it('keeps the selected scanner’s facts and hides the others', () => {
    expect(isFactForScanner(trivy, 'trivy')).toBe(true);
    expect(isFactForScanner(trivy, 'codeql')).toBe(false);
  });

  it('keeps every fact when no scanner is selected', () => {
    expect(isFactForScanner(trivy, undefined)).toBe(true);
  });

  it('keeps facts that belong to no scanner', () => {
    expect(isFactForScanner({ type: 'boolean' }, 'trivy')).toBe(true);
  });
});

describe('scannersInRule', () => {
  const inRule = (ruleJson: string) =>
    scannersInRule(ruleJson, factIds, schemas);

  it('finds a scanner through nested all, any and not', () => {
    expect(
      inRule(
        rule({
          all: [
            { any: [{ not: leaf('trivyOpenAlertCount') }] },
            leaf('githubIsArchived', false),
          ],
        }),
      ),
    ).toEqual(['trivy']);
  });

  it('lists each scanner of a mixed rule once', () => {
    expect(
      inRule(
        rule({
          all: [
            leaf('trivyOpenAlertCount'),
            leaf('codeqlOpenAlertCount'),
            leaf('trivyOpenCriticalAlertCount'),
          ],
        }),
      ),
    ).toEqual(['trivy', 'codeql']);
  });

  it('is empty when the rule reads no scanner’s facts', () => {
    expect(inRule(rule({ all: [leaf('githubIsArchived')] }))).toEqual([]);
    expect(inRule(rule({ all: [leaf('')] }))).toEqual([]);
    expect(inRule('{}')).toEqual([]);
    expect(inRule('null')).toEqual([]);
  });

  it('is undefined while the JSON is invalid', () => {
    expect(inRule('{ "conditions": ')).toBeUndefined();
  });

  it('ignores facts of a retriever that is not selected', () => {
    expect(
      scannersInRule(
        rule({ all: [leaf('trivyOpenAlertCount')] }),
        ['repository'],
        schemas,
      ),
    ).toEqual([]);
  });
});

describe('switchRuleScanner', () => {
  const change = (ruleJson: string, to: string) =>
    switchRuleScanner(ruleJson, to, factIds, schemas);
  const switched = (ruleJson: string, to: string) => {
    const result = change(ruleJson, to);
    if (result.status !== 'switched') {
      throw new Error(`Expected a switch, got ${result.status}`);
    }
    return { ...result, rule: JSON.parse(result.ruleJson) };
  };

  it('maps each fact to the same measure of the new scanner', () => {
    const result = switched(
      rule({
        all: [leaf('trivyOpenAlertCount'), leaf('trivyOpenCriticalAlertCount')],
      }),
      'codeql',
    );
    expect(result.rule.conditions).toEqual({
      all: [leaf('codeqlOpenAlertCount'), leaf('codeqlOpenCriticalAlertCount')],
    });
    expect(result).toMatchObject({ from: 'Trivy', to: 'CodeQL' });
  });

  it('rewrites through nested all, any and not', () => {
    const { rule: result } = switched(
      rule({
        any: [
          { all: [{ not: leaf('trivyOpenAlertCount') }] },
          { not: { any: [leaf('trivyOpenCriticalAlertCount')] } },
        ],
      }),
      'codeql',
    );
    expect(result.conditions).toEqual({
      any: [
        { all: [{ not: leaf('codeqlOpenAlertCount') }] },
        { not: { any: [leaf('codeqlOpenCriticalAlertCount')] } },
      ],
    });
  });

  it('changes only the fact of a scanner’s conditions', () => {
    const condition = {
      fact: 'trivyOpenAlertCount',
      operator: 'lessThanInclusive',
      value: 3,
      path: '$.count',
      params: { value: 'trivyOpenAlertCount' },
    };
    const { rule: result } = switched(
      JSON.stringify({
        name: 'kept',
        conditions: {
          all: [condition, leaf('githubIsArchived', 'trivyOpenAlertCount')],
        },
      }),
      'codeql',
    );
    expect(result).toEqual({
      name: 'kept',
      conditions: {
        all: [
          { ...condition, fact: 'codeqlOpenAlertCount' },
          leaf('githubIsArchived', 'trivyOpenAlertCount'),
        ],
      },
    });
  });

  it('uses measure, not the shape of fact names', () => {
    const { rule: result } = switched(
      rule({ all: [leaf('snykCodeOpenAlertCount')] }),
      'trivy',
    );
    expect(result.conditions.all[0].fact).toBe('trivyOpenAlertCount');
  });

  it('blocks a switch while the JSON is invalid', () => {
    expect(change('{ "conditions": ', 'codeql')).toEqual({
      status: 'invalid-json',
    });
  });

  it('leaves a rule that reads no scanner’s facts alone', () => {
    expect(change(rule({ all: [leaf('githubIsArchived')] }), 'codeql')).toEqual(
      { status: 'unchanged' },
    );
    expect(change(rule({ all: [leaf('')] }), 'codeql')).toEqual({
      status: 'unchanged',
    });
  });

  it('leaves a rule already on the scanner alone', () => {
    expect(
      change(rule({ all: [leaf('trivyOpenAlertCount')] }), 'trivy'),
    ).toEqual({ status: 'unchanged' });
  });

  it('does not rewrite a rule that reads several scanners', () => {
    expect(
      change(
        rule({
          all: [leaf('trivyOpenAlertCount'), leaf('codeqlOpenAlertCount')],
        }),
        'snykCode',
      ),
    ).toEqual({ status: 'multiple-scanners' });
  });

  it('changes nothing and names the facts with no equivalent', () => {
    expect(
      change(
        rule({
          all: [
            leaf('trivyOpenAlertCount'),
            leaf('trivyOpenCriticalAlertCount'),
          ],
        }),
        'snykCode',
      ),
    ).toEqual({
      status: 'no-equivalent',
      facts: ['trivyOpenCriticalAlertCount'],
    });
  });
});
