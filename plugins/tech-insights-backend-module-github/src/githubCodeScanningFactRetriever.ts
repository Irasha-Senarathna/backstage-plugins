import type { CacheService } from '@backstage/backend-plugin-api';
import type { FactRetriever } from '@backstage-community/plugin-tech-insights-node';
import { cacheCursor, collectGithubFacts } from './collectGithubFacts';
import {
  codeScanningFacts,
  codeScanningSchema,
  hasCodeScanningAnalysis,
  listOpenCodeScanningAlerts,
} from './codeScanningFacts';
import type { CodeScanningOptions } from './options';

export const GITHUB_CODE_SCANNING_FACT_RETRIEVER_ID =
  'githubCodeScanningFactRetriever';

const CURSOR_KEY = `${GITHUB_CODE_SCANNING_FACT_RETRIEVER_ID}:cursor`;

/**
 * One retriever for every configured scanner, with facts named per scanner
 * (`codeqlOpenAlertCount`, `trivyOpenAlertCount`) so a check reads only the
 * scanner it names in its rule.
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
  const unresolvedFacts = Object.fromEntries(
    tools.flatMap(tool =>
      Object.entries(codeScanningFacts(tool.id, undefined)),
    ),
  );

  return {
    id: GITHUB_CODE_SCANNING_FACT_RETRIEVER_ID,
    // The first number is for changes to the facts here; the second is for
    // changes to the configured scanners. tech-insights uses the highest.
    version: `1.${schemaVersion}.0`,
    title: 'GitHub Code Scanning',
    description:
      'Open alerts by severity for each configured scanner on the default branch, read from GitHub Code Scanning.',
    entityFilter: [{ kind: 'component' }],
    schema: Object.fromEntries(
      tools.flatMap(tool => Object.entries(codeScanningSchema(tool))),
    ),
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
          const branch = String(repo.body.default_branch);

          const facts: Record<string, boolean | number | null> = {};
          for (const { id, toolName } of tools) {
            const ran = await hasCodeScanningAnalysis(
              api,
              repository,
              toolName,
              branch,
            );
            const alerts = ran
              ? await listOpenCodeScanningAlerts(api, repository, toolName)
              : undefined;
            Object.assign(facts, codeScanningFacts(id, alerts));
          }
          return facts;
        },
        {
          unresolvedFacts,
          cursor: cacheCursor(cache, context.logger, CURSOR_KEY),
        },
      ),
  };
}
