#!/usr/bin/env bash
# Copies the Obby Rush fixture project into the workspace (needs --scaffold).
set -euo pipefail
cp -R "$(dirname "$0")/../fixtures/obby-rush/." .
