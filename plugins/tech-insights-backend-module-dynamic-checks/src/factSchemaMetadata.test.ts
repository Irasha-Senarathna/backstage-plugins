import express from 'express';
import request from 'supertest';
import {
  mockErrorHandler,
  mockServices,
  TestDatabases,
} from '@backstage/backend-test-utils';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import type { CatalogService } from '@backstage/plugin-catalog-node';
import { initializePersistenceContext } from '@backstage-community/plugin-tech-insights-backend';
import type { DynamicCheckRegistry } from './DynamicCheckRegistry';
import type { CheckEvaluation } from './dryRun';
import { registeredFactStore } from './registeredFactStore';
import { createDynamicChecksRouter } from './router';
import { CheckValidator } from './validation';

const RETRIEVER_ID = 'githubCodeScanningFactRetriever';

const fact = (scanner: string, scannerLabel: string) => ({
  type: 'integer' as const,
  description: `Open ${scannerLabel} alerts`,
  metadata: { scanner, scannerLabel, measure: 'openAlertCount' },
});

const codeql = { codeqlOpenAlertCount: fact('codeql', 'CodeQL') };
const semgrep = { semgrepOpenAlertCount: fact('semgrep', 'Semgrep') };

const databases = TestDatabases.create({ ids: ['SQLITE_3'] });

/** The real store, fact filter, validator and route, as the module wires them. */
async function setup() {
  const knex = await databases.init('SQLITE_3');
  const { techInsightsStore: store } = await initializePersistenceContext(
    mockServices.database.mock({ getClient: async () => knex }),
    { logger: mockServices.logger.mock() },
  );
  const factStore = registeredFactStore(store, {
    getScheduledTasks: async () => [
      {
        id: RETRIEVER_ID,
        pluginId: 'tech-insights',
        scope: 'global',
        settings: { version: 1 },
      },
    ],
  });
  const validator = new CheckValidator(factStore);
  const router = await createDynamicChecksRouter({
    logger: mockServices.logger.mock(),
    registry: {} as DynamicCheckRegistry,
    catalog: {} as CatalogService,
    httpAuth: mockServices.httpAuth(),
    permissions: mockServices.permissions({ result: AuthorizeResult.ALLOW }),
    scheduler: mockServices.scheduler.mock(),
    getEvaluation: () =>
      ({ store: factStore, validator } as unknown as CheckEvaluation),
  });
  const app = express().use(router).use(mockErrorHandler());

  return {
    register: (version: string, schema: object) =>
      store.insertFactSchema({
        id: RETRIEVER_ID,
        version,
        entityFilter: [{ kind: 'component' }],
        schema,
      } as Parameters<typeof store.insertFactSchema>[0]),
    fromRoute: async () => {
      const response = await request(app).get('/dynamic-checks/fact-schemas');
      expect(response.status).toBe(200);
      return response.body as Array<Record<string, any>>;
    },
    problemsWith: (factName: string) =>
      validator.problemsOf({
        type: 'json-rules-engine',
        name: 'check',
        factIds: [RETRIEVER_ID],
        rule: {
          conditions: {
            all: [{ fact: factName, operator: 'lessThan', value: 1 }],
          },
        },
      }),
  };
}

describe('fact schema metadata', () => {
  it('reaches the frontend through the store and the route', async () => {
    const { register, fromRoute } = await setup();
    await register('1.1.0', codeql);

    const [schema] = await fromRoute();

    expect(schema.id).toBe(RETRIEVER_ID);
    expect(schema.version).toBe('1.1.0');
    expect(schema.codeqlOpenAlertCount).toEqual({
      type: 'integer',
      description: 'Open CodeQL alerts',
      metadata: {
        scanner: 'codeql',
        scannerLabel: 'CodeQL',
        measure: 'openAlertCount',
      },
    });
  });

  it('does not get in the way of validating a rule', async () => {
    const { register, problemsWith } = await setup();
    await register('1.1.0', codeql);

    await expect(problemsWith('codeqlOpenAlertCount')).resolves.toEqual([]);
  });
});

describe('fact schema versions', () => {
  it('ignores a changed scanner list when the version stays the same', async () => {
    const { register, fromRoute, problemsWith } = await setup();
    await register('1.1.0', codeql);
    await register('1.1.0', { ...codeql, ...semgrep });

    const [schema] = await fromRoute();

    expect(schema.semgrepOpenAlertCount).toBeUndefined();
    await expect(problemsWith('semgrepOpenAlertCount')).resolves.toEqual([
      expect.objectContaining({
        code: 'unknown-fact',
        fact: 'semgrepOpenAlertCount',
      }),
    ]);
  });

  it('picks up a changed scanner list when the version increases', async () => {
    const { register, fromRoute, problemsWith } = await setup();
    await register('1.1.0', codeql);
    await register('1.2.0', { ...codeql, ...semgrep });

    const [schema] = await fromRoute();

    expect(schema.version).toBe('1.2.0');
    expect(schema.semgrepOpenAlertCount.metadata.scannerLabel).toBe('Semgrep');
    await expect(problemsWith('semgrepOpenAlertCount')).resolves.toEqual([]);
  });

  it('compares versions as numbers, so 10 comes after 9', async () => {
    const { register, fromRoute } = await setup();
    await register('1.9.0', codeql);
    await register('1.10.0', semgrep);

    const [schema] = await fromRoute();

    expect(schema.version).toBe('1.10.0');
  });

  it('keeps the highest version, so lowering it does not roll back', async () => {
    const { register, fromRoute } = await setup();
    await register('1.2.0', { ...codeql, ...semgrep });
    await register('1.1.0', codeql);

    const [schema] = await fromRoute();

    expect(schema.version).toBe('1.2.0');
    expect(schema.semgrepOpenAlertCount).toBeDefined();
  });
});
