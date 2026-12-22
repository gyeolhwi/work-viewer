---
id: spec-server
title: 서버 구조·API·파일 감시와 에이전트 요약
category: spec
summary: Bun 서버가 작업공간을 감시해 SSE로 알리고, git·herdr·Claude Code 대화 기록을 읽어 API로 내주는 방식과 감추는 파일 규칙
keywords: [server.ts, hwp, hwpx, 한글 문서, kordoc, API, MOUNTS, Downloads, 업로드, 올리기, CSRF, SSE, 파일 감시, activity.jsonl, herdr, agent-summary, Claude 대화 기록, git log, 비밀 파일, 보안]
related_files:
  - server.ts
  - agent-summary.ts
  - hwp-render.ts
  - public/app.js
last_updated: "2026-12-22"
---
# 서버 구조·API·파일 감시와 에이전트 요약

## 파일 구성

| 경로 | 무엇 |
|---|---|
| `server.ts` | 파일 감시·API·SSE·정적 파일 서버. Bun 내장 기능만 쓴다 |
| `hwp-render.ts` | 한글 문서 하나를 HTML로 바꾸는 별도 프로세스. 유일한 npm 의존성 `kordoc`(버전 고정)을 쓴다. `bunfig.toml`로 OCR 등 선택 의존성은 받지 않는다 |
| `agent-summary.ts` | herdr 창과 Claude Code 대화 기록을 짝지어 에이전트 요약을 만든다 |
| `public/` | 화면. 빌드 없이 HTML·CSS·JS 그대로. marked·DOMPurify·highlight.js와 Pretendard 글꼴은 CDN에서 받는다 |
| `scripts/install.sh` | 서비스 등록·스킬 연결·제거 |
| `skills/work-setup/` | 작업공간 구조를 세팅하고 뷰어를 설치하는 Claude Code 스킬 |
| `skills/docs-tidy/` | docs 머리말과 `INDEX.md`를 만드는 스킬과 검사 도구 |

## API

| 경로 | 내주는 것 |
|---|---|
| `GET /api/events` | SSE. 파일 변경(`activity`)과 에이전트 목록(`agents`)을 바로 보낸다 |
| `GET /api/projects` | `Projects/` 아래 프로젝트 목록과 종류(git·site·common·folder), git 브랜치·변경 수·최근 7일 커밋 제목 |
| `GET /api/activity?since=&limit=` | 바뀐 파일 기록 |
| `GET /api/agents` | herdr 에이전트 목록과 요약 |
| `GET /api/git` | 프로젝트별 브랜치·워크트리·최근 커밋 |
| `GET /api/git/graph?p=<프로젝트>&n=` | `git log --all --topo-order` 결과 (최대 1000개) |
| `GET /api/docs`, `/api/index?path=` | 루트와 프로젝트 `INDEX.md`의 문서 목록 |
| `GET /api/search?q=` | 파일 이름 찾기 |
| `GET /api/ls?path=`, `/api/stat?path=` | 폴더 목록, 파일 정보 |
| `GET /raw?path=[&download]` | 파일 내용. `content-security-policy: sandbox`로 내준다 |
| `GET /hwp?path=` | `.hwp`(5.x)·`.hwpx`를 쪽 모양 그대로의 HTML로 바꿔 준다. 아래 "한글 문서 변환" |
| `POST /api/upload?path=<폴더>` | multipart `file`(여러 개)을 그 폴더에 새 파일로 저장. 결과 `{ saved: [경로], errors: [{ name, error, status }] }`. 하나도 못 올리면 첫 실패 코드(400·409)로 답한다 |
| `PUT /api/file?path=<파일>&mtime=<연 시점의 mtime>` | 본문을 그 텍스트 파일 내용으로 저장. 결과 `{ path, mtime }` |
| `DELETE /api/file?path=<파일>` | 파일을 휴지통으로 옮긴다. 결과 `{ trashed: 휴지통 안 경로 }` |

## 올리기 규칙

쓰기는 `/api/upload`(새 파일 추가)와 `/api/file`(저장·휴지통 이동, 아래 "저장·삭제 규칙")뿐이다. 점검: `scripts/upload-check.sh`.

- `Origin` 헤더의 호스트가 `Host` 또는 `X-Forwarded-Host`(Tailscale serve 같은 프록시)와 같아야 한다. 아니거나 없으면 403. 다른 사이트가 몰래 올리는 것(CSRF)을 막는다.
- 그 호스트 이름은 `localhost`·`127.0.0.1`·`[::1]`·`*.ts.net`이거나 환경 변수 `ALLOWED_HOSTS`(쉼표 구분)에 있어야 한다. 공격자 도메인을 127.0.0.1로 돌리는 DNS 리바인딩을 막는다.
- 폴더는 `/api/ls`와 같은 경로 검사를 거친다. 작업공간 밖이거나, 폴더가 아니거나, 경로에 점으로 시작하는 폴더(`.git` 등)가 있으면 404.
- 이름에 `/`·`\`가 있거나 점으로 시작하거나, 숨기는 이름·감추는 파일 이름이면 400.
- 쓰다 실패하면 반쪽 파일을 지우고 그 파일만 실패로 알린다.
- 같은 이름이 있으면 덮어쓰지 않고 409(`wx`로 연다).
- 로그인이 없다. 뷰어 주소를 tailnet·SSH 터널 안에서만 여는 전제로 쓴다.

## 저장·삭제 규칙

`/api/file`은 이미 있는 파일 하나만 다룬다. 점검: `scripts/file-check.sh`.

- `Origin`·호스트 검사는 올리기와 같다(403).
- 작업공간 밖, 폴더, 없는 파일, 경로에 점으로 시작하는 조각이나 숨기는 이름이 있는 파일, 감추는 파일(`.env` 등)은 404. 감추는 파일은 `SHOW_SECRETS=1`일 때만 받는다.
- 저장은 텍스트로 여는 파일만 받는다(아니면 415). 본문이 3MB 이상이면 413.
- 저장할 때 `mtime`이 지금 파일과 다르면 409로 거부하고 덮어쓰지 않는다. 편집을 연 뒤 다른 곳에서 바뀐 내용을 지키려는 것이다.
- 심볼릭 링크로 연결된 파일은 삭제를 받지 않는다(400). 링크가 아니라 원본이 옮겨지기 때문이다.
- 삭제는 지우지 않고 기준 폴더(작업공간, 또는 `MOUNTS`로 연결한 그 폴더)의 `.trash/<시각>/<원래 경로>`로 옮긴다. `.trash`는 목록·검색·바뀐 파일 기록에 나오지 않고 자동으로 비우지 않는다.

## 한글 문서 변환

점검: `scripts/hwp-check.sh`.

- 경로·비밀 파일 검사와 `content-security-policy: sandbox`는 `/raw`와 같다. 확장자가 다르거나 폴더면 404.
- 요청마다 `hwp-render.ts`를 다른 프로세스로 띄운다. 30초를 넘기면 끝내고 504로 답하므로, 깨진 문서가 뷰어를 멈추지 못한다. 동시에 2개까지만 바꾸고 나머지는 기다리며, 연결이 끊기면 그 변환도 멈춘다.
- 실패하면 이유를 적은 HTML을 보낸다. 암호 문서·한글 3.x 이전·깨진 문서는 422, 50MB 초과는 413, `kordoc`이 설치되지 않았으면 503.
- 결과는 저장해 두지 않고 열 때마다 바꾼다.

## 감추는 것

- 작업공간 밖 경로는 열지 않는다(실제 경로로 바꿔 확인). 예외는 `MOUNTS`로 지정한 폴더뿐이다. 경로 첫 조각이 마운트 이름이면 그 폴더를 기준으로 같은 검사를 하므로, 그 폴더 밖으로는 나갈 수 없다. `/api/ls?path=`(루트)에 마운트 이름이 폴더로 함께 나온다.
- `.env`, `.pem`, `.key`, `id_rsa` 같은 키 파일, 이름에 `credential`이 든 파일(CREDENTIAL.md·credentials.json 등)은 목록에만 보이고 내용은 내주지 않는다. 환경 변수 `SHOW_SECRETS=1`로 켠 서버에서만 이 파일들의 내용 보기와 `/api/file` 저장·삭제를 받는다(`/api/stat`의 `locked`가 false). 내용은 허용된 `Host`(올리기 규칙과 같은 이름)로 온 요청에만 내주고, 점으로 시작하는 폴더(`.ssh`·`.trash` 등) 안의 비밀 파일은 켜도 내주지 않는다. 이때도 비밀 이름의 새 파일 올리기, 점으로 시작하는 폴더 안의 파일, 비밀 이름이 아닌 점 파일(`.envrc` 등)은 계속 막는다.
- `.git`, `node_modules`, `__pycache__` 등은 감시와 목록에서 뺀다.

## 바뀐 파일 기록

작업공간을 재귀로 감시해 추가·수정·삭제를 `STATE_DIR/activity.jsonl`에 쌓고 30일이 지난 것은 지운다. 새 변경은 SSE로 바로 화면에 보낸다.

## 에이전트 요약

1. 3초마다 `herdr agent list`로 에이전트 창 목록을 받는다. herdr가 없으면 빈 목록이다.
2. Claude Code 창이면 `herdr pane process-info`로 창의 `claude` pid를 찾는다.
3. `~/.claude/sessions/<pid>.json`의 sessionId로 `~/.claude/projects/<cwd>/<sessionId>.jsonl` 대화 기록을 찾는다.
4. 기록 끝 2MB(지시가 없으면 20MB까지 통째로)를 읽어, 마지막으로 사람이 보낸 지시·마지막 도구 호출(지금 하는 일)·마지막 답변·답을 기다리는 질문·할 일 진행률을 뽑는다.
