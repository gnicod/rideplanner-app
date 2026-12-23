# Reporting vulnerabilities

Use the repository's Security tab and select **Report a vulnerability** if available. During private review, contact a maintainer through the private channel used to arrange access. If no private channel is available, open an issue asking only for a secure contact. Keep details, exploit steps and logs out of public issues.

Include the revision, affected mode, impact and a minimal reproduction with synthetic data. Never attach credentials, actual ride files, account identifiers or location history. Maintainers should acknowledge privately, assess exposure, revoke affected credentials, test a fix and coordinate disclosure with the reporter.

## Maintainer checks

From the repository root, run `bash .github/check-settings.sh` with gh and jq installed. This checks dependency alerts, private vulnerability reporting and protection of main. A nonzero result means the settings need review or the account cannot access them.

After the verify job has passed, maintainers can run `bash .github/check-settings.sh --apply` to enable available features. The script leaves visibility and existing branch policies unchanged. On an unprotected main it requires a pull request and a current passing verify check, including for admins. It does not require a second maintainer. Until GitHub permits protection, use pull requests and confirm verify manually.
