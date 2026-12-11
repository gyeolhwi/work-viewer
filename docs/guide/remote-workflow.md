---
id: guide-remote-workflow
title: 다른 기기에서 쓰기·SSH 터널·Tailscale·파일 주고받기
category: guide
summary: 뷰어가 도는 PC(WSL 포함)를 맥북·아이패드에서 SSH 터널이나 Tailscale로 열고, 파일을 올리고 내려받고 Downloads 같은 폴더를 연결하는 전체 흐름과 자주 겪는 문제 해결
keywords: [원격, 다른 기기, 맥북, 아이패드, SSH 터널, LocalForward, ssh config, Tailscale, tailscale serve, WSL, 올리기, 업로드, 내려받기, 다운로드, MOUNTS, Downloads, "403", ALLOWED_HOSTS, lsof, 문제 해결]
related_files:
  - server.ts
  - public/app.js
  - docs/guide/install.md
last_updated: "2026-12-11"
---
# 다른 기기에서 쓰기·SSH 터널·Tailscale·파일 주고받기

일은 한 PC(이하 **작업 PC**)에서 하고, 다른 기기(이하 **노트북**: 맥북·아이패드 등)에서 결과를 보고 파일을 주고받는 흐름이다. 설치는 [설치 가이드](install.md)를 먼저 끝낸다.

## 전체 흐름

```text
노트북 브라우저
├─ 같은 네트워크 ─ SSH 터널 ──▶ 작업 PC sshd ──▶ 127.0.0.1:7320 (뷰어)
└─ 어디서든 ───── Tailscale ──▶ tailscale serve :8443 ──▶ 127.0.0.1:7320 (뷰어)
                                                            └─ WORK_ROOT(~/Work) + MOUNTS(예: ~/Downloads)
```

- 뷰어는 작업 PC의 `127.0.0.1`에만 열린다. 바깥에서는 SSH 터널이나 Tailscale로만 닿는다.
- 뷰어에는 로그인이 없다. 이 두 길이 곧 접근 제어다. 포트를 공유기·방화벽으로 직접 열지 않는다.

| 상황 | 쓰는 길 | 노트북에서 여는 주소 |
|---|---|---|
| 작업 PC와 같은 네트워크(사무실 등) | SSH 터널 | `http://localhost:7320` |
| 밖에서, 또는 아이패드·폰 | Tailscale | `https://<기기이름>.<tailnet>.ts.net:8443` |

둘 다 해 두면 상황에 맞게 골라 쓰면 된다. Tailscale은 같은 네트워크에서는 직접 연결로 붙으므로 사무실에서 써도 느리지 않다.

## SSH 터널

### 1. 한 번 열어 보기

노트북 터미널에서:

```sh
ssh -N -L 7320:127.0.0.1:7320 <사용자>@<작업 PC 주소>
```

- 창을 켜 둔 채 브라우저에서 `http://localhost:7320`을 연다. 끝낼 때는 Ctrl+C.
- `-N`은 셸 없이 터널만 연다. 아무 출력 없이 멈춘 것처럼 보이는 게 정상이다.
- `<사용자>`는 작업 PC에서 SSH를 받는 계정이다. **WSL이면 대개 Windows 계정**이다(아래 참고).

### 2. 매번 자동으로 열리게 고정하기

노트북 `~/.ssh/config`에 작업 PC 항목을 두고 `LocalForward` 한 줄을 넣는다.

```sshconfig
Host work-pc
    HostName <작업 PC 주소>
    User <사용자>
    IdentityFile ~/.ssh/<키 파일>
    LocalForward 7320 127.0.0.1:7320
```

이제 평소처럼 `ssh work-pc`로 접속해 있는 동안 `http://localhost:7320`이 뷰어다. 터널만 필요하면 `ssh -N work-pc`.

### WSL에서 돌릴 때

Windows의 OpenSSH 서버(22)로 들어가는 구성이 흔하다. 이때도 위 명령이 그대로 통한다. Windows의 `127.0.0.1:7320`이 WSL의 뷰어로 이어지기 때문이다(WSL localhost 포워딩).

- `<사용자>`는 Windows 계정 이름이다. 관리자 계정이면 공개키는 `C:\ProgramData\ssh\administrators_authorized_keys`에 있어야 키로 로그인된다.
- WSL 안의 sshd(예: 2222)로 바로 들어가는 구성이면 `HostName`·`Port`만 그쪽으로 바꾼다.

## Tailscale

작업 PC와 노트북에 Tailscale을 깔고 같은 tailnet에 로그인한 뒤, **작업 PC에서** 한 번만:

```sh
tailscale serve --bg --https=8443 http://127.0.0.1:7320
tailscale serve status                     # 확인
tailscale serve --https=8443 off           # 끄기
```

- WSL이면 WSL이 아니라 **Windows에 깐 Tailscale**로 실행한다:
  `"/mnt/c/Program Files/Tailscale/tailscale.exe" serve --bg --https=8443 http://127.0.0.1:7320`
- 노트북에서 `https://<기기이름>.<tailnet>.ts.net:8443`을 연다. 주소는 `tailscale serve status`에 나온다.
- 아이패드·아이폰 Safari에서 "홈 화면에 추가"를 하면 앱처럼 열린다.
- `--bg`로 켠 설정은 재부팅 뒤에도 남는다.

## 파일 주고받기

| 하고 싶은 것 | 방법 |
|---|---|
| 작업 PC → 노트북 | 파일을 열고 오른쪽 위 내려받기 버튼 |
| 노트북 → 작업 PC | 파일 탭에서 넣을 폴더를 열고 **올리기** 버튼, 또는 파일을 화면에 끌어다 놓기 |
| 올린 파일 경로 알기 | 올린 뒤 뜨는 알림을 누르면 경로가 복사된다. 에이전트에게 그 경로를 주면 된다 |
| 작업공간 밖 폴더(예: Downloads) | 작업 PC에 `MOUNTS` 설정. 파일 탭 맨 위에 그 이름으로 보인다 |

`MOUNTS` 설정(작업 PC, Linux·WSL):

```sh
mkdir -p ~/.config/systemd/user/work-viewer.service.d
printf "[Service]\nEnvironment=MOUNTS=Downloads=%s/Downloads\n" "$HOME" > ~/.config/systemd/user/work-viewer.service.d/mounts.conf
systemctl --user daemon-reload && systemctl --user restart work-viewer
```

올리기 규칙:
- 새 파일만 추가한다. 같은 이름이 있으면 덮어쓰지 않고 거부한다.
- `.env`, `*credential*` 같은 비밀 파일 이름, 점으로 시작하는 이름, `.git` 같은 숨김 폴더로는 올리지 않는다.
- 연결한 폴더 밖으로는 나갈 수 없다. 세부는 [서버 명세](../spec/server.md)의 "올리기 규칙".

## 자주 겪는 문제

| 증상 | 원인 | 해결 |
|---|---|---|
| `localhost:7320`에 다른 내용(노트북 자신의 폴더)이 보인다 | 노트북에도 뷰어가 설치돼 7320을 먼저 쓰고 있다 | 노트북에서 `lsof -nP -iTCP:7320 -sTCP:LISTEN`. `bun`이면 그 뷰어를 끄거나, 터널을 `LocalForward 17320 127.0.0.1:7320`으로 바꾸고 `localhost:17320`을 연다. `ssh`면 정상 |
| SSH가 비밀번호를 묻는다 | 키가 등록된 계정이 아니다(대개 계정 이름이 틀림) | 평소 쓰는 `Host` 이름이나 정확한 계정으로 다시 연다. 비밀번호를 여러 번 틀리면 잠시 막힐 수 있다 |
| 올리기가 "다른 주소에서 온 요청" 403 | 주소가 허용 목록에 없다(직접 붙인 도메인 등) | `localhost`·`127.0.0.1`·`*.ts.net`은 기본 허용. 그 밖의 이름은 작업 PC에서 `ALLOWED_HOSTS`에 추가 |
| 기능이 바뀌었는데 화면이 그대로다 | 브라우저가 예전 화면을 들고 있다 | 새로고침(⌘R), 안 되면 ⌘⇧R |
| 페이지가 안 열린다 | 뷰어가 꺼져 있다 | 작업 PC에서 `systemctl --user status work-viewer` |
