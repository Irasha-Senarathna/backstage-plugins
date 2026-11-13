import { ConfigReader } from '@backstage/config';
import type { Entity } from '@backstage/catalog-model';
import { mockServices } from '@backstage/backend-test-utils';
import type {
  FactRetrieverContext,
  TechInsightFact,
} from '@backstage-community/plugin-tech-insights-node';
import { GithubRateLimitError } from './githubApi';
import { createGithubCodeScanningFactRetriever } from './githubCodeScanningFactRetriever';
import { codeScanningFacts } from './codeScanningFacts';
import { DEFAULT_CODE_SCANNING_TOOLS } from './options';

const mockGetEntities = jest.fn();
jest.mock('@backstage/catalog-client', () => ({
  CatalogClient: jest.fn().mockImplementation(() => ({
    getEntities: mockGetEntities,
  })),
}));

const mockGetRepo = jest.fn();
jest.mock('./githubApi', () => ({
  ...jest.requireActual('./githubApi'),
  createGithubApi: () => ({ getRepo: mockGetRepo }),
}));

function component(name: string, slug?: string): Entity {
  return {
    apiVersion: 'backstage.io/v1alpha1',
    kind: 'Component',
    metadata: {
      name,
      namespace: 'default',
      annotations: slug ? { 'github.com/project-slug': slug } : {},
    },
  };
}

const context = () =>
  ({
    config: new ConfigReader({}),
    discovery: mockServices.discovery(),
    auth: mockServices.auth(),
    logger: mockServices.logger.mock(),
    entityFilter: [{ kind: 'component' }],
  } as unknown as FactRetrieverContext);

const alerts = (severity: string | null, count: number) =>
  Array.from({ length: count }, () => ({
    rule: { security_severity_level: severity },
  }));

/**
 * Answers like GitHub did when probed live: the alerts listing gives 200 with
 * an empty list for a tool with no uploads unless the repository has no uploads
 * at all, while the analyses endpoint gives a 404.
 */
function githubWithUploads(
  uploads: Record<string, ReturnType<typeof alerts>>,
  analysesOfUnusedTool: { status: number; body?: unknown } = { status: 404 },
) {
  mockGetRepo.mockImplementation(async (_repository, path = '') => {
    if (path === '') {
      return { status: 200, body: { default_branch: 'main' } };
    }
    const query = new URLSearchParams(path.split('?')[1]);
    const toolName = query.get('tool_name')!;
    if (path.startsWith('/code-scanning/analyses')) {
      return toolName in uploads
        ? { status: 200, body: [{ tool: { name: toolName } }] }
        : analysesOfUnusedTool;
    }
    if (Object.keys(uploads).length === 0) {
      return { status: 404 };
    }
    const page = Number(query.get('page'));
    const perPage = Number(query.get('per_page'));
    return {
      status: 200,
      body: (uploads[toolName] ?? []).slice(
        (page - 1) * perPage,
        page * perPage,
      ),
    };
  });
}

const alertRequests = () =>
  mockGetRepo.mock.calls
    .map(([, path]) => String(path))
    .filter(path => path.startsWith('/code-scanning/alerts'));

describe('createGithubCodeScanningFactRetriever', () => {
  const retriever = (options = {}) =>
    createGithubCodeScanningFactRetriever({
      cache: mockServices.cache.mock(),
      options: {
        schemaVersion: 1,
        tools: DEFAULT_CODE_SCANNING_TOOLS,
        ...options,
      },
    });
  const run = async (options = {}, ctx = context()) => {
    const results = await retriever(options).handler(ctx);
    return results as TechInsightFact[];
  };

  beforeEach(() => {
    mockGetRepo.mockReset();
    mockGetEntities.mockReset();
    mockGetEntities.mockResolvedValue({
      items: [component('a', 'org/a')],
    });
  });

  describe('a scanner that never ran and one that found nothing', () => {
    it('reports real zeros for a scanner that ran and found nothing', async () => {
      githubWithUploads({ CodeQL: [], Trivy: [] });
      const [{ facts }] = await run();
      expect(facts).toEqual({
        scanner: ['codeql', 'trivy'],
        ...codeScanningFacts('codeql', []),
        ...codeScanningFacts('trivy', []),
      });
      expect(facts.trivyScanEnabled).toBe(true);
      expect(facts.trivyOpenCriticalAlertCount).toBe(0);
      expect(facts.trivyHasOpenCriticalAlerts).toBe(false);
    });

    it('reports a scanner as not enabled when only another scanner uploaded', async () => {
      githubWithUploads({ CodeQL: alerts('critical', 1) });
      const [{ facts }] = await run();
      expect(facts).toMatchObject({
        scanner: ['codeql'],
        codeqlScanEnabled: true,
        codeqlOpenCriticalAlertCount: 1,
        trivyScanEnabled: false,
        trivyOpenCriticalAlertCount: null,
        trivyOpenAlertCount: null,
        trivyHasOpenCriticalAlerts: null,
      });
    });

    it('never reads alerts for a scanner that never ran', async () => {
      githubWithUploads({ CodeQL: [] });
      await run();
      expect(alertRequests().join()).not.toContain('tool_name=Trivy');
    });

    it('treats an empty list of analyses as never ran', async () => {
      githubWithUploads(
        { CodeQL: [] },
        {
          status: 200,
          body: [],
        },
      );
      const [{ facts }] = await run();
      expect(facts.trivyScanEnabled).toBe(false);
      expect(facts.trivyOpenCriticalAlertCount).toBeNull();
    });

    it('reports every scanner as not enabled for a repository with no uploads', async () => {
      githubWithUploads({});
      const [{ facts }] = await run();
      expect(facts).toEqual({
        scanner: [],
        ...codeScanningFacts('codeql', undefined),
        ...codeScanningFacts('trivy', undefined),
      });
    });

    it('asks about the default branch, so another branch does not count', async () => {
      githubWithUploads({ CodeQL: [], Trivy: [] });
      await run();
      expect(mockGetRepo).toHaveBeenCalledWith(
        expect.anything(),
        expect.stringMatching(
          /^\/code-scanning\/analyses\?tool_name=Trivy&ref=refs%2Fheads%2Fmain&/,
        ),
      );
    });
  });

  describe('counts', () => {
    it('reports the counts of each scanner separately', async () => {
      githubWithUploads({
        CodeQL: alerts('critical', 1),
        Trivy: [
          ...alerts('critical', 1),
          ...alerts('high', 22),
          ...alerts('medium', 32),
          ...alerts('low', 3),
        ],
      });
      const [{ facts }] = await run();
      expect(facts).toEqual({
        scanner: ['codeql', 'trivy'],
        codeqlScanEnabled: true,
        codeqlOpenCriticalAlertCount: 1,
        codeqlOpenHighAlertCount: 0,
        codeqlOpenMediumAlertCount: 0,
        codeqlOpenLowAlertCount: 0,
        codeqlOpenAlertCount: 1,
        codeqlHasOpenCriticalAlerts: true,
        trivyScanEnabled: true,
        trivyOpenCriticalAlertCount: 1,
        trivyOpenHighAlertCount: 22,
        trivyOpenMediumAlertCount: 32,
        trivyOpenLowAlertCount: 3,
        trivyOpenAlertCount: 58,
        trivyHasOpenCriticalAlerts: true,
      });
    });

    it('counts more than 100 alerts across pages', async () => {
      githubWithUploads({
        CodeQL: [],
        Trivy: [...alerts('high', 200), ...alerts('critical', 50)],
      });
      const [{ facts }] = await run();
      expect(facts.trivyOpenAlertCount).toBe(250);
      expect(facts.trivyOpenHighAlertCount).toBe(200);
      expect(facts.trivyOpenCriticalAlertCount).toBe(50);
      expect(
        alertRequests().filter(path => path.includes('tool_name=Trivy')),
      ).toHaveLength(3);
    });

    it('counts a scanner that reports no security severity in its total only', async () => {
      githubWithUploads({ CodeQL: [], Trivy: alerts(null, 4) });
      const [{ facts }] = await run();
      expect(facts.trivyOpenAlertCount).toBe(4);
      expect(facts.trivyOpenCriticalAlertCount).toBe(0);
    });
  });

  describe('entities whose scanners cannot be read', () => {
    it('reports not enabled for a component with no repository', async () => {
      mockGetEntities.mockResolvedValue({ items: [component('a')] });
      const [{ facts }] = await run();
      expect(facts).toEqual({
        scanner: null,
        ...codeScanningFacts('codeql', undefined),
        ...codeScanningFacts('trivy', undefined),
      });
      expect(mockGetRepo).not.toHaveBeenCalled();
    });

    it('reports not enabled for a repository GitHub cannot find', async () => {
      mockGetRepo.mockResolvedValue({ status: 404 });
      const [{ facts }] = await run();
      expect(facts.scanner).toBeNull();
      expect(facts.codeqlScanEnabled).toBe(false);
      expect(facts.trivyScanEnabled).toBe(false);
    });

    it.each([
      ['the repository', ''],
      ['analyses', '/code-scanning/analyses'],
      ['alerts', '/code-scanning/alerts'],
    ])(
      'skips the entity rather than reporting it when %s answers 403',
      async (_name, failing) => {
        githubWithUploads({ CodeQL: [], Trivy: [] });
        const answer = mockGetRepo.getMockImplementation()!;
        mockGetRepo.mockImplementation(async (repository, path = '') =>
          (failing === '' ? path === '' : path.startsWith(failing))
            ? { status: 403 }
            : answer(repository, path),
        );
        const ctx = context();
        await expect(run({}, ctx)).resolves.toEqual([]);
        expect(ctx.logger.warn).toHaveBeenCalledWith(
          expect.stringContaining('HTTP 403'),
        );
      },
    );

    it('skips the entity when alerts answer 404 after an analysis was found', async () => {
      githubWithUploads({ CodeQL: [], Trivy: [] });
      const answer = mockGetRepo.getMockImplementation()!;
      mockGetRepo.mockImplementation(async (repository, path = '') =>
        path.startsWith('/code-scanning/alerts?tool_name=Trivy')
          ? { status: 404 }
          : answer(repository, path),
      );
      const ctx = context();
      await expect(run({}, ctx)).resolves.toEqual([]);
      expect(ctx.logger.warn).toHaveBeenCalledWith(
        expect.stringContaining(
          'Trivy code scanning alerts of org/a returned HTTP 404',
        ),
      );
    });

    it('skips the entity when the repository has no default branch', async () => {
      mockGetRepo.mockResolvedValue({ status: 200, body: {} });
      const ctx = context();
      await expect(run({}, ctx)).resolves.toEqual([]);
      expect(ctx.logger.warn).toHaveBeenCalledWith(
        expect.stringContaining('returned no default branch'),
      );
      expect(mockGetRepo).toHaveBeenCalledTimes(1);
    });

    it('keeps the entity skipped if the second scanner fails after the first worked', async () => {
      githubWithUploads({ CodeQL: alerts('high', 1), Trivy: [] });
      const answer = mockGetRepo.getMockImplementation()!;
      mockGetRepo.mockImplementation(async (repository, path = '') =>
        path.includes('alerts?tool_name=Trivy')
          ? { status: 500 }
          : answer(repository, path),
      );
      await expect(run()).resolves.toEqual([]);
    });

    it('remembers where a rate limit stopped the run', async () => {
      const cache = mockServices.cache.mock();
      mockGetRepo.mockRejectedValue(new GithubRateLimitError(429));
      const results = await createGithubCodeScanningFactRetriever({
        cache,
        options: { schemaVersion: 1, tools: DEFAULT_CODE_SCANNING_TOOLS },
      }).handler(context());
      expect(results).toEqual([]);
      expect(cache.set).toHaveBeenCalledWith(
        'githubCodeScanningFactRetriever:cursor',
        'component:default/a',
        expect.anything(),
      );
    });
  });

  describe('configuration', () => {
    const semgrep = {
      id: 'semgrep',
      toolName: 'Semgrep OSS',
      label: 'Semgrep',
    };

    it('registers one retriever with a fixed id', () => {
      expect(retriever().id).toBe('githubCodeScanningFactRetriever');
      expect(retriever().entityFilter).toEqual([{ kind: 'component' }]);
    });

    it('takes its schema version from the configured version', () => {
      expect(retriever({ schemaVersion: 3 }).version).toBe('1.3.0');
    });

    it('supports another scanner through configuration alone', async () => {
      githubWithUploads({ 'Semgrep OSS': alerts('high', 2) });
      const options = { tools: [...DEFAULT_CODE_SCANNING_TOOLS, semgrep] };

      expect(retriever(options).schema.semgrepOpenHighAlertCount).toMatchObject(
        {
          type: 'integer',
          description: 'Open Semgrep alerts with security severity high',
        },
      );

      const [{ facts }] = await run(options);
      expect(retriever(options).schema.scanner.description).toContain(
        'out of: codeql, trivy, semgrep.',
      );
      expect(facts).toMatchObject({
        scanner: ['semgrep'],
        semgrepScanEnabled: true,
        semgrepOpenHighAlertCount: 2,
        codeqlScanEnabled: false,
        trivyScanEnabled: false,
      });
      expect(mockGetRepo).toHaveBeenCalledWith(
        expect.anything(),
        expect.stringContaining('tool_name=Semgrep%20OSS'),
      );
    });

    it('describes exactly the facts it reports', async () => {
      githubWithUploads({ CodeQL: [], Trivy: [] });
      const [{ facts }] = await run();
      expect(Object.keys(retriever().schema).sort()).toEqual(
        Object.keys(facts).sort(),
      );
    });
  });
});
