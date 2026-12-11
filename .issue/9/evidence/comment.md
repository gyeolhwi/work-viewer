## 작업 요약

환경 변수 `SHOW_SECRETS=1` 로 띄운 서버에서만 `.env`·`credential` 같은 비밀 파일의 내용 보기·편집·삭제(휴지통 이동)가 됩니다.
설정을 주지 않으면 지금처럼 내용을 숨기고 편집·삭제를 거부합니다. 구현 커밋 `99499db`, 보안 리뷰 반영 `f37c254` (브랜치 `feat/9-show-secrets`).

## 변경 전후

| 전 | 후 (`SHOW_SECRETS=1`) |
| --- | --- |
| ![비밀 파일 - 전](https://raw.githubusercontent.com/gyeolhwi/work-viewer/main/.issue/9/evidence/before/secret-view.webp) | ![비밀 파일 - 후](https://raw.githubusercontent.com/gyeolhwi/work-viewer/main/.issue/9/evidence/after/secret-view.webp) |

빨간 박스가 변경 구간입니다. 내용과 "비밀 파일" 표시, 편집·삭제 버튼이 나옵니다. 임시 작업공간의 가짜 키입니다.

설정을 끈 서버 (후, 전과 같은 화면이어야 함):

![설정 끔](https://raw.githubusercontent.com/gyeolhwi/work-viewer/main/.issue/9/evidence/after/secret-view-off.webp)

## 서버 점검

| 항목 | 전 | 후 |
| --- | ---: | ---: |
| `scripts/file-check.sh` 설정 끔 | 29/29 | **30/30** |
| `scripts/file-check.sh` 설정 켬 | 없음 | **14/14** |
| `scripts/upload-check.sh` | 21/21 | 21/21 |

원본 출력: [file-check.txt](https://raw.githubusercontent.com/gyeolhwi/work-viewer/main/.issue/9/evidence/after/file-check.txt)

## 변경 파일

- `server.ts` — `SHOW_SECRETS`·`hideSecret()`, `/raw`·`editable()`·`/api/stat`(`locked`)·`isText()`
- `public/app.js` — `viewPath()` 의 `st.locked` 분기, 비밀 파일 표시
- `scripts/file-check.sh` — 설정 켬 케이스
- `README.md`, `docs/guide/install.md`, `docs/spec/server.md`

## 검증

- 브라우저 자동 확인 5개 통과: `.env` 내용 표시, 비밀 파일 표시, 편집→저장 반영, 일반 파일에는 표시 없음, 페이지 오류 없음
- 보안 리뷰 판정 proceed (설정 끔 동작은 이전과 동일 확인). 지적 2건 반영: 허용되지 않은 Host 로는 비밀 내용 404, 점 폴더(`.ssh`·`.trash`) 안 비밀 파일 404
- 설정을 켜도 `.git/config` 저장·삭제, 비밀 이름 올리기, 비밀이 아닌 점 파일(`.envrc`), 다른 Origin 은 거부

## 남은 이슈

- 로그인이 없어 설정을 켠 서버는 주소를 열 수 있는 모든 기기에 키가 보입니다.
- 휴지통(`.trash`)으로 옮긴 비밀 파일에는 키가 그대로 남습니다.
