# Changelog

## v1.0.0 — Initial release of minwon-pixel-agents

Forked from [pixel-agents-hq/pixel-agents](https://github.com/pixel-agents-hq/pixel-agents). This release introduces the 민원 처리(civil complaint drafting) Multi-Agent pipeline feature on top of the existing pixel-art office engine, and rebrands the project for standalone release.

### Features

- **민원 처리 Multi-Agent 대시보드** — 4단계 파이프라인(분류 → 검색 → 작성 → 검수)을 시각화하는 전용 대시보드(`webview-ui/src/complaints/`). CSV/XLS/XLSX 업로드, 컬럼 자동 추정, 순차/병렬 워크플로 프리셋, Mock 모드와 OpenRouter API 모드를 지원합니다.
- **실시간 캐릭터 ↔ 파이프라인 동기화** — `OfficeCanvas`를 더 이상 에셋 로딩 상태에 게이팅하지 않고 항상 구동시켜, 4명의 상주 캐릭터가 파이프라인 단계 진입과 동시에 타이핑/읽기/이동 애니메이션으로 즉시 반응하도록 했습니다. 단계가 끝나면 자동으로 Idle로 복귀합니다.
- **캐릭터 머리 위 말풍선 UI** — 투박한 사각형 라벨 오버레이를 걷어내고, 캔버스 밖 진행 카드와 동일한 상태 텍스트를 보여주는 둥근 말풍선(꼬리 포함) 오버레이로 교체했습니다.
- **고정 배경 폴백** — `Screenshot_v1.1.jpg`를 오피스 캔버스 프레임의 CSS 배경으로 항상 깔아두어, 에셋 로딩 지연/실패 시에도 화면이 빈 회색 박스로 보이지 않도록 했습니다.
- **Claude 스타일 테마** — 민원 처리 대시보드 전용으로 베이지/화이트 톤, 차콜 텍스트, 12px 라운드 카드, 은은한 그림자로 구성된 테마를 적용했습니다(`.complaint-theme` 스코프 — 기존 VS Code 오피스 에디터 화면은 영향받지 않음). 좌측 "민원 입력" 패널은 30% 너비로 고정했습니다.

### Fixes

- **진행 현황판 "/ 7" 표기 버그** — `완료 0 · 실행 중 0 · 실패 0 / 7`처럼 의미 없이 고정되어 있던 `/ 7` 접미사를 제거하고 `완료 N · 실행 중 N · 실패 N`만 표시하도록 수정했습니다.
- **캔버스가 정적 이미지처럼 보이던 문제** — 이전에는 에셋 준비(`assetsReady`) 플래그가 true가 될 때까지 `OfficeCanvas` 마운트를 막아두었는데, 개발 환경에 따라 이 플래그가 거의 true가 되지 않아 캔버스가 한 번도 렌더링되지 않는 문제가 있었습니다. 이제 캔버스는 항상 마운트되고, 스크린샷은 순수 CSS 배경(폴백)으로만 사용됩니다.

### Infrastructure

- 새 저장소(`minwon-pixel-agents`)로 분리 배포하기 위해 `README.md`, `CONTRIBUTING.md`, `CHANGELOG.md`, 루트 `package.json`의 이름/저장소 URL을 재단장했습니다. 기존 `pixel-agents-hq/pixel-agents`의 CI(`ci.yml`), 빌드 설정(`vercel.json`, `.gitignore`, `eslint.config.mjs`, `.prettierrc.json`, `.editorconfig`)은 이미 정상 동작하던 것을 그대로 유지합니다.
- 원본 프로젝트의 전체 커밋 이력은 하나의 초기 커밋으로 압축되었습니다. 개별 기여자 이력은 upstream 저장소([pixel-agents-hq/pixel-agents](https://github.com/pixel-agents-hq/pixel-agents))에서 확인할 수 있습니다.

---

Pixel Agents 본체(에이전트 시각화 엔진)의 변경 이력은 upstream [CHANGELOG](https://github.com/pixel-agents-hq/pixel-agents/blob/main/CHANGELOG.md)를 참고하세요.
