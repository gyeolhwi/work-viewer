#!/usr/bin/env bash
# /api/file 자체 점검: 임시 작업공간으로 서버를 띄워 저장·휴지통 이동의 허용·거부 케이스를 확인한다.
# 사용: scripts/file-check.sh   (bun, curl 필요)
set -u
cd "$(dirname "$0")/.."
T=$(mktemp -d); PORT=${PORT:-7396}; BASE="http://127.0.0.1:$PORT"
D="$T/root/Projects/demo"
mkdir -p "$D/.git" "$D/sub" "$T/outside" "$T/dl"
echo old > "$D/note.md"; echo x > "$D/.env"; echo x > "$D/.git/config"; echo x > "$D/pic.png"; echo x > "$T/outside/out.md"
ln -s "$D/keep.txt" "$D/link.txt"; echo bye > "$D/sub/gone.txt"; echo keep > "$D/keep.txt"; echo dl > "$T/dl/d.txt"
WORK_ROOT="$T/root" MOUNTS="Downloads=$T/dl" STATE_DIR="$T/state" PORT=$PORT bun server.ts > "$T/log" 2>&1 & PID=$!
trap 'kill $PID 2>/dev/null; rm -rf "$T"' EXIT
for _ in $(seq 50); do curl -s -o /dev/null "$BASE/" && break; sleep 0.1; done

fail=0
check() { # 이름 기대코드 실제코드
  if [ "$2" = "$3" ]; then echo "ok   $1 ($3)"; else echo "FAIL $1 (기대 $2, 실제 $3)"; fail=1; fi
}
same() { # 이름 기대내용 파일
  if [ "$(cat "$3" 2>/dev/null)" = "$2" ]; then echo "ok   $1"; else echo "FAIL $1"; fail=1; fi
}
mt() { curl -s "$BASE/api/stat?path=$1" | sed 's/.*"mtime":\([0-9.]*\).*/\1/'; }
put() { # path mtime origin body
  curl -s -o /dev/null -w '%{http_code}' -X PUT -H "Origin: $3" --data-binary "$4" "$BASE/api/file?path=$1&mtime=$2"
}
del() { # path origin
  curl -s -o /dev/null -w '%{http_code}' -X DELETE -H "Origin: $2" "$BASE/api/file?path=$1"
}
N=Projects/demo/note.md
M=$(mt $N)
check "저장"                     200 "$(put $N "$M" "$BASE" new)"
same  "저장한 내용 반영" new "$D/note.md"
check "옛 mtime 으로 저장 거부"   409 "$(put $N "$M" "$BASE" clobber)"
check "mtime 없이 저장 거부"      409 "$(put $N "" "$BASE" clobber)"
same  "거부된 저장은 덮어쓰지 않음" new "$D/note.md"
M=$(mt $N)
check "다른 Origin 저장 거부"     403 "$(put $N "$M" "https://evil.example" x)"
check "Origin 없는 저장 거부"     403 "$(curl -s -o /dev/null -w '%{http_code}' -X PUT --data-binary x "$BASE/api/file?path=$N&mtime=$M")"
check "비밀 파일 저장 거부"       404 "$(put Projects/demo/.env 0 "$BASE" x)"
check "숨김 폴더 저장 거부"       404 "$(put Projects/demo/.git/config 0 "$BASE" x)"
check "../ 경로 저장 거부"        404 "$(put ../outside/out.md 0 "$BASE" x)"
check "없는 파일 저장 거부"       404 "$(put Projects/demo/none.md 0 "$BASE" x)"
check "폴더 저장 거부"            404 "$(put Projects/demo 0 "$BASE" x)"
check "텍스트 아닌 파일 저장 거부" 415 "$(put Projects/demo/pic.png "$(mt Projects/demo/pic.png)" "$BASE" x)"
same  "밖의 파일 그대로" x "$T/outside/out.md"

check "삭제(휴지통 이동)"         200 "$(del Projects/demo/sub/gone.txt "$BASE")"
[ ! -e "$D/sub/gone.txt" ] && echo "ok   원래 자리에서 사라짐" || { echo "FAIL 원래 자리에 남음"; fail=1; }
same  "휴지통에 내용 그대로" bye "$(ls "$T"/root/.trash/*/Projects/demo/sub/gone.txt 2>/dev/null)"
curl -s "$BASE/api/ls?path=" | grep -q '"name":".trash"' && { echo "FAIL 목록에 .trash 보임"; fail=1; } || echo "ok   목록에 .trash 안 보임"
check "다른 Origin 삭제 거부"     403 "$(del Projects/demo/keep.txt "https://evil.example")"
check "폴더 삭제 거부"            404 "$(del Projects/demo/sub "$BASE")"
check "비밀 파일 삭제 거부"       404 "$(del Projects/demo/.env "$BASE")"
check "숨김 폴더 삭제 거부"       404 "$(del Projects/demo/.git/config "$BASE")"
check "../ 경로 삭제 거부"        404 "$(del ../outside/out.md "$BASE")"
check "휴지통 안 파일 삭제 거부"  404 "$(del ".trash" "$BASE")"
check "링크 삭제 거부"            400 "$(del Projects/demo/link.txt "$BASE")"
same  "거부된 삭제는 그대로" keep "$D/keep.txt"
[ -f "$D/.env" ] && [ -f "$D/.git/config" ] && [ -f "$T/outside/out.md" ] && echo "ok   거부 대상 파일 그대로" || { echo "FAIL 거부 대상이 사라짐"; fail=1; }
# MOUNTS: 휴지통은 그 폴더 안에 생긴다
check "Downloads 파일 삭제"       200 "$(del Downloads/d.txt "$BASE")"
same  "Downloads 휴지통에 보관" dl "$(ls "$T"/dl/.trash/*/d.txt 2>/dev/null)"
exit $fail
