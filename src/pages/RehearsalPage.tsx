import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  Mic,
  MicOff,
  Pause,
  Play,
  Square,
  Volume2,
} from "lucide-react";
import { loadAISettings, synthesizeSpeech } from "../lib/ai";
import { saveRecordingBlob } from "../lib/audioStore";
import {
  formatClock,
  getLongestSilenceMs,
  getStoredBoolean,
  getStoredNumber,
  RehearsalResults,
  saveResults,
  SilenceSegment,
  splitSentences,
  STORAGE_KEYS,
} from "../lib/rehearsal";

export default function RehearsalPage() {
  const navigate = useNavigate();
  const [script, setScript] = useState("");
  const [presentationType, setPresentationType] = useState("회사 발표");
  const [targetMinutes, setTargetMinutes] = useState(5);
  const [sentences, setSentences] = useState<string[]>([]);
  const [currentSentenceIndex, setCurrentSentenceIndex] = useState(0);
  const [silenceDetectionModeEnabled, setSilenceDetectionModeEnabled] =
    useState(false);
  const [isRunning, setIsRunning] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [elapsedMilliseconds, setElapsedMilliseconds] = useState(0);
  const [pauseTimes, setPauseTimes] = useState<number[]>([]);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSupported, setRecordingSupported] = useState(true);
  const [isGeneratingSpeech, setIsGeneratingSpeech] = useState(false);
  const [speechUrl, setSpeechUrl] = useState<string | null>(null);
  const [speechError, setSpeechError] = useState("");
  const timerRef = useRef<number | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const currentSentenceRef = useRef<HTMLDivElement | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordingMimeTypeRef = useRef("audio/webm");
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const audioSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const silenceCheckIntervalRef = useRef<number | null>(null);
  const currentSilenceStartedAtRef = useRef<number | null>(null);
  const silenceSegmentsRef = useRef<SilenceSegment[]>([]);
  const elapsedMillisecondsRef = useRef(0);
  const isPausedRef = useRef(false);

  useEffect(() => {
    const savedScript = window.localStorage.getItem(STORAGE_KEYS.script) ?? "";

    if (!savedScript) {
      navigate("/");
      return;
    }

    setScript(savedScript);
    setTargetMinutes(getStoredNumber(STORAGE_KEYS.targetMinutes, 5));
    setPresentationType(
      window.localStorage.getItem(STORAGE_KEYS.presentationType) ?? "회사 발표",
    );
    setSilenceDetectionModeEnabled(
      getStoredBoolean(STORAGE_KEYS.silenceDetectionMode, false),
    );
    setSentences(splitSentences(savedScript));

    if (
      typeof window.MediaRecorder === "undefined" ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      setRecordingSupported(false);
    }
  }, [navigate]);

  useEffect(() => {
    elapsedMillisecondsRef.current = elapsedMilliseconds;
  }, [elapsedMilliseconds]);

  useEffect(() => {
    isPausedRef.current = isPaused;
  }, [isPaused]);

  useEffect(() => {
    if (currentSentenceRef.current) {
      currentSentenceRef.current.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
    }
  }, [currentSentenceIndex]);

  useEffect(() => {
    if (!isRunning || isPaused) {
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
      return;
    }

    timerRef.current = window.setInterval(() => {
      setElapsedMilliseconds((previous) => previous + 100);
    }, 100);

    return () => {
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [isPaused, isRunning]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
      }
      stopSilenceMonitoring();
      void stopRecording({ persist: false });
      if (speechUrl) {
        URL.revokeObjectURL(speechUrl);
      }
    };
  }, [speechUrl]);

  async function startRecording() {
    if (!recordingSupported) {
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredMimeType = [
        "audio/webm;codecs=opus",
        "audio/webm",
        "audio/mp4",
      ].find((mimeType) => window.MediaRecorder.isTypeSupported?.(mimeType));
      const recorder = preferredMimeType
        ? new window.MediaRecorder(stream, { mimeType: preferredMimeType })
        : new window.MediaRecorder(stream);

      audioChunksRef.current = [];
      recordingMimeTypeRef.current = recorder.mimeType || preferredMimeType || "audio/webm";
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };
      recorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
      if (silenceDetectionModeEnabled) {
        await startSilenceMonitoring(stream);
      }
    } catch {
      setRecordingSupported(false);
      window.alert("마이크 권한을 얻지 못해 녹음 없이 진행합니다.");
    }
  }

  async function startSilenceMonitoring(stream: MediaStream) {
    stopSilenceMonitoring();

    const audioContext = new window.AudioContext();
    const analyser = audioContext.createAnalyser();
    analyser.fftSize = 2048;
    const source = audioContext.createMediaStreamSource(stream);
    source.connect(analyser);

    audioContextRef.current = audioContext;
    analyserRef.current = analyser;
    audioSourceRef.current = source;
    silenceSegmentsRef.current = [];
    currentSilenceStartedAtRef.current = null;

    const data = new Uint8Array(analyser.fftSize);
    const silenceThreshold = 0.018;
    const minimumSilenceDurationMs = 1200;

    silenceCheckIntervalRef.current = window.setInterval(() => {
      if (isPausedRef.current) {
        finalizeCurrentSilence();
        return;
      }

      analyser.getByteTimeDomainData(data);
      let sum = 0;

      for (const value of data) {
        const normalized = value / 128 - 1;
        sum += normalized * normalized;
      }

      const rms = Math.sqrt(sum / data.length);
      const currentTime = elapsedMillisecondsRef.current;

      if (rms < silenceThreshold) {
        if (currentSilenceStartedAtRef.current === null) {
          currentSilenceStartedAtRef.current = currentTime;
        }
        return;
      }

      const silenceStartedAt = currentSilenceStartedAtRef.current;
      if (silenceStartedAt === null) {
        return;
      }

      const durationMs = currentTime - silenceStartedAt;
      if (durationMs >= minimumSilenceDurationMs) {
        silenceSegmentsRef.current.push({
          startMs: silenceStartedAt,
          endMs: currentTime,
          durationMs,
        });
      }
      currentSilenceStartedAtRef.current = null;
    }, 200);
  }

  function finalizeCurrentSilence() {
    const silenceStartedAt = currentSilenceStartedAtRef.current;
    if (silenceStartedAt === null) {
      return;
    }

    const currentTime = elapsedMillisecondsRef.current;
    const durationMs = currentTime - silenceStartedAt;
    if (durationMs >= 1200) {
      silenceSegmentsRef.current.push({
        startMs: silenceStartedAt,
        endMs: currentTime,
        durationMs,
      });
    }

    currentSilenceStartedAtRef.current = null;
  }

  function stopSilenceMonitoring() {
    finalizeCurrentSilence();

    if (silenceCheckIntervalRef.current !== null) {
      window.clearInterval(silenceCheckIntervalRef.current);
      silenceCheckIntervalRef.current = null;
    }

    audioSourceRef.current?.disconnect();
    analyserRef.current?.disconnect();
    audioSourceRef.current = null;
    analyserRef.current = null;

    if (audioContextRef.current) {
      void audioContextRef.current.close();
      audioContextRef.current = null;
    }
  }

  async function stopRecording(options?: { persist?: boolean }) {
    const recorder = recorderRef.current;
    if (!recorder) {
      return null;
    }

    const persist = options?.persist ?? true;
    const stream = recorder.stream;
    stopSilenceMonitoring();

    const finalize = async () => {
      stream.getTracks().forEach((track) => track.stop());
      recorderRef.current = null;
      setIsRecording(false);

      const audioBlob = new Blob(audioChunksRef.current, {
        type: recordingMimeTypeRef.current || recorder.mimeType || "audio/webm",
      });

      audioChunksRef.current = [];

      if (!persist || audioBlob.size === 0) {
        return null;
      }

      const audioBlobId = `rehearsal-${Date.now()}`;
      await saveRecordingBlob(audioBlobId, audioBlob);

      return {
        audioBlobId,
        audioMimeType: audioBlob.type || "audio/webm",
        audioByteLength: audioBlob.size,
        audioDurationSeconds: Math.max(1, Math.round(elapsedMilliseconds / 1000)),
      };
    };

    if (recorder.state === "inactive") {
      return finalize();
    }

    return new Promise<{
      audioBlobId: string;
      audioMimeType: string;
      audioByteLength: number;
      audioDurationSeconds: number;
    } | null>((resolve, reject) => {
      recorder.addEventListener(
        "stop",
        () => {
          void finalize().then(resolve).catch(reject);
        },
        { once: true },
      );
      recorder.stop();
    });
  }

  async function handleStart() {
    setIsRunning(true);
    setIsPaused(false);
    await startRecording();
  }

  function handlePauseToggle() {
    if (isPaused) {
      setIsPaused(false);
      return;
    }

    setPauseTimes((previous) => [...previous, elapsedMilliseconds]);
    setIsPaused(true);
  }

  async function handleFinish() {
    const recordingMeta = await stopRecording({ persist: true });

    const results: RehearsalResults = {
      script,
      targetMinutes,
      actualMinutes: elapsedMilliseconds / 60000,
      presentationType,
      sentences,
      pauseTimes,
      completedAt: new Date().toISOString(),
      silenceDetectionModeEnabled,
      silenceSegments: silenceSegmentsRef.current,
      silenceSegmentCount: silenceSegmentsRef.current.length,
      longestSilenceMs: getLongestSilenceMs(silenceSegmentsRef.current),
      audioBlobId: recordingMeta?.audioBlobId,
      audioMimeType: recordingMeta?.audioMimeType,
      audioByteLength: recordingMeta?.audioByteLength,
      audioDurationSeconds: recordingMeta?.audioDurationSeconds,
    };

    saveResults(results);
    navigate("/result");
  }

  function handleExit() {
    if (isRunning) {
      const confirmed = window.confirm(
        "리허설을 종료하시겠습니까? 진행 중인 기록은 저장되지 않습니다.",
      );

      if (!confirmed) {
        return;
      }
    }

    void stopRecording({ persist: false });
    navigate("/");
  }

  async function handleSpeakCurrentSentence() {
    if (!currentSentence) {
      return;
    }

    setSpeechError("");
    setIsGeneratingSpeech(true);

    try {
      const blob = await synthesizeSpeech(loadAISettings(), currentSentence, {
        instructions:
          "Read this Korean presentation sentence clearly, like a confident presenter rehearsing. Keep a natural pause at punctuation.",
      });

      if (speechUrl) {
        URL.revokeObjectURL(speechUrl);
      }

      setSpeechUrl(URL.createObjectURL(blob));
    } catch (error) {
      setSpeechError(
        error instanceof Error ? error.message : "현재 문장 TTS 생성에 실패했습니다.",
      );
    } finally {
      setIsGeneratingSpeech(false);
    }
  }

  const progress = sentences.length
    ? ((currentSentenceIndex + 1) / sentences.length) * 100
    : 0;
  const targetMilliseconds = targetMinutes * 60 * 1000;
  const isOverTime = elapsedMilliseconds > targetMilliseconds;
  const currentSentence = sentences[currentSentenceIndex];
  const nextSentence = sentences[currentSentenceIndex + 1];
  const secondNextSentence = sentences[currentSentenceIndex + 2];

  return (
    <main className="page-shell">
      <section className="sticky-header">
        <button className="ghost-button" type="button" onClick={handleExit}>
          <ArrowLeft size={18} />
          나가기
        </button>
        <div>
          <strong>리허설 진행 중</strong>
          <p>{presentationType}</p>
        </div>
      </section>

      <section className="panel">
        <div className="progress-header">
          <div>
            <span className="eyebrow">진행률</span>
            <strong>{Math.round(progress)}%</strong>
            <span className="muted">
              {sentences.length > 0
                ? `${currentSentenceIndex + 1} / ${sentences.length}`
                : "대본 준비 중"}
            </span>
          </div>
          <div className="timer-block">
            <strong className={isOverTime ? "danger-text" : undefined}>
              {formatClock(elapsedMilliseconds)} / {formatClock(targetMilliseconds)}
            </strong>
            {isOverTime && <span>목표 시간 초과</span>}
          </div>
        </div>
        <div className="progress-bar">
          <div style={{ width: `${progress}%` }} />
        </div>
      </section>

      <section className="panel reading-panel">
        <div className="reading-label">현재 문장</div>
        <div ref={currentSentenceRef} className="current-sentence">
          {currentSentence ?? "대본을 불러오는 중입니다."}
        </div>

        {(nextSentence || secondNextSentence) && (
          <div className="next-sentences">
            <div className="reading-label">다음 문장</div>
            {nextSentence && <p>{nextSentence}</p>}
            {secondNextSentence && <p className="secondary-line">{secondNextSentence}</p>}
          </div>
        )}
      </section>

      <section className="panel">
        <div className="recording-state">
          {isRecording ? (
            <>
              <Mic size={18} />
              녹음 중
            </>
          ) : (
            <>
              <MicOff size={18} />
              {recordingSupported ? "녹음 대기" : "녹음 미지원"}
            </>
          )}
        </div>

        {silenceDetectionModeEnabled && (
          <p className="helper-note">
            무음 감지 모드가 켜져 있습니다. 긴 침묵 구간을 결과에 따로 기록합니다.
          </p>
        )}

        <div className="ai-actions rehearsal-actions">
          <button
            className="secondary-button"
            type="button"
            onClick={handleSpeakCurrentSentence}
            disabled={isGeneratingSpeech || !currentSentence}
          >
            <Volume2 size={18} />
            {isGeneratingSpeech ? "음성 생성 중..." : "현재 문장 듣기"}
          </button>
        </div>

        {speechError && <p className="error-text">{speechError}</p>}

        {speechUrl && (
          <div className="audio-panel">
            <span className="helper-note">AI 생성 음성</span>
            <audio controls src={speechUrl} />
          </div>
        )}

        <div className="control-row">
          {!isRunning ? (
            <button className="primary-button large" type="button" onClick={handleStart}>
              <Play size={18} />
              시작하기
            </button>
          ) : (
            <>
              <button
                className="secondary-button"
                type="button"
                disabled={currentSentenceIndex === 0}
                onClick={() =>
                  setCurrentSentenceIndex((previous) => Math.max(0, previous - 1))
                }
              >
                이전
              </button>
              <button
                className={isPaused ? "success-button" : "warning-button"}
                type="button"
                onClick={handlePauseToggle}
              >
                {isPaused ? <Play size={18} /> : <Pause size={18} />}
                {isPaused ? "재개" : "일시정지"}
              </button>
              <button
                className="secondary-button"
                type="button"
                disabled={currentSentenceIndex >= sentences.length - 1}
                onClick={() =>
                  setCurrentSentenceIndex((previous) =>
                    Math.min(sentences.length - 1, previous + 1),
                  )
                }
              >
                다음
              </button>
              <button className="dark-button" type="button" onClick={handleFinish}>
                <Square size={18} />
                종료하고 분석
              </button>
            </>
          )}
        </div>

        {!isRunning && (
          <p className="helper-text">
            시작하기를 누르면 타이머가 움직이고, 지원되는 브라우저에서는 녹음도
            함께 시작됩니다.
          </p>
        )}
      </section>
    </main>
  );
}
