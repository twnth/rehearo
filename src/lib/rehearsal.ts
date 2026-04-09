export const STORAGE_KEYS = {
  script: "rehearsal_script",
  targetMinutes: "rehearsal_target_minutes",
  presentationType: "rehearsal_type",
  silenceDetectionMode: "rehearsal_silence_detection_mode",
  results: "rehearsal_results",
} as const;

export interface SilenceSegment {
  startMs: number;
  endMs: number;
  durationMs: number;
}

export interface RehearsalResults {
  script: string;
  targetMinutes: number;
  actualMinutes: number;
  presentationType: string;
  sentences: string[];
  pauseTimes: number[];
  completedAt: string;
  silenceDetectionModeEnabled?: boolean;
  silenceSegments?: SilenceSegment[];
  silenceSegmentCount?: number;
  longestSilenceMs?: number;
  audioBlobId?: string;
  audioMimeType?: string;
  audioByteLength?: number;
  audioDurationSeconds?: number;
  transcript?: string;
  transcriptCharsPerMinute?: number;
  fillerCount?: number;
  scriptCoveragePercent?: number;
  transcribedAt?: string;
  transcriptQualityScore?: number;
  transcriptWarning?: string;
  transcriptRetried?: boolean;
}

export function splitSentences(script: string) {
  return script
    .split(/([.?!]\s+|\n+)/)
    .filter((entry) => entry.trim())
    .reduce<string[]>((acc, current, index, array) => {
      if (index % 2 === 0) {
        const sentence = current + (array[index + 1] ?? "");
        if (sentence.trim()) {
          acc.push(sentence.trim());
        }
      }

      return acc;
    }, []);
}

export function formatClock(milliseconds: number) {
  const totalSeconds = Math.floor(milliseconds / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;

  return `${minutes.toString().padStart(2, "0")}:${seconds
    .toString()
    .padStart(2, "0")}`;
}

export function getStoredNumber(key: string, fallback: number) {
  const rawValue = window.localStorage.getItem(key);
  const parsedValue = rawValue ? Number.parseInt(rawValue, 10) : NaN;
  return Number.isFinite(parsedValue) ? parsedValue : fallback;
}

export function saveResults(results: RehearsalResults) {
  window.localStorage.setItem(STORAGE_KEYS.results, JSON.stringify(results));
}

export function getStoredBoolean(key: string, fallback: boolean) {
  const rawValue = window.localStorage.getItem(key);
  if (rawValue === null) {
    return fallback;
  }

  return rawValue === "true";
}

export function normalizeForComparison(text: string) {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function countFillerWords(text: string) {
  const matches = text.match(/(음+|어+|그러니까|그니까|약간|뭐랄까|일단|이제)/gu);
  return matches ? matches.length : 0;
}

export function estimateScriptCoveragePercent(script: string, transcript: string) {
  const normalizedScript = normalizeForComparison(script).replace(/\s/g, "");
  const normalizedTranscript = normalizeForComparison(transcript).replace(/\s/g, "");

  if (!normalizedScript.length) {
    return 0;
  }

  return Math.min(
    100,
    Math.round((normalizedTranscript.length / normalizedScript.length) * 100),
  );
}

export interface TranscriptAssessment {
  isSuspicious: boolean;
  score: number;
  reasons: string[];
}

function estimateHangulRatio(text: string) {
  const normalized = text.replace(/\s/g, "");
  if (!normalized.length) {
    return 0;
  }

  const hangulMatches = normalized.match(/[가-힣]/g);
  return (hangulMatches?.length ?? 0) / normalized.length;
}

export function assessTranscriptQuality(
  script: string,
  transcript: string,
  actualMinutes: number,
) {
  const safeMinutes = Math.max(actualMinutes, 1 / 60);
  const transcriptCharsPerMinute = Math.round(transcript.length / safeMinutes);
  const coveragePercent = estimateScriptCoveragePercent(script, transcript);
  const hangulRatio = estimateHangulRatio(transcript);
  const reasons: string[] = [];
  let score = 100;

  if (!transcript.trim()) {
    reasons.push("전사 결과가 비어 있습니다.");
    score -= 100;
  }

  if (transcript.trim().length > 0 && transcript.trim().length < 12) {
    reasons.push("전사 길이가 너무 짧습니다.");
    score -= 35;
  }

  if (coveragePercent < 8) {
    reasons.push("대본 대비 전사량이 너무 적습니다.");
    score -= 35;
  }

  if (transcriptCharsPerMinute < 40) {
    reasons.push("실제 발화량 추정치가 너무 낮습니다.");
    score -= 25;
  }

  if (transcriptCharsPerMinute > 1400) {
    reasons.push("실제 발화량 추정치가 비정상적으로 높습니다.");
    score -= 25;
  }

  if (transcript.trim().length > 0 && hangulRatio < 0.45) {
    reasons.push("한국어 전사 비중이 낮아 보입니다.");
    score -= 20;
  }

  return {
    isSuspicious: reasons.length > 0,
    score: Math.max(0, score),
    reasons,
  } satisfies TranscriptAssessment;
}

export function getLongestSilenceMs(segments: SilenceSegment[]) {
  return segments.reduce((longest, segment) => {
    return Math.max(longest, segment.durationMs);
  }, 0);
}
