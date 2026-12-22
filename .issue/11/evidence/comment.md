## 작업 요약

`.hwp`·`.hwpx`를 열면 쪽 모양 그대로 화면 안에 보입니다. 서버가 `kordoc` 4.26.3으로 HTML을 만들고, 화면은 PDF처럼 띄웁니다.

## 변경 전후

| 전 | 후 |
| --- | --- |
| ![hwp 1440x900 - 전](https://raw.githubusercontent.com/gyeolhwi/work-viewer/main/.issue/11/evidence/before/hwp-desktop.webp) | ![hwp 1440x900 - 후](https://raw.githubusercontent.com/gyeolhwi/work-viewer/main/.issue/11/evidence/after/hwp-desktop.webp) |
| ![hwp 390x844 - 전](https://raw.githubusercontent.com/gyeolhwi/work-viewer/main/.issue/11/evidence/before/hwp-mobile.webp) | ![hwp 390x844 - 후](https://raw.githubusercontent.com/gyeolhwi/work-viewer/main/.issue/11/evidence/after/hwp-mobile.webp) |

빨간 박스가 바뀐 미리보기 영역입니다. 화면의 문서는 가짜 예시입니다.

<details><summary>hwpx 1440x900</summary>

| 전 | 후 |
| --- | --- |
| ![hwpx - 전](https://raw.githubusercontent.com/gyeolhwi/work-viewer/main/.issue/11/evidence/before/hwpx-desktop.webp) | ![hwpx - 후](https://raw.githubusercontent.com/gyeolhwi/work-viewer/main/.issue/11/evidence/after/hwpx-desktop.webp) |

</details>

## 변경 파일

- `server.ts` — `GET /hwp`. 별도 프로세스로 변환, 30초 제한, 동시 2개, 연결이 끊기면 중단
- `hwp-render.ts` — 문서를 HTML로 바꾸고 폰 폭에 맞춤
- `public/app.js` — 한글 문서를 화면 안에 표시
- `package.json`, `bun.lock`, `bunfig.toml`, `scripts/install.sh` — 의존성 고정과 설치 단계
- `README.md`, `docs/` — 사용법과 제한

## 검증

- `scripts/hwp-check.sh` 20개 통과 (변환, 암호·깨진 문서 안내, 경로·비밀 파일 거부, sandbox, 동시 제한, 취소)
- `scripts/file-check.sh` 44개, `scripts/upload-check.sh` 21개 통과
- 새로 복사한 폴더에서 `bun install --frozen-lockfile` 뒤 변환 확인

## 남은 확인

- `scripts/install.sh` 전체 실행은 미확인 (쓰고 있는 서비스를 다시 등록하므로 설치 명령만 확인)
- 실제 아이패드·폰과 macOS는 미확인
- 한컴 글꼴이 없는 기기에서는 좁은 칸의 글자가 겹칠 수 있음
