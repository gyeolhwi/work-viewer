// 한글 문서 하나를 쪽 모양 그대로의 HTML 로 바꿔 stdout 에 쓴다. 사용: bun hwp-render.ts <파일>
// 서버와 다른 프로세스로 돌려서, 큰 문서나 깨진 문서가 뷰어를 멈추지 못하게 한다.
import { renderDocument } from "kordoc";

try {
  const { assets } = await renderDocument(process.argv[2], { format: "html" });
  // 쪽 폭이 고정이라 폰에서는 잘린다. 화면보다 넓으면 비율을 지키며 줄인다
  const fit = "<style>@media screen{.kordoc-page{max-width:100%;height:auto!important}.kordoc-page>svg{height:auto}}</style>";
  await Bun.write(Bun.stdout, String(assets[0].data).replace("</head>", () => `${fit}</head>`));
  process.exit(0);
} catch (e) {
  await Bun.write(Bun.stderr, String(e instanceof Error ? e.message : e));
  process.exit(1);
}
