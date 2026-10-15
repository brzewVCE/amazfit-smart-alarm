#!/usr/bin/env bash
# Re-pull competitor data from the public Zepp OS store mirror (Zepp Explorer).
# Writes docs/inspo/<slug>/store.json + screenshots. See docs/inspiration.md.
#
#   ./scripts/fetch_inspo.sh              # all known twins
#   ./scripts/fetch_inspo.sh alarmzone    # one of them
#
# Mirror is community-run and can lag ~1 day or be offline. It is NOT zepp.com.
set -euo pipefail

API="${ZEPP_EXPLORER:-https://ze.mmk.pw}"
OUT_ROOT="docs/inspo"

# slug|deviceSource|appId|version   (version "latest" = newest indexed release)
APPS=(
  "alarmzone|8782089|162366|latest"
  "smart-wakeup|10092803|163593|latest"
  "hourly-alarm|11403520|124108|latest"
)

want="${1:-}"
mkdir -p "$OUT_ROOT"

for entry in "${APPS[@]}"; do
  IFS='|' read -r slug ds appid ver <<<"$entry"
  [ -n "$want" ] && [ "$want" != "$slug" ] && continue

  dir="$OUT_ROOT/$slug"
  mkdir -p "$dir"
  echo "== $slug (deviceSource=$ds appId=$appid)"

  url="$API/api/v1/info/$ds/$appid/$ver"
  if ! curl -fsS -m 40 "$url" -o "$dir/store.json"; then
    echo "   SKIP: $url unreachable (mirror offline?)"; continue
  fi

  # NOTE: the mirror's "latest" returns the OLDEST indexed release. Re-query with the
  # highest version from knownVersions to actually get the newest one.
  newest=$(python3 -c "
import json
d=json.load(open('$dir/store.json'))
vs=[v['version'] for v in (d.get('knownVersions') or []) if v.get('version')]
print(vs[-1] if vs else '')")
  if [ -n "$newest" ] && [ "$newest" != "$(python3 -c "import json;print(json.load(open('$dir/store.json')).get('version'))")" ]; then
    echo "   'latest' returned an older build; re-pulling v$newest"
    curl -fsS -m 40 "$API/api/v1/info/$ds/$appid/$newest" -o "$dir/store.json"
  fi

  python3 - "$dir/store.json" <<'PY'
import json, sys
d = json.load(open(sys.argv[1]))
print(f"   {d.get('name')} v{d.get('version')} | cat {(d.get('category') or {}).get('name')} "
      f"| {d.get('deviceName')} | released {str(d.get('releasedAt'))[:10]} "
      f"| {len(d.get('screenshots') or [])} shots | accent {d.get('accentColor')}")
print("   brief:", (d.get('brief') or '').strip())
print("   changelog:", (d.get('changelog') or '').strip().replace('\n', ' / ')[:200])
PY

  # download screenshots + icon
  rm -f "$dir"/s*.png "$dir/icon.png"
  mapfile -t shots < <(python3 -c "
import json,sys
d=json.load(open('$dir/store.json'))
for u in (d.get('screenshots') or []): print(u)
ic=d.get('iconUrl')
if ic: print(ic+'#icon')
")
  i=1
  for u in "${shots[@]}"; do
    if [[ "$u" == *"#icon" ]]; then name="icon.png"; u="${u%\#icon}"; else name=$(printf "s%d.png" "$i"); fi
    curl -fsS -m 40 "$u" -o "$dir/$name" && echo "   got $name" || echo "   miss $name"
    i=$((i+1))
  done
done

echo
echo "Done. Notes live in docs/inspiration.md — update the tables if the data moved."
