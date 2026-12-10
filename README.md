# English Daily

> **매일 *입이 트이는 영어*(말하기·출력)와 *귀가 트이는 영어*(고급 청취·받아쓰기) 원문 스크립트·학습노트·과정 맞춤 퀴즈를 제공하고 AI 영어 강사가 자동 검수하며, 단어·숙어·주요 표현을 주제별로 아카이빙·SRS 복습하는 설치형 PWA.**

## 레포 구조

```text
/apps/web              React 18 + TS 5 + Vite 5 설치형 PWA (GitHub Pages 배포 대상, F1~F9 + /qa)
/data/contents/2026-11 2026년 11월 초판 DB (입트영 21회차 + 귀트영 21회차 = 총 42회차 JSON)
/packages/core         SRS 엔진, 퀴즈 채점(Q1~Q7), KST 날짜, 스트릭, Zod 스키마
/packages/ui           Clarity(라이트) / Midnight(다크) 이중 테마 토큰 + 접근성 컴포넌트
/jobs/ingest           일일 수집·STT 신뢰도 필터·Gemini 생성·P5 AI 강사 자동 검수·Firestore 시딩
/workers/writing-proxy Q7 작문 채점용 서버사이드 Gemini 2.5 Pro 프록시 (Cloudflare Workers)
/prompts/v1            버전 관리되는 LLM 프롬프트 (P1~P5)
firestore.rules        소유자 전용 Firestore 보안 규칙
firestore.indexes.json cards / mistakes 복합 인덱스
```

## 데이터·DB 연계 아키텍처 (GitHub Pages 배포 기준)

1. **초판 11월 정적 DB 내장 (`public/data/contents/2026-11/*.json`)**
   - GitHub Pages 배포 직후 Firebase 설정 전이라도 **입트영 21회차 + 귀트영 21회차(총 42회차)** 전체 학습·퀴즈·암기·기록이 IndexedDB(Dexie)로 즉시 동작합니다.
2. **Firebase Auth + Firestore 클라우드 동기화**
   - GitHub Secrets에 `VITE_FIREBASE_*`를 등록하면 로그인(Google/이메일/익명→승계) 시 `users/{uid}/{cards,progress,mistakes,weeklyReviews,writings}`가 LWW(`updatedAt`) 방식으로 자동 병합·동기화됩니다.
   - `contents/{course}_{yyyymmdd}` 공용 컬렉션은 `pnpm seed:firestore`로 11월 초판 42회차를 한 번에 업로드하고, 매일 `daily-ingest.yml` 배치에서 AI 강사(P5)가 자동 검수 후 `status: 'verified'`로 업서트합니다.

## 로컬 실행 & 검증

```bash
pnpm install

# 사용자 PWA 개발 서버 (http://localhost:5173, 목업 허브: http://localhost:5173/#/qa)
pnpm dev

# 11월 초판 DB 재생성 및 스키마 검증
pnpm --filter @routine/ingest build:november

# 11월 초판 DB → Firestore 업로드 (FIREBASE_SERVICE_ACCOUNT_JSON 필요)
pnpm seed:firestore

# 품질 게이트
pnpm typecheck
pnpm lint
pnpm test:coverage
pnpm build
```
