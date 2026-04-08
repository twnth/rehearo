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
