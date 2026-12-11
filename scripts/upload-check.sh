#!/usr/bin/env bash
# /api/upload 자체 점검: 임시 작업공간으로 서버를 띄워 허용·거부 케이스를 확인한다.
# 사용: scripts/upload-check.sh   (bun, curl 필요)
set -u
cd "$(dirname "$0")/.."
T=$(mktemp -d); PORT=${PORT:-7398}; BASE="http://127.0.0.1:$PORT"
mkdir -p "$T/root/Projects/demo/.git" "$T/outside" "$T/dl"; ln -s "$T/outside" "$T/dl/escape"; echo old > "$T/root/Projects/demo/exists.txt"
ln -s "$T/outside" "$T/root/Projects/escape"
echo secret > "$T/dl/CREDENTIAL.md"; echo hi > "$T/a.txt"; echo hi > "$T/exists.txt"; echo x > "$T/.env"
WORK_ROOT="$T/root" MOUNTS="Downloads=$T/dl" PORT=$PORT bun server.ts > "$T/log" 2>&1 & PID=$!
trap 'kill $PID 2>/dev/null; rm -rf "$T"' EXIT
for _ in $(seq 50); do curl -s -o /dev/null "$BASE/" && break; sleep 0.1; done

fail=0
check() { # 이름 기대코드 실제코드
  if [ "$2" = "$3" ]; then echo "ok   $1 ($3)"; else echo "FAIL $1 (기대 $2, 실제 $3)"; fail=1; fi
}
up() { # path origin file...
  local path=$1 origin=$2; shift 2
  local args=(); for f in "$@"; do args+=(-F "file=@$f"); done
  curl -s -o /dev/null -w '%{http_code}' -H "Origin: $origin" "${args[@]}" "$BASE/api/upload?path=$path"
}
check "새 파일 저장"            200 "$(up Projects/demo "$BASE" "$T/a.txt")"
[ "$(cat "$T/root/Projects/demo/a.txt")" = hi ] && echo "ok   내용 일치" || { echo "FAIL 내용 불일치"; fail=1; }
check "같은 이름 덮어쓰기 거부"  409 "$(up Projects/demo "$BASE" "$T/exists.txt")"
[ "$(cat "$T/root/Projects/demo/exists.txt")" = old ] && echo "ok   기존 파일 그대로" || { echo "FAIL 기존 파일 바뀜"; fail=1; }
check "비밀 파일 이름 거부"      400 "$(up Projects/demo "$BASE" "$T/.env")"
check "../ 경로 거부"            404 "$(up ../outside "$BASE" "$T/a.txt")"
check "심볼릭 링크 탈출 거부"     404 "$(up Projects/escape "$BASE" "$T/a.txt")"
[ -z "$(ls -A "$T/outside")" ] && echo "ok   작업공간 밖에 쓰지 않음" || { echo "FAIL 밖에 파일 생김"; fail=1; }
check "다른 Origin 거부"         403 "$(up Projects/demo "https://evil.example" "$T/a.txt")"
check "Origin 없음 거부"         403 "$(curl -s -o /dev/null -w '%{http_code}' -F "file=@$T/a.txt" "$BASE/api/upload?path=Projects/demo")"
check "숨김 폴더 거부"           404 "$(up Projects/demo/.git "$BASE" "$T/a.txt")"
check "DNS 리바인딩 거부"        403 "$(curl -s -o /dev/null -w '%{http_code}' -H 'Origin: http://evil.example:'$PORT -H 'Host: evil.example:'$PORT -F "file=@$T/a.txt;filename=c.txt" "$BASE/api/upload?path=Projects/demo")"
check "프록시 Host 허용"         200 "$(curl -s -o /dev/null -w '%{http_code}' -H 'Origin: https://box.ts.net:8443' -H 'X-Forwarded-Host: box.ts.net:8443' -F "file=@$T/a.txt;filename=b.txt" "$BASE/api/upload?path=Projects/demo")"
# MOUNTS: 작업공간 밖 허용 폴더
curl -s "$BASE/api/ls?path=" | grep -q '"name":"Downloads","dir":true' && echo "ok   루트 목록에 Downloads" || { echo "FAIL 루트 목록에 Downloads 없음"; fail=1; }
check "Downloads 에 올리기"       200 "$(up Downloads "$BASE" "$T/a.txt")"
[ -f "$T/dl/a.txt" ] && echo "ok   Downloads 실제 폴더에 저장" || { echo "FAIL Downloads 에 없음"; fail=1; }
check "Downloads 파일 열기"       200 "$(curl -s -o /dev/null -w '%{http_code}' "$BASE/raw?path=Downloads/a.txt")"
curl -s "$BASE/api/stat?path=Downloads/a.txt" | grep -q '"path":"Downloads/a.txt"' && echo "ok   경로 표기 Downloads/a.txt" || { echo "FAIL 경로 표기"; fail=1; }
check "Downloads/.. 탈출 거부"     404 "$(curl -s -o /dev/null -w '%{http_code}' "$BASE/api/ls?path=Downloads/..")"
check "Downloads 링크 탈출 거부"   404 "$(curl -s -o /dev/null -w '%{http_code}' "$BASE/api/ls?path=Downloads/escape")"
check "CREDENTIAL.md 내용 숨김"     404 "$(curl -s -o /dev/null -w '%{http_code}' "$BASE/raw?path=Downloads/CREDENTIAL.md")"
exit $fail
