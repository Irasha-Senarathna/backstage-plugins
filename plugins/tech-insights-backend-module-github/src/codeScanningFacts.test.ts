import type { GithubApi } from './githubApi';
import type { GithubRepository } from './repository';
import {
  codeScanningFacts,
  codeScanningSchema,
  hasCodeScanningAnalysis,
  listOpenCodeScanningAlerts,
} from './codeScanningFacts';

const repository = {
  owner: 'org',
  name: 'repo',
} as GithubRepository;

const alert = (severity: string | null) => ({
  rule: { security_severity_level: severity },
});

function apiReturning(...responses: Array<{ status: number; body?: any }>) {
  const getRepo = jest.fn();
  responses.forEach(r => getRepo.mockResolvedValueOnce(r));
  return { api: { getRepo } as GithubApi, getRepo };
}

describe('codeScanningFacts', () => {
  it('counts open alerts by severity under the given prefix', () => {
    expect(
      codeScanningFacts('codeql', [
        alert('critical'),
        alert('high'),
        alert('high'),
        alert('low'),
        alert(null),
      ]),
    ).toEqual({
      codeqlScanEnabled: true,
      codeqlOpenCriticalAlertCount: 1,
      codeqlOpenHighAlertCount: 2,
      codeqlOpenMediumAlertCount: 0,
      codeqlOpenLowAlertCount: 1,
      codeqlOpenAlertCount: 5,
      codeqlHasOpenCriticalAlerts: true,
    });
  });

  it('counts alerts with no security severity only in the total', () => {
    expect(codeScanningFacts('semgrep', [alert(null), {}])).toMatchObject({
      semgrepScanEnabled: true,
      semgrepOpenCriticalAlertCount: 0,
      semgrepOpenAlertCount: 2,
      semgrepHasOpenCriticalAlerts: false,
    });
  });

  it('reports a clean scan with real zero values', () => {
    expect(codeScanningFacts('trivy', [])).toEqual({
      trivyScanEnabled: true,
      trivyOpenCriticalAlertCount: 0,
      trivyOpenHighAlertCount: 0,
      trivyOpenMediumAlertCount: 0,
      trivyOpenLowAlertCount: 0,
      trivyOpenAlertCount: 0,
      trivyHasOpenCriticalAlerts: false,
    });
  });

  it('reports ScanEnabled: false and null counts when the tool never ran', () => {
    expect(codeScanningFacts('trivy', undefined)).toEqual({
      trivyScanEnabled: false,
      trivyOpenCriticalAlertCount: null,
      trivyOpenHighAlertCount: null,
      trivyOpenMediumAlertCount: null,
      trivyOpenLowAlertCount: null,
      trivyOpenAlertCount: null,
      trivyHasOpenCriticalAlerts: null,
    });
  });
});

describe('listOpenCodeScanningAlerts', () => {
  it('filters by tool and open state', async () => {
    const { api, getRepo } = apiReturning({ status: 200, body: [] });
    await listOpenCodeScanningAlerts(api, repository, 'Trivy');
    expect(getRepo).toHaveBeenCalledWith(
      repository,
      expect.stringMatching(
        /^\/code-scanning\/alerts\?tool_name=Trivy&state=open&/,
      ),
    );
  });

  it('reads every page', async () => {
    const { api, getRepo } = apiReturning(
      { status: 200, body: Array(100).fill(alert('high')) },
      { status: 200, body: [alert('critical')] },
    );
    const alerts = await listOpenCodeScanningAlerts(api, repository, 'CodeQL');
    expect(alerts).toHaveLength(101);
    expect(getRepo).toHaveBeenLastCalledWith(
      repository,
      expect.stringContaining('page=2'),
    );
  });

  it('reads past 100 alerts across several pages', async () => {
    const { api, getRepo } = apiReturning(
      { status: 200, body: Array(100).fill(alert('high')) },
      { status: 200, body: Array(100).fill(alert('low')) },
      { status: 200, body: Array(50).fill(alert('critical')) },
    );
    const alerts = await listOpenCodeScanningAlerts(api, repository, 'Trivy');
    expect(alerts).toHaveLength(250);
    expect(getRepo).toHaveBeenCalledTimes(3);
    expect(codeScanningFacts('trivy', alerts)).toMatchObject({
      trivyOpenHighAlertCount: 100,
      trivyOpenLowAlertCount: 100,
      trivyOpenCriticalAlertCount: 50,
      trivyOpenAlertCount: 250,
    });
  });

  it('stops on an empty page when the count is an exact multiple of 100', async () => {
    const { api, getRepo } = apiReturning(
      { status: 200, body: Array(100).fill(alert('high')) },
      { status: 200, body: [] },
    );
    const alerts = await listOpenCodeScanningAlerts(api, repository, 'Trivy');
    expect(alerts).toHaveLength(100);
    expect(getRepo).toHaveBeenCalledTimes(2);
  });

  it('skips the entity when a later page fails, rather than undercounting', async () => {
    const { api } = apiReturning(
      { status: 200, body: Array(100).fill(alert('high')) },
      { status: 500 },
    );
    await expect(
      listOpenCodeScanningAlerts(api, repository, 'Trivy'),
    ).rejects.toThrow('HTTP 500');
  });

  it('returns undefined when the repository has no analyses (404)', async () => {
    const { api } = apiReturning({ status: 404 });
    await expect(
      listOpenCodeScanningAlerts(api, repository, 'CodeQL'),
    ).resolves.toBeUndefined();
  });

  it('throws on other errors so the entity is skipped, not reported clean', async () => {
    const { api } = apiReturning({ status: 403 });
    await expect(
      listOpenCodeScanningAlerts(api, repository, 'CodeQL'),
    ).rejects.toThrow('HTTP 403');
  });
});

describe('hasCodeScanningAnalysis', () => {
  const ran = (...responses: Array<{ status: number; body?: any }>) =>
    hasCodeScanningAnalysis(
      apiReturning(...responses).api,
      repository,
      'Trivy',
      'main',
    );

  it('asks about the tool on the branch', async () => {
    const { api, getRepo } = apiReturning({ status: 200, body: [{}] });
    await hasCodeScanningAnalysis(api, repository, 'Snyk Code', 'release/1.x');
    expect(getRepo).toHaveBeenCalledWith(
      repository,
      '/code-scanning/analyses?tool_name=Snyk%20Code&ref=refs%2Fheads%2Frelease%2F1.x&per_page=1',
    );
  });

  it('is true when an analysis exists', async () => {
    await expect(ran({ status: 200, body: [{}] })).resolves.toBe(true);
  });

  it('is false on a 404', async () => {
    await expect(ran({ status: 404 })).resolves.toBe(false);
  });

  it('is false on an empty list', async () => {
    await expect(ran({ status: 200, body: [] })).resolves.toBe(false);
  });

  it.each([403, 500])('throws on HTTP %s', async status => {
    await expect(ran({ status })).rejects.toThrow(`HTTP ${status}`);
  });
});

describe('codeScanningSchema', () => {
  const tool = { id: 'trivy', toolName: 'Trivy', label: 'Trivy scanner' };
  const schema = codeScanningSchema(tool);

  it('describes exactly the facts the tool reports', () => {
    expect(Object.keys(schema).sort()).toEqual(
      Object.keys(codeScanningFacts('trivy', [])).sort(),
    );
  });

  it('keeps the fact names from before scanners were configurable', () => {
    expect(Object.keys(schema)).toEqual(
      expect.arrayContaining([
        'trivyScanEnabled',
        'trivyOpenCriticalAlertCount',
        'trivyOpenHighAlertCount',
        'trivyOpenMediumAlertCount',
        'trivyOpenLowAlertCount',
        'trivyHasOpenCriticalAlerts',
      ]),
    );
  });

  it('tags every fact with its scanner and measure', () => {
    expect(schema.trivyOpenCriticalAlertCount).toEqual({
      type: 'integer',
      description: 'Open Trivy scanner alerts with security severity critical',
      metadata: {
        scanner: 'trivy',
        scannerLabel: 'Trivy scanner',
        measure: 'openCriticalAlertCount',
      },
    });
    Object.values(schema).forEach(field =>
      expect(field.metadata).toEqual({
        scanner: 'trivy',
        scannerLabel: 'Trivy scanner',
        measure: expect.any(String),
      }),
    );
  });

  it('gives the same measures to every scanner, so facts map across them', () => {
    const measures = (id: string) =>
      Object.values(codeScanningSchema({ ...tool, id })).map(
        field => field.metadata?.measure,
      );
    expect(measures('semgrep')).toEqual(measures('codeql'));
    expect(new Set(measures('codeql')).size).toBe(7);
  });

  it('fits the descriptions within what the portal assistant accepts', () => {
    Object.values(schema).forEach(field =>
      expect(field.description.length).toBeLessThanOrEqual(512),
    );
  });
});
