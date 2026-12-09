#!/usr/bin/env bash
# Build a preview package and print the QR code for installation on a real watch.
#
# Usage:
#   bash scripts/install_watch.sh              # choose the watch model interactively
#   bash scripts/install_watch.sh active       # Amazfit Active (390x450)
#   bash scripts/install_watch.sh bip_max      # Amazfit Bip Max (432x514)
#   bash scripts/install_watch.sh balance      # Amazfit Balance (480x480)
#
# Requirements: Zepp app installed on the phone, Developer Mode enabled,
# phone paired with the watch, and both online.
set -euo pipefail

cd "$(dirname "$0")/.."

if [[ "${1:-}" == "-h" || "${1:-}" == "--help" ]]; then
  grep '^# ' "$0" | sed 's/^# \{0,1\}//'
  exit 0
fi

TARGET="${1:-}"

echo "Building Smart Alarm preview..."
if [[ -n "$TARGET" ]]; then
  npx zeus preview -t "$TARGET"
else
  npx zeus preview -s
fi

echo
echo "Scan the QR code above with the Zepp app."
echo "Zepp app: Profile -> Settings -> Developer Mode -> Scan QR code."
echo "Keep the phone and watch connected; the preview expires in 7 days."
