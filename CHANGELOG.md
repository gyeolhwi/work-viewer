# Changelog

## v0.2.0 — 2026-12-11

다른 기기(맥북 등)에서 뷰어로 파일을 바로 올릴 수 있고, `~/Work` 밖의 `Downloads` 같은 지정 폴더도 열 수 있게 됐습니다. 이름이 `CREDENTIAL`인 비밀 파일의 내용이 보이던 문제도 막았습니다.

### 새 기능
- 폴더 화면의 **올리기** 버튼이나 끌어다 놓기로 파일을 올릴 수 있음. 같은 이름 파일은 덮어쓰지 않음 (#2)
- 설정한 폴더(예: `~/Downloads`)가 파일 탭 루트에 함께 보이고, 그 안에서 보기·내려받기·올리기 가능 (#4)

### 버그 수정
- `CREDENTIAL.md`처럼 단수형 이름의 비밀 파일 내용이 보이던 문제 해결 (#4)

<details>
<summary>내부 작업 4건 (사용 변화 없음)</summary>

- DOCS(upload): 올리기 기능과 거부 규칙을 문서에 반영 (#2)
- DOCS(files): MOUNTS·ALLOWED_HOSTS 설정 방법을 문서에 추가 (#4)
- CHORE(repo): 이슈 작업 폴더를 git 에서 제외 (#2)
- DOCS(evidence): 이슈 #1·#3 작업 증거 기록 (#2, #4, 8ad123a, f81593e, 15d736b)
</details>

**전체 변경**: https://github.com/gyeolhwi/work-viewer/compare/v0.1.0...v0.2.0
