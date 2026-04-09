import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Clock3, FileText, Play, Sparkles, Volume2 } from "lucide-react";
import {
  loadAISettings,
  synthesizeSpeech,
} from "../lib/ai";
import {
  getStoredBoolean,
  splitSentences,
  STORAGE_KEYS,
} from "../lib/rehearsal";

const SAMPLE_SCRIPT = `안녕하세요. 오늘 발표를 맡은 김철수입니다.

오늘 제가 말씀드릴 내용은 세 가지입니다.

첫째, 현재 프로젝트의 진행 상황을 공유드리고,
둘째, 개선 방향에 대해 말씀드리며,
셋째, 향후 일정에 대해 설명드리겠습니다.

먼저 프로젝트 진행 상황입니다.
지난 한 달 동안 저희 팀은 사용자 경험 개선을 위해 많은 노력을 기울였습니다.

구체적으로는 세 가지 핵심 기능을 개발했습니다.
첫 번째는 빠른 검색 기능이고, 두 번째는 개인화된 추천 시스템이며, 세 번째는 간편한 결제 프로세스입니다.

이제 개선 방향에 대해 말씀드리겠습니다.
사용자 피드백을 분석한 결과, 몇 가지 개선이 필요한 부분을 발견했습니다.

마지막으로 향후 일정입니다.
다음 달까지 베타 테스트를 완료하고, 2개월 후 정식 출시를 목표로 하고 있습니다.

이상으로 발표를 마치겠습니다. 감사합니다.`;

const PRESENTATION_TYPES = [
  "회사 발표",
  "면접 자기소개",
  "세미나 발표",
  "학교 발표",
  "강의",
  "기타",
];

export default function HomePage() {
  const navigate = useNavigate();
  const [script, setScript] = useState("");
  const [targetMinutes, setTargetMinutes] = useState(5);
  const [presentationType, setPresentationType] = useState(
    PRESENTATION_TYPES[0],
  );
  const [silenceDetectionMode, setSilenceDetectionMode] = useState(false);
  const [isGeneratingPreview, setIsGeneratingPreview] = useState(false);
  const [previewAudioUrl, setPreviewAudioUrl] = useState<string | null>(null);
  const [aiError, setAiError] = useState("");
  const aiSettings = useMemo(() => loadAISettings(), []);

  useEffect(() => {
    const savedScript = window.localStorage.getItem(STORAGE_KEYS.script);
    const savedTargetMinutes = window.localStorage.getItem(
      STORAGE_KEYS.targetMinutes,
    );
    const savedPresentationType = window.localStorage.getItem(
      STORAGE_KEYS.presentationType,
    );
    if (savedScript) {
      setScript(savedScript);
    }

    if (savedTargetMinutes) {
      const parsed = Number.parseInt(savedTargetMinutes, 10);
      if (Number.isFinite(parsed)) {
        setTargetMinutes(parsed);
      }
    }

    if (savedPresentationType) {
      setPresentationType(savedPresentationType);
    }

    setSilenceDetectionMode(
      getStoredBoolean(STORAGE_KEYS.silenceDetectionMode, false),
    );
  }, []);

  useEffect(() => {
    return () => {
      if (previewAudioUrl) {
        URL.revokeObjectURL(previewAudioUrl);
      }
    };
  }, [previewAudioUrl]);

  const estimatedMinutes = useMemo(() => {
    const characters = script.trim().length;
    return Math.max(1, Math.ceil(characters / 400));
  }, [script]);

  const previewText = useMemo(() => {
    const sentences = splitSentences(script.trim());
    if (sentences.length > 0) {
      return sentences.slice(0, 3).join(" ");
    }

    return script.trim().slice(0, 240);
  }, [script]);

  function handleStart() {
    if (!script.trim()) {
      window.alert("대본을 입력해주세요.");
      return;
    }

    window.localStorage.setItem(STORAGE_KEYS.script, script);
    window.localStorage.setItem(
      STORAGE_KEYS.targetMinutes,
      targetMinutes.toString(),
    );
    window.localStorage.setItem(
      STORAGE_KEYS.presentationType,
      presentationType,
    );
    window.localStorage.setItem(
      STORAGE_KEYS.silenceDetectionMode,
      String(silenceDetectionMode),
    );

    navigate("/rehearsal");
  }

  async function handlePreviewSpeech() {
    if (!previewText) {
      setAiError("미리듣기할 대본이 없습니다.");
      return;
    }

    setAiError("");
    setIsGeneratingPreview(true);

    try {
      const blob = await synthesizeSpeech(
        aiSettings,
        previewText,
        {
          instructions:
            "Read this Korean presentation rehearsal excerpt in a calm, confident, natural presenter voice. Keep pronunciation clean and pacing moderate.",
        },
      );

      if (previewAudioUrl) {
        URL.revokeObjectURL(previewAudioUrl);
      }

      setPreviewAudioUrl(URL.createObjectURL(blob));
    } catch (error) {
      setAiError(
        error instanceof Error ? error.message : "TTS 미리듣기에 실패했습니다.",
      );
    } finally {
      setIsGeneratingPreview(false);
    }
  }

  return (
    <main className="page-shell">
      <section className="hero-card">
        <div className="hero-heading">
          <div className="hero-badge">
            <FileText size={18} />
            발표 리허설
          </div>
          <h1>발표 전에 읽어보고, 시간과 흐름을 먼저 점검하세요.</h1>
          <p>
            대본을 붙여넣고 리허설을 시작하면 문장 단위 진행, 발표 시간,
            속도 피드백까지 한 번에 확인할 수 있습니다.
          </p>
        </div>

        <div className="panel">
          <div className="panel-header">
            <label htmlFor="script">대본 입력</label>
            <button
              className="text-button"
              type="button"
              onClick={() => setScript(SAMPLE_SCRIPT)}
            >
              샘플 대본 불러오기
            </button>
          </div>
          <textarea
            id="script"
            className="script-input"
            value={script}
            onChange={(event) => setScript(event.target.value)}
            placeholder="발표 대본을 여기에 붙여넣어주세요."
          />

          <div className="stats-row">
            <span>{script.length.toLocaleString()}자</span>
            <span>예상 시간 약 {estimatedMinutes}분</span>
          </div>

          <div className="settings-grid">
            <div className="field-block">
              <label htmlFor="target-minutes">
                <Clock3 size={16} />
                목표 발표 시간
              </label>
              <div className="inline-field">
                <input
                  id="target-minutes"
                  type="number"
                  min="1"
                  max="60"
                  value={targetMinutes}
                  onChange={(event) =>
                    setTargetMinutes(
                      Math.min(
                        60,
                        Math.max(
                          1,
                          Number.parseInt(event.target.value || "5", 10) || 5,
                        ),
                      ),
                    )
                  }
                />
                <span>분</span>
              </div>
            </div>

            <div className="field-block">
              <label htmlFor="presentation-type">발표 유형</label>
              <select
                id="presentation-type"
                value={presentationType}
                onChange={(event) => setPresentationType(event.target.value)}
              >
                {PRESENTATION_TYPES.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </div>

            <div className="field-block">
              <label htmlFor="silence-detection-mode">무음 감지 모드</label>
              <button
                id="silence-detection-mode"
                className={`toggle-button ${
                  silenceDetectionMode ? "toggle-button-on" : ""
                }`}
                type="button"
                aria-pressed={silenceDetectionMode}
                onClick={() => setSilenceDetectionMode((previous) => !previous)}
              >
                <span className="toggle-track">
                  <span className="toggle-thumb" />
                </span>
                <span>{silenceDetectionMode ? "켜짐" : "꺼짐"}</span>
              </button>
              <p className="helper-note">
                켜면 긴 무음 구간을 따로 기록해서 결과 화면에 보여줍니다.
              </p>
            </div>
          </div>

          <button
            className="primary-button large"
            type="button"
            onClick={handleStart}
          >
            <Play size={18} />
            리허설 시작
          </button>
        </div>
      </section>

      <section className="panel ai-panel">
        <div className="panel-header">
          <div className="field-title">
            <Sparkles size={16} />
            OpenAI 연동
          </div>
        </div>

        <div className="settings-grid">
          <div className="field-block">
            <label>GPT API Key</label>
            <div className="config-chip">
              {aiSettings.analysisApiKey ? "설정됨" : "미설정"}
            </div>
          </div>
          <div className="field-block">
            <label>GPT 분석 모델</label>
            <div className="config-chip">{aiSettings.analysisModel}</div>
          </div>
          <div className="field-block">
            <label>TTS API Key</label>
            <div className="config-chip">
              {aiSettings.ttsApiKey ? "설정됨" : "미설정"}
            </div>
          </div>
          <div className="field-block">
            <label>TTS Voice</label>
            <div className="config-chip">{aiSettings.ttsVoice}</div>
          </div>
          <div className="field-block">
            <label>AI 음성 미리듣기</label>
            <div className="ai-actions">
              <button
                className="secondary-button"
                type="button"
                onClick={handlePreviewSpeech}
                disabled={isGeneratingPreview || !previewText}
              >
                <Volume2 size={18} />
                {isGeneratingPreview ? "생성 중..." : "앞부분 미리듣기"}
              </button>
            </div>
          </div>
        </div>

        {aiError && <p className="error-text">{aiError}</p>}

        {previewAudioUrl && (
          <div className="audio-panel">
            <span className="helper-note">AI 생성 음성 미리듣기</span>
            <audio controls src={previewAudioUrl} />
          </div>
        )}
      </section>

      <section className="tips-card">
        <h2>리허설 팁</h2>
        <ul>
          <li>실제 발표처럼 소리 내어 읽어보세요.</li>
          <li>중요한 문장 앞뒤로 짧은 호흡을 두면 전달력이 좋아집니다.</li>
          <li>목표 시간을 먼저 정하면 문장 길이를 더 정확히 줄일 수 있습니다.</li>
          <li>대본은 문단보다 문장 단위로 끊어 읽는 편이 자연스럽습니다.</li>
        </ul>
      </section>
    </main>
  );
}
