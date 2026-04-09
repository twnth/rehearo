import OpenAI from "openai";
import { zodTextFormat } from "openai/helpers/zod";
import { z } from "zod";

export const DEFAULT_ANALYSIS_MODEL = "gpt-5.2";
export const DEFAULT_TTS_VOICE = "marin";
export const TTS_MODEL = "gpt-4o-mini-tts";
export const TRANSCRIBE_MODEL = "gpt-4o-mini-transcribe";

export const TTS_VOICES = [
  "alloy",
  "ash",
  "ballad",
  "coral",
  "echo",
  "fable",
  "nova",
  "onyx",
  "sage",
  "shimmer",
  "verse",
  "marin",
  "cedar",
] as const;

export interface AISettings {
  analysisApiKey: string;
  ttsApiKey: string;
  analysisModel: string;
  ttsVoice: string;
}

export interface AnalysisInput {
  script: string;
  presentationType: string;
  targetMinutes: number;
  actualMinutes: number;
  charsPerMinute: number;
  pauseTimes: number[];
  longSentences: string[];
  awkwardSentences: string[];
}

export interface SpeechAnalysisInput {
  script: string;
  presentationType: string;
  targetMinutes: number;
  actualMinutes: number;
  pauseTimes: number[];
  transcript: string;
  transcriptCharsPerMinute: number;
  fillerCount: number;
  scriptCoveragePercent: number;
}

const sentenceRewriteSchema = z.object({
  original: z.string(),
  suggestion: z.string(),
  reason: z.string(),
});

const aiAnalysisSchema = z.object({
  overallVerdict: z.string(),
  timeFeedback: z.string(),
  paceFeedback: z.string(),
  strengths: z.array(z.string()).min(2).max(4),
  risks: z.array(z.string()).min(2).max(4),
  nextRunFocus: z.array(z.string()).min(2).max(4),
  rewrites: z.array(sentenceRewriteSchema).max(3),
  polishedOpening: z.string(),
  polishedClosing: z.string(),
});

const speechAnalysisSchema = z.object({
  deliverySummary: z.string(),
  pacingFeedback: z.string(),
  fillerFeedback: z.string(),
  scriptAlignmentFeedback: z.string(),
  strengths: z.array(z.string()).min(2).max(4),
  risks: z.array(z.string()).min(2).max(4),
  nextRunFocus: z.array(z.string()).min(2).max(4),
});

export type AIAnalysis = z.infer<typeof aiAnalysisSchema>;
export type SpeechAnalysis = z.infer<typeof speechAnalysisSchema>;

function createClient(apiKey: string) {
  return new OpenAI({
    apiKey,
    dangerouslyAllowBrowser: true,
  });
}

export function loadAISettings(): AISettings {
  const sharedApiKey = import.meta.env.VITE_OPENAI_API_KEY ?? "";
  const analysisApiKey =
    import.meta.env.VITE_OPENAI_GPT_API_KEY ?? sharedApiKey;
  const ttsApiKey = import.meta.env.VITE_OPENAI_TTS_API_KEY ?? sharedApiKey;

  return {
    analysisApiKey,
    ttsApiKey,
    analysisModel: DEFAULT_ANALYSIS_MODEL,
    ttsVoice: DEFAULT_TTS_VOICE,
  };
}

export function ensureApiKey(apiKey: string) {
  if (!apiKey.trim()) {
    throw new Error("`.env.local`에 OpenAI API 키를 설정해주세요.");
  }
}

export async function analyzeRehearsalWithAI(
  settings: AISettings,
  input: AnalysisInput,
) {
  ensureApiKey(settings.analysisApiKey);

  const client = createClient(settings.analysisApiKey);
  const pauseMomentsInSeconds = input.pauseTimes.map((time) =>
    Math.round(time / 1000),
  );

  const response = await client.responses.parse({
    model: settings.analysisModel || DEFAULT_ANALYSIS_MODEL,
    input: [
      {
        role: "system",
        content: [
          {
            type: "input_text",
            text:
              "당신은 한국어 발표 코치입니다. 사용자의 대본과 리허설 기록을 보고, 실전 발표를 더 잘하게 만드는 피드백만 간결하게 제시하세요. 과장된 칭찬은 줄이고 구체적인 개선점과 바로 쓸 수 있는 문장 수정을 우선하세요.",
          },
        ],
      },
      {
        role: "user",
        content: [
          {
            type: "input_text",
            text: JSON.stringify(
              {
                actualMinutes: Number(input.actualMinutes.toFixed(2)),
                awkwardSentences: input.awkwardSentences.slice(0, 5),
                charsPerMinute: input.charsPerMinute,
                longSentences: input.longSentences.slice(0, 5),
                pauseCount: input.pauseTimes.length,
                pauseMomentsInSeconds,
                presentationType: input.presentationType,
                script: input.script,
                targetMinutes: input.targetMinutes,
              },
              null,
              2,
            ),
          },
        ],
      },
    ],
    text: {
      format: zodTextFormat(aiAnalysisSchema, "rehearsal_analysis"),
    },
  });

  return response.output_parsed;
}

export async function synthesizeSpeech(
  settings: AISettings,
  text: string,
  options?: {
    instructions?: string;
  },
) {
  ensureApiKey(settings.ttsApiKey);

  const client = createClient(settings.ttsApiKey);
  const response = await client.audio.speech.create({
    model: TTS_MODEL,
    voice: (settings.ttsVoice || DEFAULT_TTS_VOICE) as
      | (typeof TTS_VOICES)[number]
      | string,
    input: text,
    instructions:
      options?.instructions ??
      "Speak clearly and naturally for a Korean presentation rehearsal. Keep the pace measured, confident, and easy to follow.",
    response_format: "mp3",
  });

  const arrayBuffer = await response.arrayBuffer();
  return new Blob([arrayBuffer], { type: "audio/mpeg" });
}

export async function transcribeRecordedAudio(
  settings: AISettings,
  blob: Blob,
  options?: {
    language?: string;
    prompt?: string;
  },
) {
  ensureApiKey(settings.analysisApiKey);

  const client = createClient(settings.analysisApiKey);
  const audioFile = new File([blob], "rehearsal-audio.webm", {
    type: blob.type || "audio/webm",
  });

  const response = await client.audio.transcriptions.create({
    file: audioFile,
    model: TRANSCRIBE_MODEL,
    language: options?.language ?? "ko",
    prompt: options?.prompt,
  });

  return response.text;
}

export async function analyzeRecordedSpeechWithAI(
  settings: AISettings,
  input: SpeechAnalysisInput,
) {
  ensureApiKey(settings.analysisApiKey);

  const client = createClient(settings.analysisApiKey);

  const response = await client.responses.parse({
    model: settings.analysisModel || DEFAULT_ANALYSIS_MODEL,
    input: [
      {
        role: "system",
        content: [
          {
            type: "input_text",
            text:
              "당신은 한국어 발표 코치입니다. 사용자의 실제 발화 전사와 원래 대본을 비교해서 전달력, 속도, 필러 표현, 대본 이탈 정도를 평가하세요. 추상적인 격려보다 바로 다음 리허설에서 고칠 수 있는 실전형 피드백을 우선하세요.",
          },
        ],
      },
      {
        role: "user",
        content: [
          {
            type: "input_text",
            text: JSON.stringify(
              {
                actualMinutes: Number(input.actualMinutes.toFixed(2)),
                fillerCount: input.fillerCount,
                pauseCount: input.pauseTimes.length,
                presentationType: input.presentationType,
                script: input.script,
                scriptCoveragePercent: input.scriptCoveragePercent,
                targetMinutes: input.targetMinutes,
                transcript: input.transcript,
                transcriptCharsPerMinute: input.transcriptCharsPerMinute,
              },
              null,
              2,
            ),
          },
        ],
      },
    ],
    text: {
      format: zodTextFormat(speechAnalysisSchema, "speech_analysis"),
    },
  });

  return response.output_parsed;
}
