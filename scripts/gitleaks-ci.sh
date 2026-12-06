#!/usr/bin/env bash
# CI-only: σαρώνει ΟΛΟ το git history για secrets. Δεν τρέχει μέσα στην εφαρμογή.
# Το binary κατεβαίνει από το official GitHub release και ελέγχεται με SHA-256
# πριν εκτελεστεί. Δεν ανεβάζουμε report artifact (θα μπορούσε να περιέχει ευρήματα).
set -euo pipefail
VERSION=8.30.1
SHA256=551f6fc83ea457d62a0d98237cbad105af8d557003051f41f3e7ca7b3f2470eb
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
curl -fsSL "https://github.com/gitleaks/gitleaks/releases/download/v${VERSION}/gitleaks_${VERSION}_linux_x64.tar.gz" -o "$TMP/gitleaks.tar.gz"
echo "${SHA256}  $TMP/gitleaks.tar.gz" | sha256sum -c -
tar -xzf "$TMP/gitleaks.tar.gz" -C "$TMP" gitleaks
"$TMP/gitleaks" git . --no-banner --redact --exit-code 1
