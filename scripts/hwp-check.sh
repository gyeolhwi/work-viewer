#!/usr/bin/env bash
# /hwp 자체 점검: 임시 작업공간으로 서버를 띄워 한글 문서 변환과 거부 케이스를 확인한다.
# 사용: bun install && scripts/hwp-check.sh   (bun, curl 필요)
set -u
cd "$(dirname "$0")/.."
T=$(mktemp -d); PORT=${PORT:-7395}; BASE="http://127.0.0.1:$PORT"
D="$T/root/Projects/demo"
mkdir -p "$D" "$T/outside"
cp scripts/fixtures/sample.hwp scripts/fixtures/sample.hwpx "$D/"
cp "$D/sample.hwp" "$D/UPPER.HWP"; cp "$D/sample.hwp" "$D/credential.hwp"; cp "$D/sample.hwp" "$T/outside/out.hwp"
ln -s "$T/outside/out.hwp" "$D/link.hwp"
echo broken > "$D/broken.hwp"; : > "$D/empty.hwpx"; echo hi > "$D/note.md"; mkdir "$D/folder.hwp"
printf 'HWP Document File V3.00 \x1a\x01\x02\x03\x04\x05%0200d' 0 > "$D/old.hwp"
truncate -s 50000001 "$D/big.hwp"
# 파일 머리의 속성에서 암호 비트를 켠다
bun -e 'const b = Buffer.from(await Bun.file(process.argv[1]).arrayBuffer()); b[b.indexOf("HWP Document File") + 36] |= 2; await Bun.write(process.argv[2], b)' "$D/sample.hwp" "$D/locked.hwp"
# 변환에 몇 초 걸리는 큰 문서 (동시 변환 제한과 취소 확인용)
bun -e 'import { markdownToHwpx } from "kordoc"; const p = "가나다라 마바사 ".repeat(60); await Bun.write(process.argv[1], await markdownToHwpx(Array(6000).fill(p).join("\n\n"))); process.exit(0)' "$D/heavy.hwpx"
WORK_ROOT="$T/root" STATE_DIR="$T/state" PORT=$PORT bun server.ts > "$T/log" 2>&1 & PID=$!
trap 'kill $PID 2>/dev/null; rm -rf "$T"' EXIT
for _ in $(seq 50); do curl -s -o /dev/null "$BASE/" && break; sleep 0.1; done

fail=0
check() { # 이름 기대코드 파일 [본문에 있어야 할 글]
  local code; code=$(curl -s -D "$T/head" -o "$T/body" -w '%{http_code}' "$BASE/hwp?path=$3")
  if [ "$2" = "$code" ] && grep -q "${4:-}" "$T/body"; then echo "ok   $1 ($code)"; else echo "FAIL $1 (기대 $2, 실제 $code)"; fail=1; fi
}
sandboxed() { if grep -qi '^content-security-policy: sandbox' "$T/head"; then echo "ok   $1"; else echo "FAIL $1"; fail=1; fi; }
P=Projects/demo
check "hwp 보기"              200 $P/sample.hwp  'class="kordoc-page"'; sandboxed "hwp 응답에 sandbox"
check "hwpx 보기"             200 $P/sample.hwpx 'class="kordoc-page"'
check "대문자 확장자"         200 $P/UPPER.HWP   'class="kordoc-page"'
check "암호 문서 안내"        422 $P/locked.hwp  암호;  sandboxed "안내 응답에 sandbox"
check "한글 3.x 안내"         422 $P/old.hwp     "3.x"
check "깨진 문서 안내"        422 $P/broken.hwp  깨졌거나
check "빈 문서 안내"          422 $P/empty.hwpx  깨졌거나
check "50MB 초과 안내"        413 $P/big.hwp     50MB
check "비밀 이름 거부"        404 $P/credential.hwp
check "밖을 가리키는 링크 거부" 404 $P/link.hwp
check "상위 경로 거부"        404 ../outside/out.hwp
check "다른 형식 거부"        404 $P/note.md
check "폴더 거부"             404 $P/folder.hwp
check "없는 파일 거부"        404 $P/none.hwp
check "거부 뒤에도 계속 동작" 200 $P/sample.hwp  'class="kordoc-page"'
jobs_now() { pgrep -fc "hwp-render.ts $T/"; }
CURLS=(); for _ in 1 2 3 4 5; do curl -s -o /dev/null "$BASE/hwp?path=$P/heavy.hwpx" & CURLS+=($!); done
sleep 1; n=$(jobs_now)
if [ "$n" = 2 ]; then echo "ok   동시에 2개만 변환"; else echo "FAIL 동시에 2개만 변환 (실제 $n)"; fail=1; fi
kill "${CURLS[@]}"; sleep 1; n=$(jobs_now)
if [ "$n" = 0 ]; then echo "ok   연결을 끊으면 변환도 멈춤"; else echo "FAIL 연결을 끊으면 변환도 멈춤 (남은 $n)"; fail=1; fi
check "취소 뒤에도 계속 동작" 200 $P/sample.hwp  'class="kordoc-page"'
exit $fail
