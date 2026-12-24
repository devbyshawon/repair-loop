#!/bin/bash

ROOT="$(pwd)"

echo "======================================================"
echo " REPAIRLOOP CORE APPLICATION FILE INVENTORY"
echo "======================================================"
echo "Project: $ROOT"
echo "READ ONLY - No files will be modified."
echo

find "$ROOT" \
  \( -name node_modules -o -name dist -o -name build -o -name .git \
     -o -name coverage -o -name scripts -o -name __tests__ \
     -o -name tests -o -name test \) -prune -o \
  -type f \
  ! -iname 'README*' \
  ! -iname '*.test.*' \
  ! -iname '*.spec.*' \
  ! -iname '*.stories.*' \
  -print |
  grep -Ei \
  '(^|/)(app\.js|package\.json|package-lock\.json)$|auth|login|register|password|session|token|role|permission|authorize|protect|dashboard|settings|user.?management|employee' |
  sort -u |
  while IFS= read -r file; do
    printf '%s\n' "${file#"$ROOT"/}"
  done

echo
echo "======================================================"
echo " INVENTORY COMPLETE"
echo "======================================================"
echo "No application files were changed."
