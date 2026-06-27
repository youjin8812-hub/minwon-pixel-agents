# 픽셀 에이전트 민원 처리 대시보드

픽셀 아트 오피스 화면에서 여러 AI 에이전트가 민원 처리 과정을 나누어 수행하는 브라우저 기반 대시보드입니다. CSV, XLS, XLSX 파일로 민원 데이터를 불러오고, 분류, 근거 조사, 답변 초안 작성, 검토 단계를 워크플로로 실행합니다.

## 주요 기능

- 민원 파일 업로드 및 신청번호, 제목, 본문 컬럼 자동 추정
- 테스트용 Mock 모드와 실제 OpenRouter API 모드 지원
- 감독관, 분류 담당, 근거 조사 담당, 답변 작성 담당, 검토 담당 역할 기반 처리
- 순차 처리 워크플로와 법령/과거 사례 병렬 조사 워크플로 제공
- 픽셀 오피스 화면에서 에이전트 이동, 작업 상태, 완료 상태 시각화
- 실시간 진행 로그, 최종 답변 초안, 검토 결과 확인
- 기존 Pixel Agents 오피스 편집 화면으로 전환 가능

## 로컬 실행

```bash
npm install
npm run dev
```

모노레포 루트에서 웹뷰를 빌드할 때는 다음 명령을 사용합니다.

```bash
npm install
npm run build:webview
```

## 배포용 빌드

일반 확장 프로그램/서버용 빌드 결과물은 루트의 `dist/webview`에 생성됩니다.

```bash
npm run build
```

GitHub Pages 같은 정적 호스팅에 올릴 웹뷰 단독 결과물을 만들려면 다음 명령을 사용합니다.

```bash
npm run build:github
```

이 명령은 `webview-ui/dist`에 배포 가능한 정적 파일을 생성합니다.

## GitHub Pages 배포

이 앱은 Vite의 `base: './'` 설정을 사용합니다. 따라서 GitHub Pages처럼 저장소 하위 경로에서 서비스되는 환경에서도 CSS, JavaScript, 이미지 리소스를 상대 경로로 불러올 수 있습니다.

권장 배포 절차:

1. GitHub 저장소의 `Settings > Pages`로 이동합니다.
2. `Build and deployment`의 `Source`를 `GitHub Actions`로 설정합니다.
3. 루트에서 웹뷰를 빌드한 뒤 `dist/webview` 또는 `webview-ui/dist`를 Pages 배포 산출물로 업로드합니다.

## OpenRouter API 키

OpenRouter 모드에서만 API 키가 필요합니다. API 키는 브라우저 UI에서 입력하며, 클라이언트 모듈은 입력된 키를 영구 저장하지 않습니다.

Mock 모드에서는 API 키 없이 샘플 민원 처리 흐름을 확인할 수 있습니다.
