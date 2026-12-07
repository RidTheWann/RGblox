#!/usr/bin/env bash
# Copies the Obby Rush fixture into the workspace, then the faults this case is about (fixtures/obby-rush-bugs).
set -euo pipefail
cp -R "$(dirname "$0")/../fixtures/obby-rush/." .
cp -R "$(dirname "$0")/../fixtures/obby-rush-bugs/." .
