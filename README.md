<h1 align="center">민원 처리 픽셀 에이전트 (minwon-pixel-agents)</h1>

<h3 align="center">민원 답변 초안을 만드는 Multi-Agent 파이프라인을, 픽셀 아트 오피스에서 실시간으로 지켜보세요</h3>

<div align="center" style="margin-top: 16px;">

[![license](https://img.shields.io/github/license/youjin8812-hub/minwon-pixel-agents?color=cc785c&style=flat)](https://github.com/youjin8812-hub/minwon-pixel-agents/blob/main/LICENSE)
[![stars](https://img.shields.io/github/stars/youjin8812-hub/minwon-pixel-agents?logo=github&color=cc785c&style=flat)](https://github.com/youjin8812-hub/minwon-pixel-agents/stargazers)

</div>

<div align="center">
<a href="https://github.com/youjin8812-hub/minwon-pixel-agents/issues">🐛 Issues</a> • <a href="CONTRIBUTING.md">🤝 Contributing</a> • <a href="CHANGELOG.md">📋 Changelog</a>
</div>

<br/>

![민원 처리 픽셀 에이전트 화면](webview-ui/public/Screenshot_v1.1.jpg)

## 소개

**민원 처리 픽셀 에이전트**는 민원 답변 초안을 만드는 4단계 Multi-Agent 파이프라인(**분류 → 검색 → 작성 → 검수**)을, 각 단계를 담당하는 캐릭터가 살아 움직이는 픽셀 아트 오피스 화면으로 시각화하는 도구입니다.

CSV/XLS/XLSX로 민원 데이터를 업로드하면, 4명의 에이전트가 각자의 책상에 앉아 단계가 진행되는 동안 타이핑/읽기 애니메이션을 보여주고, 머리 위 말풍선과 화면 밖 진행 카드에 실시간 상태("대기중" → "진행중" → "완료")가 동시에 표시됩니다.

이 프로젝트는 [Pixel Agents](https://github.com/pixel-agents-hq/pixel-agents)(AI 코딩 에이전트를 픽셀 아트 캐릭터로 시각화하는 오픈소스 VS Code 확장)를 fork하여, 그 렌더링·캐릭터 엔진 위에 민원 처리 워크플로 기능을 새로 얹은 프로젝트입니다. 원본 프로젝트의 라이선스(MIT)와 저작권 표기는 그대로 유지합니다.

## 주요 기능

- **민원 파일 업로드** — CSV/XLS/XLSX에서 신청번호, 제목, 본문 컬럼을 자동 추정
- **Multi-Agent 파이프라인** — 분류 → 근거 검색(법령/과거 사례) → 답변 초안 작성 → 검수, 순차/병렬 워크플로 지원
- **실시간 캐릭터 애니메이션** — 단계가 실행 중이면 담당 캐릭터가 타이핑/읽기 동작을 수행하고, 끝나면 다시 Idle 상태로 복귀
- **말풍선 + 진행 카드 동기화** — 캐릭터 머리 위 말풍선과 캔버스 밖 카드가 같은 상태를 같은 타이밍에 표시
- **Mock 모드 / OpenRouter API 모드** — API 키 없이도 샘플 민원으로 흐름을 테스트할 수 있고, 실제 LLM 호출도 지원
- **실시간 진행 로그 + 최종 답변 초안 확인/수정**

## 실행 방법

### 1. 설치

```bash
git clone https://github.com/youjin8812-hub/minwon-pixel-agents.git
cd minwon-pixel-agents
npm install      # npm workspaces가 root + server + webview-ui를 한 번에 설치
npm run build
```

### 2. Standalone 서버로 실행 (추천)

VS Code 없이 브라우저에서 바로 확인하는 방법입니다.

```bash
node dist/cli.js --port 3100
```

`http://localhost:3100`에서 민원 처리 대시보드가 바로 뜹니다. 서버가 PNG 에셋을 직접 디코딩해서 WebSocket으로 보내주기 때문에, 캐릭터 애니메이션까지 전부 정상 동작합니다.

### 3. 웹뷰만 따로 개발 모드로 실행

UI만 빠르게 수정/확인하고 싶을 때 사용합니다 (Vite dev server, 브라우저 목업 데이터 사용 — 일부 에셋 로딩이 standalone 서버보다 느리거나 불완전할 수 있습니다).

```bash
cd webview-ui
npm run dev
```

### 4. VS Code 확장으로 실행

이 저장소는 VS Code 확장 형태로도 그대로 동작합니다. `npm run build` 후 VS Code에서 **F5**를 눌러 Extension Development Host를 띄우면 됩니다.

## 환경 변수 설정

이 프로젝트는 서버에 저장되는 비밀 키가 없습니다.

- **루트 `.env`** (선택) — 후크 이벤트 디버그 로깅 등 개발용 설정. `.env.example`을 복사해서 사용하세요.

  ```bash
  cp .env.example .env
  ```

- **OpenRouter API Key** — 민원 처리 대시보드의 "OpenRouter API 환경설정" 패널에서 브라우저에 직접 입력합니다. 이 키는 **브라우저 메모리에서만 사용되고 서버나 디스크에 저장되지 않습니다**. 키 없이도 샘플 민원으로 Mock 흐름을 확인할 수 있습니다.

## 배포

### Vercel (정적 호스팅)

웹뷰는 정적 SPA로 빌드되므로 Vercel에 바로 올릴 수 있습니다.

```bash
npm run build:webview     # webview-ui/dist 생성
```

1. [vercel.com](https://vercel.com)에서 이 GitHub 저장소를 Import
2. Root Directory: `webview-ui`
3. Build Command: `npm run build`, Output Directory: `dist`

`vercel.json`은 모노레포 루트 설정이며, 자동 배포(`git.deploymentEnabled`)는 기본적으로 꺼져 있습니다. Vercel 대시보드에서 프로젝트를 연결한 뒤 직접 배포를 트리거하세요.

### Standalone 서버 (Node 호스팅)

```bash
npm run package        # dist/cli.js, dist/webview, dist/assets 생성
node dist/cli.js --port 3100 --host 0.0.0.0
```

## 아키텍처

```
core/          프로토콜 + 인터페이스 정의 (AsyncAPI 3.0 계약)
server/        Fastify 서버 — 에이전트 런타임, 후크 처리, 표준 CLI(npx)
adapters/vscode/  VS Code 확장 전용 어댑터
webview-ui/    React 19 + Canvas 렌더러 + 민원 처리 대시보드 (src/complaints/)
```

민원 처리 기능은 `webview-ui/src/complaints/`와 `server/src/complaints/`에 격리되어 있으며, 기존 Pixel Agents 오피스 렌더링 엔진(`webview-ui/src/office/`)을 그대로 재사용합니다.

## 기여하기

[CONTRIBUTING.md](CONTRIBUTING.md)를 참고해 주세요. 참여 전 [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md)를 읽어주시기 바랍니다.

## 라이선스 및 원본 프로젝트

이 프로젝트는 [MIT License](LICENSE)를 따릅니다.

[Pixel Agents](https://github.com/pixel-agents-hq/pixel-agents) (Copyright © 2026 Pablo De Lucca)를 fork했습니다. 원본 프로젝트의 전체 커밋 이력은 upstream 저장소에서 확인할 수 있습니다.
