# English Daily (Personal Study Workspace)

> **개인 영어 학습 노트 및 복습 아카이브 용도로 제작된 개인 전용 프로젝트입니다.**  
> 외부 공유·배포·참고용 템플릿이 아니며, 개인 학습 기록과 백업 관리를 위해서만 사용합니다.

---

## 디렉토리 구조

```text
/apps/web              React 18 + TypeScript 5 + Vite 5 개인 학습 웹앱 (PWA)
  /src/components      공통 레이아웃(AppShell), 다년도 달력(CurriculumCalendar), 미니 플레이어
  /src/pages           통합 학습실(StudyPage), 표현함·오답노트(VaultPage), SRS 암기, 기록, 설정
  /src/services        연속 음성 엔진(audioEngine), 클라우드 동기화(firebase)
  /src/store           앱 상태 및 로컬 캐시 관리(useRoutineStore)
  /src/db              IndexedDB 로컬 저장소(Dexie)
/packages/core         SRS 간격반복 엔진, 퀴즈 채점 로직, KST 날짜/스트릭 유틸, Zod 스키마
/packages/ui           Clarity(라이트) / Midnight(다크) 디자인 토큰 및 공통 UI 컴포넌트
/jobs/ingest           PDF 텍스트 파싱(parse-pdfs.ts) 및 콘텐츠 반영 스크립트(seed-firestore.ts)
/workers/writing-proxy 영작 첨삭용 프록시 워커
/prompts/v1            학습 콘텐츠 생성·검증용 프롬프트 모음
/backup-pdfs/YYYY/MM   연도·월별 원본 학습 PDF 백업 아카이브 (2020~2026)
/private-materials     로컬 임시 추출 스크립트 및 중간 파싱 JSON (Git 제외)
firestore.rules        운영 모드 보안 규칙
firestore.indexes.json 복합 인덱스 정의
```

---

## 다른 PC에서 이어서 작업할 때 참고 메모

### 1. 개발 환경 준비
- **Node.js 20+** 및 **pnpm** 설치
- 저장소 클론 후 의존성 설치:
  ```bash
  pnpm install
  ```

### 2. Git 제외 로컬 비밀 파일 배치 (별도 보관본 복사)
보안상 저장소에 포함되지 않는 아래 2개 파일을 로컬에 배치해야 개발 및 데이터 반영이 동작합니다.
- `apps/web/.env.local` — 개인 Firebase 웹 앱 환경 변수 (`apps/web/.env.example` 키 참고)
- `.firebase-sa.json` — 루트 경로에 배치 (콘텐츠 업로드 및 보안 규칙 배포 시 사용)

### 3. 신규 연도/월 PDF 추가 및 반영 절차
1. PDF 파일을 `backup-pdfs/YYYY/MM/` 경로에 연도·월별로 정리
2. 텍스트 추출 (macOS PDFKit 스크립트):
   ```bash
   swift -module-cache-path /tmp/swift-cache private-materials/extract-pdfs.swift
   ```
3. 파싱 및 스키마 검증:
   ```bash
   pnpm --filter @routine/ingest parse:pdfs
   ```
4. DB 반영 (특정 연도만 반영 시 `--year=YYYY` 옵션 사용 가능):
   ```bash
   pnpm seed:firestore
   # 예: pnpm --filter @routine/ingest seed:firestore -- --year=2023
   ```

### 4. 로컬 실행 및 품질 검증
```bash
# 로컬 개발 서버 실행
pnpm dev

# 타입·린트·테스트·빌드 일괄 검증
pnpm typecheck
pnpm lint
pnpm test:coverage
pnpm build
```
