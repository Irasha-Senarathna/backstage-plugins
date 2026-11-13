---
'@openchoreo/backstage-plugin-tech-insights-backend-module-github': minor
---

Add `githubCodeScanningFactRetriever`, which reads GitHub Code Scanning for
each Component's repository. For every configured scanner (CodeQL and Trivy by
default, or any tool that uploads SARIF to GitHub) it reports whether the
scanner ran on the default branch and its open alerts by security severity,
and a `scanner` fact lists the scanners that ran. Scanners are configured under
`techInsights.github.codeScanning`.
