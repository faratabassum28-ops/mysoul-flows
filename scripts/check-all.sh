#!/bin/sh
# Run this first on your own computer (needs Node 20+ and internet). It checks everything that can be checked without a live company.
set -e
cd "$(dirname "$0")/.."
echo "1/4  Installing server packages..."; (cd server && npm i --silent)
echo "2/4  Rules tests (planned times, scores, settings, calculator, codes, templates, Hindi)..."; (cd server && npm test)
echo "3/4  Company-separation test (starts a throwaway database; first run downloads it)..."; (cd server && npm run test:isolation)
echo "4/4  Building the screens..."; (cd client && npm i --silent && npm run build)
echo; echo "All checks passed. Next: follow GO-LIVE.md"
