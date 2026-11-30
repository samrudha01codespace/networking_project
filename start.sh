#!/usr/bin/env bash
set -e

DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" >/dev/null 2>&1 && pwd )"
cd "$DIR"

if [ ! -d ".venv" ]; then
    echo "Creating virtual environment..."
    python3 -m venv .venv
    source .venv/bin/activate
    pip install -e .
else
    source .venv/bin/activate
fi

echo "=========================================================="
echo " Starting NetGuard — Network Drift Remediation Platform   "
echo " Web UI & API available at: http://localhost:8000         "
echo "=========================================================="
exec uvicorn netguard.api.main:app --host 0.0.0.0 --port 8000 --reload
