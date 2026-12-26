#!/bin/sh
# Mutation check: copy the project to a temp folder, break src/packer.js one way at a time,
# and confirm the test suite fails. Usage: sh sim/mutate.sh <project dir> <node_modules dir>
P="$1"; NM="$2"; W=$(mktemp -d /tmp/omo-mut.XXXXXX)
trap 'rm -rf "$W"' EXIT
cp -R "$P/src" "$P/test" "$P/package.json" "$W/"; ln -s "$NM" "$W/node_modules"
O="$P/src/packer.js"; caught=0; total=0
while IFS= read -r mut; do
  [ -z "$mut" ] && continue
    sed "$mut" "$O" > "$W/src/packer.js" || exit 1
  if cmp -s "$W/src/packer.js" "$O"; then echo "NOT APPLIED: $mut"; continue; fi
  total=$((total+1))
  fails=$(cd "$W" && node --test test/fixed.test.js test/property.test.js 2>&1 | sed -n 's/^ℹ fail //p')
  [ "$fails" -gt 0 ] && caught=$((caught+1))
  echo "fail=$fails  $mut"
done <<'LIST'
s/if (room < suffix\[i\]) return false;/if (room <= suffix[i]) return false;/
s/: used\[b\] + KERF + p;/: used[b] + p;/
s/if (tried.has(state)) continue;/if (tried.size > 0 \&\& b > 1) continue;/
s/hi = mid;/hi = mid - 1;/
s/if (need > B) break;/if (need >= B) break;/
s/const need = c === 0 ? 0 : len + (c - 1) \* KERF;/const need = c === 0 ? 0 : len + c * KERF;/
s/if (L < best) {/if (L <= best \&\& s > 0) {/
s/for (let a = 0; a <= left; a++) {/for (let a = 0; a < left; a++) {/
s/if (bigSum > longSum) {/if (bigSum >= longSum) {/
s/if (longest.len > maxBoard) {/if (longest.len >= maxBoard) {/
s/return rest === 0 || rest >= KERF;/return rest >= 0;/
s/const endCut = boardLen > need ? KERF : 0;/const endCut = 0;/
s/  let lo = kind === 'add' ? 0 : boards\[slot\];/  let lo = kind === 'add' ? 0 : boards[slot] + 1;/
s/used\[pick\] = used\[pick\] === 0 ? p : used\[pick\] + KERF + p;/used[pick] = used[pick] + p;/
s/if (r.status === 'undecided' \&\& out.reason) out.status = 'impossible';/if (r.status === 'undecided') out.status = 'impossible';/
LIST
echo "caught $caught of $total"
