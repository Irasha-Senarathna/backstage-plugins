import type { CacheService } from '@backstage/backend-plugin-api';
import type { FactRetriever } from '@backstage-community/plugin-tech-insights-node';
import { cacheCursor, collectGithubFacts } from './collectGithubFacts';
import {
  codeScanningFacts,
  codeScanningSchema,
  hasCodeScanningAnalysis,
  listOpenCodeScanningAlerts,
  scannerSchema,
} from './codeScanningFacts';
import type { CodeScanningOptions } from './options';

export const GITHUB_CODE_SCANNING_FACT_RETRIEVER_ID =
  'githubCodeScanningFactRetriever';

const CURSOR_KEY = `${GITHUB_CODE_SCANNING_FACT_RETRIEVER_ID}:cursor`;

/**
 * One retriever for every configured scanner, with facts named per scanner
 * (`codeqlOpenAlertCount`, `trivyOpenAlertCount`) so a check reads only the
 * scanner it names in its rule. The `scanner` fact lists the scanners that ran,
 * so a rule can also require one: `scanner contains trivy`.
 *
 * All scanners share one row of facts per entity. They also share an endpoint
 * and a token, so an error for one is treated as an error for all: the entity
 * is skipped and keeps its previous facts, rather than a scanner that couldn't
 * be read looking as though it never ran.
 */
export function createGithubCodeScanningFactRetriever({
  cache,
  options: { schemaVersion, tools },
}: {
  cache: CacheService;
  options: CodeScanningOptions;
}): FactRetriever {
  const unresolvedFacts = {
    scanner: null,
    ...Object.fromEntries(
      tools.flatMap(tool =>
        Object.entries(codeScanningFacts(tool.id, undefined)),
      ),
    ),
  };

  return {
    id: GITHUB_CODE_SCANNING_FACT_RETRIEVER_ID,
    // The first number is for changes to the facts here; the second is for
    // changes to the configured scanners. tech-insights uses the highest.
    version: `1.${schemaVersion}.0`,
    title: 'GitHub Code Scanning',
    description:
      'Which configured scanners ran on the default branch, and the open alerts of each by severity, read from GitHub Code Scanning.',
    entityFilter: [{ kind: 'component' }],
    schema: {
      scanner: scannerSchema(tools),
      ...Object.fromEntries(
        tools.flatMap(tool => Object.entries(codeScanningSchema(tool))),
      ),
    },
    handler: context =>
      collectGithubFacts(
        context,
        async ({ repository, api }) => {
          const repo = await api.getRepo(repository);
          if (repo.status === 404) {
            return unresolvedFacts;
          }
          if (repo.status !== 200) {
            throw new Error(
              `GET repository ${repository.owner}/${repository.name} returned HTTP ${repo.status}`,
            );
          }
          const branch = repo.body?.default_branch;
          if (typeof branch !== 'string' || branch === '') {
            throw new Error(
              `GET repository ${repository.owner}/${repository.name} returned no default branch`,
            );
          }

          const scanner: string[] = [];
          const facts: Record<string, boolean | number | null> = {};
          for (const { id, toolName } of tools) {
            const ran = await hasCodeScanningAnalysis(
              api,
              repository,
              toolName,
              branch,
            );
            if (ran) scanner.push(id);
            const alerts = ran
              ? await listOpenCodeScanningAlerts(api, repository, toolName)
              : undefined;
            Object.assign(facts, codeScanningFacts(id, alerts));
          }
          return { scanner, ...facts };
        },
        {
          unresolvedFacts,
          cursor: cacheCursor(cache, context.logger, CURSOR_KEY),
        },
      ),
  };
}
