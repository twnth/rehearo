export const STORAGE_KEYS = {
  script: "rehearsal_script",
  targetMinutes: "rehearsal_target_minutes",
  presentationType: "rehearsal_type",
  results: "rehearsal_results",
} as const;

export interface RehearsalResults {
  script: string;
  targetMinutes: number;
  actualMinutes: number;
  presentationType: string;
  sentences: string[];
  pauseTimes: number[];
  completedAt: string;
  audioBlobId?: string;
  audioMimeType?: string;
  audioByteLength?: number;
  audioDurationSeconds?: number;
  transcript?: string;
  transcriptCharsPerMinute?: number;
  fillerCount?: number;
  scriptCoveragePercent?: number;
  transcribedAt?: string;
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
