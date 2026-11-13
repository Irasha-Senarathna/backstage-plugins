# @openchoreo/backstage-plugin-tech-insights-backend-module-github

Tech Insights fact retrievers for the GitHub repository behind each Component, read through the
GitHub REST API:

- `githubRepositoryFactRetriever`: the repository and the protection of the branch it builds from.
- `githubCodeScanningFactRetriever`: which code scanners ran on the default branch, and their open
  alerts by severity. See [GitHub Code Scanning](#github-code-scanning).

## Repository facts

`githubRepositoryFactRetriever` reports whether the repository is archived, its visibility, the days since the last push,
whether the branch has a `CODEOWNERS` file and a `SECURITY.md`, and how the branch is protected:
whether it's protected at all, needs a pull request, approving reviews, code owner review or
status checks, and allows force pushes or deletion. Facts are prefixed with `github` because
jsonfc merges every retriever's facts into one namespace.

`githubRepositoryResolved` is false when the component names no GitHub repository and branch the
portal can read, and every other fact is then null, so checks fail the component instead of
skipping it.

## Installation

```ts
backend.add(
  import('@openchoreo/backstage-plugin-tech-insights-backend-module-github'),
);
```

Tech Insights only schedules retrievers listed under `techInsights.factRetrievers`:

```yaml
techInsights:
  factRetrievers:
    githubRepositoryFactRetriever:
      cadence: '0 2 * * *'
      lifecycle: { timeToLive: { days: 7 } }
    githubCodeScanningFactRetriever:
      cadence: '0 */6 * * *'
      lifecycle: { timeToLive: { days: 3 } }
```

Credentials come from `integrations.github`: a GitHub App installation for the repository owner
when one is configured, else the host's token. When a run hits the rate limit, it stops and the
next run starts at the entity where it stopped.

## Configuration

The repository comes from the first entity annotation that resolves to a host under
`integrations.github`, by default `backstage.io/source-location`, then `github.com/project-slug`.
The branch comes from the first `branchAnnotations` entry present (none by default), else the ref
in the repository URL, else the repository's default branch. OpenChoreo records a component's
build branch apart from its repository URL:

```yaml
techInsights:
  github:
    branchAnnotations: [openchoreo.io/branch]
```

## GitHub Code Scanning

`githubCodeScanningFactRetriever` reads GitHub Code Scanning for every configured scanner: any tool
whose SARIF results are uploaded to GitHub, such as CodeQL, Trivy or Semgrep. It always reads the
repository's default branch, because that's the branch GitHub reports alerts for.

Each scanner adds seven facts, prefixed with its `id`. For `trivy`:

| Fact                                                       | Type    | Meaning                                                    |
| ---------------------------------------------------------- | ------- | ---------------------------------------------------------- |
| `trivyScanEnabled`                                         | boolean | Whether Trivy uploaded an analysis for the default branch  |
| `trivyOpenCriticalAlertCount` ... `trivyOpenLowAlertCount` | integer | Open alerts with each security severity                    |
| `trivyOpenAlertCount`                                      | integer | All open alerts, including those with no security severity |
| `trivyHasOpenCriticalAlerts`                               | boolean | Whether there is at least one open critical alert          |

A shared `scanner` fact lists the ids of the scanners that ran, so a check can require one with
`contains`, for example `scanner contains trivy`.

A scanner that never ran reports `ScanEnabled` false and null counts, while one that ran and found
nothing reports real zeros, so checks fail a component that isn't scanned instead of passing it.
A component that names no GitHub repository gets the same null facts, with `scanner` null. Any other
error, such as code scanning being disabled or a token without access, skips the entity, which
keeps its previous facts until they expire.

Scanners default to CodeQL and Trivy. To change them, list every scanner and raise `schemaVersion`:

```yaml
techInsights:
  github:
    codeScanning:
      # Increase whenever `tools` changes, and never lower it. Tech Insights keeps the schema it
      # already has for a version, so otherwise the change has no effect.
      schemaVersion: 2
      tools:
        - { id: codeql, toolName: CodeQL, label: CodeQL }
        - { id: trivy, toolName: Trivy, label: Trivy }
        - { id: semgrep, toolName: Semgrep OSS, label: Semgrep }
```

`id` must start with a lowercase letter and contain only letters and digits. `toolName` is the
tool's name as GitHub's code scanning page shows it. `label` is used in fact descriptions. The
backend fails to start on an invalid id, or on an id or `toolName` listed twice.

The credentials need read access to code scanning alerts: the **Code scanning alerts** read
permission for a GitHub App or fine-grained token, or the `security_events` scope for a classic
token.
