## 작업 요약

환경 변수 `MOUNTS="이름=절대경로"`로 지정한 폴더를 파일 탭 Work 루트에 함께 보여 줍니다. 그 안에서 보기·내려받기·올리기가 됩니다.
경로 첫 조각이 마운트 이름이면 그 폴더를 기준으로 기존 경로 검사를 그대로 하므로, 지정한 폴더 밖으로는 나갈 수 없습니다. `MOUNTS`가 없으면 동작이 전과 같습니다.

## 변경 전후

| 전 | 후 |
| --- | --- |
| ![Work 루트 - 전](https://raw.githubusercontent.com/gyeolhwi/work-viewer/main/.issue/3/evidence/before/root.webp) | ![Work 루트 - 후](https://raw.githubusercontent.com/gyeolhwi/work-viewer/main/.issue/3/evidence/after/root.webp) |

빨간 박스가 바뀐 부분입니다. 데모 작업공간에 `MOUNTS=Downloads=<데모 폴더>`를 주고 찍었습니다. 전에는 Work 루트에 Projects·README만 있었고, 후에는 Downloads가 함께 보입니다.

## 변경 파일

- `server.ts` — `MOUNTS` 파싱, `safe()`·`relOf()` 마운트 처리, `/api/ls` 루트에 마운트 항목 추가
- `scripts/upload-check.sh` — 마운트 케이스 7개 추가
- `docs/guide/install.md`, `docs/spec/server.md`, `INDEX.md`

## 검증

`scripts/upload-check.sh` 20/20 통과 ([원본](https://raw.githubusercontent.com/gyeolhwi/work-viewer/main/.issue/3/evidence/after/upload-check.txt)):

```
ok   새 파일 저장 (200)
ok   내용 일치
ok   같은 이름 덮어쓰기 거부 (409)
ok   기존 파일 그대로
ok   비밀 파일 이름 거부 (400)
ok   ../ 경로 거부 (404)
ok   심볼릭 링크 탈출 거부 (404)
ok   작업공간 밖에 쓰지 않음
ok   다른 Origin 거부 (403)
ok   Origin 없음 거부 (403)
ok   숨김 폴더 거부 (404)
ok   DNS 리바인딩 거부 (403)
ok   프록시 Host 허용 (200)
ok   루트 목록에 Downloads
ok   Downloads 에 올리기 (200)
ok   Downloads 실제 폴더에 저장
ok   Downloads 파일 열기 (200)
ok   경로 표기 Downloads/a.txt
ok   Downloads/.. 탈출 거부 (404)
ok   Downloads 링크 탈출 거부 (404)
```

- Playwright 확인: 루트에서 Downloads 클릭 → `#/f/Downloads` 이동 → 목록 표시 → 올리기 → `Downloads/메모.txt` 저장 → 파일 미리보기

## 남은 이슈

- 운영 서비스에 `MOUNTS`를 설정하는 일(systemd drop-in)은 merge 후에 합니다.
