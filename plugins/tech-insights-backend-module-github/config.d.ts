export interface Config {
  techInsights?: {
    github?: {
      /**
       * Entity annotations naming the repository, tried in order; the first
       * whose value resolves to a host configured under
       * `integrations.github` is used. Values may be a location such as
       * `url:https://github.com/org/repo/tree/main/` or an `org/repo` slug,
       * which is assumed to be on github.com.
       * Defaults to `backstage.io/source-location`, then
       * `github.com/project-slug`.
       */
      repoAnnotations?: string[];
      /**
       * Entity annotations naming the branch to evaluate, tried in order.
       * When none is present the ref in the repository URL is used, else the
       * repository's default branch.
       */
      branchAnnotations?: string[];
      /**
       * The scanners githubCodeScanningFactRetriever collects, for any tool
       * whose SARIF results are uploaded to GitHub Code Scanning. Defaults to
       * CodeQL and Trivy.
       */
      codeScanning?: {
        /**
         * Increase this whenever `tools` changes, and never lower it.
         * tech-insights keeps the schema it already has for a version and
         * always uses the highest, so otherwise the change has no effect.
         * Required when `tools` is set.
         */
        schemaVersion?: number;
        /**
         * Each scanner adds seven facts, on top of the shared `scanner` fact.
         * The portal assistant accepts 100 facts per retriever, so list at
         * most 14 scanners.
         */
        tools?: Array<{
          /**
           * Prefix of the scanner's fact names, e.g. `codeql` gives
           * `codeqlOpenAlertCount`, and its value in the `scanner` fact.
           * Changing it renames the facts.
           */
          id: string;
          /** The full tool name, as GitHub's code scanning page shows it. */
          toolName: string;
          /** The name used in fact descriptions. */
          label: string;
        }>;
      };
    };
  };
}
