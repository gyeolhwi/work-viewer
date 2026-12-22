# INDEX

> AI는 질문을 받으면 이 파일부터 읽고, 아래에서 맞는 문서만 연다.

```yaml
docs:
- path: docs/guide/install.md
  title: 설치·실행과 다른 기기에서 보기
  summary: bun으로 뷰어를 systemd·launchd 서비스로 등록하고, 환경 변수와 Tailscale serve·SSH 터널로 아이패드·폰에서 여는 방법
  keywords:
  - 설치
  - install
  - install.sh
  - systemd
  - launchd
  - Tailscale
  - SSH 터널
  - WORK_ROOT
  - PORT
  - MOUNTS
  - Downloads
  - ALLOWED_HOSTS
  - 서비스 재시작
  - 제거
- path: docs/guide/remote-workflow.md
  title: 다른 기기에서 쓰기·SSH 터널·Tailscale·파일 주고받기
  summary: 뷰어가 도는 PC(WSL 포함)를 맥북·아이패드에서 SSH 터널이나 Tailscale로 열고, 파일을 올리고 내려받고 Downloads 같은 폴더를 연결하는 전체 흐름과 자주 겪는 문제 해결
  keywords:
  - 원격
  - 다른 기기
  - 맥북
  - 아이패드
  - SSH 터널
  - LocalForward
  - ssh config
  - Tailscale
  - tailscale serve
  - WSL
  - 올리기
  - 업로드
  - 내려받기
  - 다운로드
  - MOUNTS
  - Downloads
  - '403'
  - ALLOWED_HOSTS
  - lsof
  - 문제 해결
- path: docs/guide/screens.md
  title: 화면 구성과 용어·홈 요약·현황 카드·Git 탭
  summary: 홈(요약·현황 카드·기록), 파일, 바뀐 파일, Git 커밋 그래프, 문서 탭이 무엇을 보여 주는지와 화면 부분을 부르는 이름
  keywords:
  - 화면
  - 한글 문서
  - hwp
  - hwpx
  - 용어
  - 홈
  - 요약
  - 현황 카드
  - 작업 줄
  - 파일 줄
  - 기록
  - Git 그래프
  - 사이드바
  - 앱바
  - 상태 고리
- path: docs/spec/server.md
  title: 서버 구조·API·파일 감시와 에이전트 요약
  summary: Bun 서버가 작업공간을 감시해 SSE로 알리고, git·herdr·Claude Code 대화 기록을 읽어 API로 내주는 방식과 감추는 파일 규칙
  keywords:
  - server.ts
  - hwp
  - hwpx
  - 한글 문서
  - kordoc
  - API
  - MOUNTS
  - Downloads
  - 업로드
  - 올리기
  - CSRF
  - SSE
  - 파일 감시
  - activity.jsonl
  - herdr
  - agent-summary
  - Claude 대화 기록
  - git log
  - 비밀 파일
  - 보안
```
