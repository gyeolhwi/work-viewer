## 요약
뷰어에서 한글 문서(`.hwp`·`.hwpx`)를 내려받지 않고 PDF처럼 바로 볼 수 있습니다. 폰에서는 화면 폭에 맞게 줄어듭니다.

## 달라지는 점
- 한글 문서를 누르면 쪽 모양 그대로 화면에 보임
- 암호가 걸렸거나 깨진 문서, 한글 3.x 이전 형식, 50MB 초과 문서는 볼 수 없는 이유를 안내함

## 왜
한글 문서는 미리보기가 없어 내려받아 한글 프로그램으로 열어야 했습니다. mdview와 비교한 결과, 쪽 모양을 HTML로 바로 만들어 주는 kordoc을 골랐습니다.

## 구현
- `server.ts`: `GET /hwp`, `renderHwp()`(동시 2개 제한)·`convertHwp()`(별도 프로세스, 30초 제한, 연결이 끊기면 중단)
- `hwp-render.ts`: kordoc `renderDocument()`로 HTML 생성, 좁은 화면 폭 맞춤
- `public/app.js`: `viewPath()`가 한글 문서를 `iframe`으로 표시
- `package.json`·`bun.lock`·`bunfig.toml`: `kordoc` 4.26.3 고정, OCR 등 선택 의존성 제외
- `scripts/install.sh`: `bun install --frozen-lockfile` 단계. 실패해도 뷰어 설치는 계속함

## 리뷰 포인트
- `/hwp`의 경로·비밀 파일 검사와 `sandbox` 헤더가 `/raw`와 같은지
- 이 저장소의 첫 npm 의존성입니다(약 76MB). 갱신이 잦아 버전을 고정했습니다
- 변환 중 서버가 강제로 죽으면 자식 프로세스가 끝날 때까지 남습니다. systemd는 재시작할 때 함께 정리하므로 그대로 두고 코드에 적었습니다

## 확인 방법
- [x] `scripts/hwp-check.sh` 20개 통과
- [x] `scripts/file-check.sh` 44개, `scripts/upload-check.sh` 21개 통과
- [x] 브라우저에서 1440x900·390x844 화면 확인
- [x] 새로 복사한 폴더에서 `bun install --frozen-lockfile` 뒤 변환 확인
- [ ] `scripts/install.sh` 전체 실행 (Linux·macOS)
- [ ] 실제 아이패드·폰에서 열기

## 증거
[전후 리포트 보기](https://github.com/gyeolhwi/work-viewer/issues/11#issuecomment-7935587790)

## 영향 범위
- merge 뒤 쓰던 뷰어는 `git pull`, `bun install`, 서비스 재시작이 필요합니다. `bun install`을 빼먹으면 한글 문서만 설치 안내가 나오고 나머지는 그대로 동작합니다

## 관련
- 이슈: [#11 파일 화면에서 한글 문서(.hwp·.hwpx) 미리보기 지원](https://github.com/gyeolhwi/work-viewer/issues/11) (통합 테스트 뒤 close)
- 커밋: 02f061e FEAT(files): 한글 문서를 내려받지 않고 바로 볼 수 있음 - 2026-12-22
- 커밋: 22dec2c DOCS(files): 한글 문서 미리보기 사용법과 제한을 문서에 추가 - 2026-12-22
