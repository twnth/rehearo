# Rehearo

발표는 늘 비슷하게 망합니다. 시간이 오버되거나, 문장이 길어지거나, 도입부가 어색하거나, 막상 입으로 읽으면 대본이 사람 말을 배신합니다.

이 서비스는 그 지점을 미리 잡아내기 위한 발표 리허설 도구입니다.  
대본을 붙여넣고 실제로 읽어본 뒤, 시간 감각과 흐름을 확인하고, GPT 피드백으로 문장을 다듬고, TTS로 톤까지 미리 들어보고, STT로 내가 실제로 어떻게 말했는지도 확인할 수 있습니다.

한마디로 하면:

- 발표 전에 대본에게 마지막 변론 기회를 주는 앱

## 서비스가 하는 일

- 발표 대본을 입력받습니다.
- 목표 발표 시간과 발표 유형을 설정합니다.
- 문장 단위로 리허설을 진행합니다.
- 실제 걸린 시간을 기준으로 결과를 분석합니다.
- 너무 긴 문장, 말하기 불편한 표현, 속도 문제를 먼저 잡아냅니다.
- 마이크 녹음을 바탕으로 실제 발화를 전사합니다.
- 필러 표현, 실제 발화 속도, 대본 대비 발화량을 확인합니다.
- GPT가 발표 코치처럼 총평과 개선 포인트를 제안합니다.
- TTS로 대본 앞부분이나 현재 문장을 들어보며 톤을 점검할 수 있습니다.

## 이런 상황에 맞습니다

- 회사 발표 전에 5분 안에 끝나야 하는데 자꾸 8분이 나오는 경우
- 면접 자기소개 대본이 글로는 멀쩡한데 입으로 읽으면 어색한 경우
- 세미나 발표 도입부가 밋밋해서 첫 문장부터 다시 쓰고 싶은 경우
- 발표 연습을 “나중에 하지 뭐” 하다가 진짜 나중이 되어버린 경우

## 사용자 흐름

1. 홈에서 대본을 붙여넣습니다.
2. 목표 시간과 발표 유형을 정합니다.
3. 리허설 화면에서 문장 단위로 읽으며 시간을 체크합니다.
4. 결과 화면에서 규칙 기반 피드백을 확인합니다.
5. 필요하면 오디오 분석을 실행해 실제 발화 전사와 음성 피드백을 확인합니다.
6. GPT 분석을 실행해 더 구체적인 코칭을 받습니다.
7. TTS로 도입부나 현재 문장을 들어보며 톤을 점검합니다.

## 주요 기능

- 대본 입력 및 발표 유형/목표 시간 설정
- 문장 단위 리허설 진행
- 실제 리허설 시간 측정
- 규칙 기반 결과 분석
- 마이크 녹음 저장
- OpenAI STT 기반 발화 전사
- 실제 발화 속도, 필러 표현, 대본 대비 발화량 분석
- OpenAI GPT 기반 추가 분석
- OpenAI TTS 기반 대본 미리듣기 및 현재 문장 듣기

## 기술 스택

- React 18
- Vite
- TypeScript
- React Router
- OpenAI JavaScript SDK
- Zod
- IndexedDB

## 시작하기

```bash
npm install
npm run dev
```

개발 서버가 뜨면 브라우저에서 Vite가 안내하는 로컬 주소로 접속하면 됩니다.

## 환경변수

프로젝트 루트의 [`.env.local`](/Users/onigiriman/workspace/presentation-rehearsal-tool/.env.local)에 OpenAI 키를 넣어 사용합니다.

```env
VITE_OPENAI_API_KEY=sk-...
# 필요하면 분리
# VITE_OPENAI_GPT_API_KEY=sk-...
# VITE_OPENAI_TTS_API_KEY=sk-...
```

설명:

- `VITE_OPENAI_API_KEY`: GPT/TTS 공통 키
- `VITE_OPENAI_GPT_API_KEY`: GPT 분석 전용 키
- `VITE_OPENAI_TTS_API_KEY`: TTS 전용 키

공통 키 하나만 써도 됩니다.

## 모델과 Voice

모델명과 TTS voice는 환경변수가 아니라 소스코드 상수로 관리합니다.

- GPT 분석 모델: [`ai.ts`](/Users/onigiriman/workspace/presentation-rehearsal-tool/src/lib/ai.ts)
- STT 모델: [`ai.ts`](/Users/onigiriman/workspace/presentation-rehearsal-tool/src/lib/ai.ts)
- TTS 모델: [`ai.ts`](/Users/onigiriman/workspace/presentation-rehearsal-tool/src/lib/ai.ts)
- TTS voice: [`ai.ts`](/Users/onigiriman/workspace/presentation-rehearsal-tool/src/lib/ai.ts)

현재 기본값:

- 분석 모델: `gpt-5.2`
- STT 모델: `gpt-4o-mini-transcribe`
- TTS 모델: `gpt-4o-mini-tts`
- TTS voice: `marin`

## 주요 화면

- 홈: [`HomePage.tsx`](/Users/onigiriman/workspace/presentation-rehearsal-tool/src/pages/HomePage.tsx)
- 리허설: [`RehearsalPage.tsx`](/Users/onigiriman/workspace/presentation-rehearsal-tool/src/pages/RehearsalPage.tsx)
- 결과: [`ResultPage.tsx`](/Users/onigiriman/workspace/presentation-rehearsal-tool/src/pages/ResultPage.tsx)
- 오디오 저장: [`audioStore.ts`](/Users/onigiriman/workspace/presentation-rehearsal-tool/src/lib/audioStore.ts)

## 오디오 분석 방식

- 리허설 중 마이크 녹음은 브라우저 `MediaRecorder`로 수집합니다.
- 녹음 파일은 브라우저의 `IndexedDB`에 저장합니다.
- 결과 화면에서 OpenAI STT로 전사합니다.
- 전사 결과를 바탕으로 실제 발화 자/분, 필러 표현 수, 대본 대비 발화량을 계산합니다.
- 그 뒤 GPT가 실제 발화 기준 코칭을 추가로 생성합니다.

## 빌드

```bash
npm run build
npm run preview
```

## 주의사항

이 프로젝트는 브라우저에서 OpenAI API를 직접 호출합니다. 즉, `VITE_` 환경변수로 주입된 키는 클라이언트 번들에서 사용됩니다. 개인용/내부용 도구로는 괜찮지만, 공개 서비스로 배포할 구조는 아닙니다.

또한 마이크 녹음 파일은 서버가 아니라 현재 브라우저의 `IndexedDB`에 저장됩니다. 브라우저 데이터를 지우면 함께 사라질 수 있습니다.

외부 배포가 필요하면 OpenAI 호출을 서버로 옮기고, 브라우저에는 서버 API만 노출하는 방식으로 바꾸는 것이 맞습니다.

## 한 줄 요약

발표를 더 잘하게 해주는 앱이라기보다, 발표가 이상하게 흘러갈 가능성을 미리 줄여주는 앱입니다.
