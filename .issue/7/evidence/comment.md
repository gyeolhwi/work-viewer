## 작업 요약

파일 화면에 **편집**·**삭제** 버튼을 넣었습니다. 텍스트 파일은 브라우저에서 고쳐 저장하고, 삭제는 지우지 않고 `.trash/<시각>/<원래 경로>` 로 옮깁니다.
여는 사이에 파일이 바뀌었으면 저장을 거부해(409) 다른 곳의 변경을 덮어쓰지 않습니다. 구현 커밋 `3b71bd1`, 리뷰 반영 `4915f2b` (브랜치 `feat/7-file-edit-trash`).

## 변경 전후

| 전 | 후 |
| --- | --- |
| ![파일 화면 - 전](https://raw.githubusercontent.com/gyeolhwi/work-viewer/main/.issue/7/evidence/before/file-view.webp) | ![파일 화면 - 후](https://raw.githubusercontent.com/gyeolhwi/work-viewer/main/.issue/7/evidence/after/file-view.webp) |
| ![모바일 390px - 전](https://raw.githubusercontent.com/gyeolhwi/work-viewer/main/.issue/7/evidence/before/file-view-mobile.webp) | ![모바일 390px - 후](https://raw.githubusercontent.com/gyeolhwi/work-viewer/main/.issue/7/evidence/after/file-view-mobile.webp) |

빨간 박스가 변경 구간입니다. 버튼 줄에 편집(연필)·삭제(휴지통)가 생겼습니다. 임시 작업공간으로 띄운 화면입니다.

편집 모드 (후에만 있음, 빨간 선이 편집 영역):

![편집 모드](https://raw.githubusercontent.com/gyeolhwi/work-viewer/main/.issue/7/evidence/after/file-edit.webp)

## 서버 점검

| 항목 | 전 | 후 |
| --- | ---: | ---: |
| `scripts/file-check.sh` (저장·삭제 허용·거부) | 없음 | **29/29 통과** |
| `scripts/upload-check.sh` (기존 올리기) | 21/21 | 21/21 |

원본 출력: [file-check.txt](https://raw.githubusercontent.com/gyeolhwi/work-viewer/main/.issue/7/evidence/after/file-check.txt)

## 변경 파일

- `server.ts` — `editable()`·`saveFile()`·`trashFile()`, `PUT`/`DELETE /api/file`, `.trash` 를 목록·활동 기록에서 제외
- `public/app.js`, `public/style.css` — 버튼, 편집 모드, 편집 중 실시간 갱신·이동 가드
- `scripts/file-check.sh` — 점검 스크립트
- `README.md`, `docs/guide/screens.md`, `docs/spec/server.md` — 설명 반영

## 검증

- 브라우저 자동 확인 16개 통과: 편집→저장→새로고침 유지, 충돌 시 거부·미덮어쓰기, 편집 중 실시간 갱신에도 입력 유지, 떠날 때 확인, 삭제→상위 폴더 이동→`.trash` 보관, 390px 에서 버튼 안 잘림
- 완료 기준 7개 모두 충족
- 독립 코드 리뷰 판정 proceed. 지적 중 링크 삭제 시 원본 이동, 편집 상태 잔류 2건을 반영

## 남은 이슈

- 점으로 시작하는 경로(`.claude/` 등)의 파일은 올리기와 같은 규칙으로 편집·삭제 대상에서 빠집니다.
- `.trash` 는 자동으로 비우지 않습니다. 복원 화면도 범위 밖입니다.
- UTF-8 이 아닌 파일은 저장 시 깨질 수 있어 편집 버튼을 내지 않습니다.
- 저장하면 UTF-8 BOM 이 빠지고, 줄바꿈이 섞인 파일은 CRLF 로 통일됩니다. 저장은 임시 파일 없이 바로 쓰며, 삭제는 연 뒤 바뀐 파일인지 확인하지 않습니다 (리뷰 지적, 미반영).
