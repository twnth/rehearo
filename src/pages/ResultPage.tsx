import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertCircle,
  CheckCircle2,
  Clock3,
  FileText,
  Home,
  Mic,
  RotateCcw,
  Sparkles,
  TrendingUp,
  Zap,
} from "lucide-react";
import {
  AIAnalysis,
  analyzeRehearsalWithAI,
  analyzeRecordedSpeechWithAI,
  loadAISettings,
  SpeechAnalysis,
  transcribeRecordedAudio,
} from "../lib/ai";
import { loadRecordingBlob } from "../lib/audioStore";
import {
  assessTranscriptQuality,
  countFillerWords,
  estimateScriptCoveragePercent,
  RehearsalResults,
  saveResults,
  STORAGE_KEYS,
} from "../lib/rehearsal";

const FORMAL_EXPRESSIONS = [
  "~하는 바입니다",
  "~하고자 합니다",
  "~하는 것입니다",
  "~에 대해 말씀드리고자",
  "~임을 알려드립니다",
  "~하는 바,",
];

const MIN_DURATION_FOR_PACE_ANALYSIS_MINUTES = 10 / 60;

export default function ResultPage() {
  const navigate = useNavigate();
  const [results, setResults] = useState<RehearsalResults | null>(null);
  const [aiAnalysis, setAiAnalysis] = useState<AIAnalysis | null>(null);
  const [speechAnalysis, setSpeechAnalysis] = useState<SpeechAnalysis | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isAudioAnalyzing, setIsAudioAnalyzing] = useState(false);
  const [aiError, setAiError] = useState("");
  const [audioError, setAudioError] = useState("");
  const [audioWarning, setAudioWarning] = useState("");
  const [recordingUrl, setRecordingUrl] = useState<string | null>(null);

  useEffect(() => {
    const rawResults = window.localStorage.getItem(STORAGE_KEYS.results);
    if (!rawResults) {
      navigate("/");
      return;
    }

    setResults(JSON.parse(rawResults) as RehearsalResults);
  }, [navigate]);

  useEffect(() => {
    if (!results?.audioBlobId) {
      return;
    }

    let active = true;
    let nextUrl: string | null = null;

    void loadRecordingBlob(results.audioBlobId)
      .then((blob) => {
        if (!active || !blob) {
          return;
        }

        nextUrl = URL.createObjectURL(blob);
        setRecordingUrl(nextUrl);
      })
      .catch(() => {
        if (active) {
          setRecordingUrl(null);
        }
      });

    return () => {
      active = false;
      if (nextUrl) {
        URL.revokeObjectURL(nextUrl);
      }
    };
  }, [results?.audioBlobId]);

  const analysis = useMemo(() => {
    if (!results) {
      return null;
    }

    const safeActualMinutes = Math.max(results.actualMinutes, 1 / 60);
    const canMeasurePace =
      results.actualMinutes >= MIN_DURATION_FOR_PACE_ANALYSIS_MINUTES;
    const longSentences = results.sentences.filter((sentence) => sentence.length > 100);
    const veryLongSentences = results.sentences.filter(
      (sentence) => sentence.length > 150,
    );
    const awkwardSentences = results.sentences.filter((sentence) =>
      FORMAL_EXPRESSIONS.some((expression) => sentence.includes(expression)),
    );

    const charsPerMinute = canMeasurePace
      ? Math.round(results.script.length / safeActualMinutes)
      : null;
    const idealPace =
      charsPerMinute !== null && charsPerMinute >= 350 && charsPerMinute <= 500;
    const tooFast = charsPerMinute !== null && charsPerMinute > 500;
    const tooSlow = charsPerMinute !== null && charsPerMinute < 350;
    const timeDiff = results.actualMinutes - results.targetMinutes;
    const isOverTime = timeDiff > 0;
    const isUnderTime = timeDiff < -0.5;

    return {
      awkwardSentences,
      canMeasurePace,
      charsPerMinute,
      idealPace,
      isOverTime,
      isUnderTime,
      longSentences,
      timeDiff,
      tooFast,
      tooSlow,
      veryLongSentences,
    };
  }, [results]);

  const aiSettings = useMemo(() => loadAISettings(), []);

  if (!results || !analysis) {
    return (
      <main className="centered-message">
        <p>결과를 불러오는 중입니다.</p>
      </main>
    );
  }

  const currentResults = results;
  const currentAnalysis = analysis;
  const wholeMinutes = Math.floor(currentResults.actualMinutes);
  const seconds = Math.round((currentResults.actualMinutes % 1) * 60);

  async function handleAnalyzeWithAI() {
    setAiError("");
    setIsAnalyzing(true);

    try {
      const nextAnalysis = await analyzeRehearsalWithAI(aiSettings, {
        script: currentResults.script,
        presentationType: currentResults.presentationType,
        targetMinutes: currentResults.targetMinutes,
        actualMinutes: Math.max(currentResults.actualMinutes, 1 / 60),
        charsPerMinute: currentAnalysis.charsPerMinute ?? 0,
        pauseTimes: currentResults.pauseTimes,
        longSentences: currentAnalysis.veryLongSentences,
        awkwardSentences: currentAnalysis.awkwardSentences,
      });

      setAiAnalysis(nextAnalysis);
    } catch (error) {
      setAiError(
        error instanceof Error ? error.message : "AI 분석 실행에 실패했습니다.",
      );
    } finally {
      setIsAnalyzing(false);
    }
  }

  async function handleAnalyzeAudio() {
    if (!currentResults.audioBlobId) {
      setAudioError("이 리허설에는 저장된 마이크 녹음이 없습니다.");
      return;
    }

    setAudioError("");
    setAudioWarning("");
    setIsAudioAnalyzing(true);

    try {
      const blob = await loadRecordingBlob(currentResults.audioBlobId);

      if (!blob) {
        throw new Error("저장된 오디오 파일을 찾지 못했습니다.");
      }

      const firstTranscript = await transcribeRecordedAudio(aiSettings, blob, {
        language: "ko",
        prompt: currentResults.script.slice(0, 1200),
      });

      const firstAssessment = assessTranscriptQuality(
        currentResults.script,
        firstTranscript,
        currentResults.actualMinutes,
      );

      let transcript = firstTranscript;
      let transcriptRetried = false;
      let finalAssessment = firstAssessment;

      if (firstAssessment.isSuspicious) {
        transcriptRetried = true;
        const retryTranscript = await transcribeRecordedAudio(aiSettings, blob, {
          language: "ko",
          prompt: `이 오디오는 한국어 발표 리허설입니다. 불필요한 정리나 요약 없이 실제 들리는 한국어 발화를 그대로 전사하세요. 아래는 참고용 예상 대본 일부입니다.\n${currentResults.script.slice(0, 1600)}`,
        });

        const retryAssessment = assessTranscriptQuality(
          currentResults.script,
          retryTranscript,
          currentResults.actualMinutes,
        );

        if (retryAssessment.score >= firstAssessment.score) {
          transcript = retryTranscript;
          finalAssessment = retryAssessment;
        }
      }

      const transcriptCharsPerMinute =
        currentResults.actualMinutes >= MIN_DURATION_FOR_PACE_ANALYSIS_MINUTES
          ? Math.round(
              transcript.length / Math.max(currentResults.actualMinutes, 1 / 60),
            )
          : 0;
      const fillerCount = countFillerWords(transcript);
      const scriptCoveragePercent = estimateScriptCoveragePercent(
        currentResults.script,
        transcript,
      );

      const updatedResults: RehearsalResults = {
        ...currentResults,
        transcript,
        transcriptCharsPerMinute,
        fillerCount,
        scriptCoveragePercent,
        transcribedAt: new Date().toISOString(),
        transcriptQualityScore: finalAssessment.score,
        transcriptWarning: finalAssessment.isSuspicious
          ? finalAssessment.reasons.join(" ")
          : undefined,
        transcriptRetried,
      };

      saveResults(updatedResults);
      setResults(updatedResults);

      if (finalAssessment.isSuspicious) {
        setAudioWarning(
          `STT 결과가 다소 불안정할 수 있습니다. ${finalAssessment.reasons.join(" ")}`,
        );
      }

      const nextSpeechAnalysis = await analyzeRecordedSpeechWithAI(aiSettings, {
        script: currentResults.script,
        presentationType: currentResults.presentationType,
        targetMinutes: currentResults.targetMinutes,
        actualMinutes: Math.max(currentResults.actualMinutes, 1 / 60),
        pauseTimes: currentResults.pauseTimes,
        transcript,
        transcriptCharsPerMinute,
        fillerCount,
        scriptCoveragePercent,
      });

      setSpeechAnalysis(nextSpeechAnalysis);
    } catch (error) {
      setAudioError(
        error instanceof Error ? error.message : "오디오 분석 실행에 실패했습니다.",
      );
    } finally {
      setIsAudioAnalyzing(false);
    }
  }

  return (
    <main className="page-shell">
      <section className="sticky-header">
        <div>
          <strong>리허설 결과</strong>
          <p>{results.presentationType}</p>
        </div>
        <button className="ghost-button" type="button" onClick={() => navigate("/")}>
          <Home size={18} />
          홈으로
        </button>
      </section>

      <section className="panel summary-panel">
        <span className="eyebrow">총 발표 시간</span>
        <h1>
          {wholeMinutes}분 {seconds}초
        </h1>
        <p>목표 시간 {results.targetMinutes}분</p>

        <div className="summary-badge-row">
          {analysis.isOverTime ? (
            <span className="tone-badge tone-warn">
              <AlertCircle size={16} />
              {Math.abs(Math.round(analysis.timeDiff))}분 초과
            </span>
          ) : analysis.isUnderTime ? (
            <span className="tone-badge tone-info">
              <TrendingUp size={16} />
              {Math.abs(Math.round(analysis.timeDiff))}분 여유
            </span>
          ) : (
            <span className="tone-badge tone-good">
              <CheckCircle2 size={16} />
              목표 시간 달성
            </span>
          )}
        </div>
      </section>

      <section className="metrics-grid">
        <article className="panel metric-card">
          <FileText className="metric-icon warn" size={26} />
          <strong>{analysis.veryLongSentences.length}</strong>
          <span>매우 긴 문장</span>
          <small>150자 이상</small>
        </article>
        <article className="panel metric-card">
          <AlertCircle className="metric-icon info" size={26} />
          <strong>{analysis.awkwardSentences.length}</strong>
          <span>문어체 표현</span>
          <small>수정 추천</small>
        </article>
        <article className="panel metric-card">
          <Zap
            className={`metric-icon ${
              !currentAnalysis.canMeasurePace
                ? "warn"
                : currentAnalysis.idealPace
                  ? "good"
                  : currentAnalysis.tooFast
                    ? "danger"
                    : "warn"
            }`}
            size={26}
          />
          <strong>
            {currentAnalysis.charsPerMinute === null
              ? "-"
              : currentAnalysis.charsPerMinute}
          </strong>
          <span>자/분</span>
          <small>
            {!currentAnalysis.canMeasurePace
              ? "측정 시간 부족"
              : currentAnalysis.idealPace
              ? "적정 속도"
              : currentAnalysis.tooFast
                ? "너무 빠름"
                : "조금 느림"}
          </small>
        </article>
      </section>

      {currentResults.silenceDetectionModeEnabled && (
        <section className="panel feedback-card">
          <h2>
            <Mic size={18} />
            무음 감지 모드
          </h2>
          <div className="metrics-grid compact-grid">
            <article className="panel metric-card compact-metric">
              <strong>{currentResults.silenceSegmentCount ?? 0}</strong>
              <span>긴 무음 구간</span>
            </article>
            <article className="panel metric-card compact-metric">
              <strong>
                {Math.round((currentResults.longestSilenceMs ?? 0) / 100) / 10}초
              </strong>
              <span>가장 긴 무음</span>
            </article>
          </div>
          <p className="helper-text">
            무음 감지 모드는 약 1.2초 이상 이어진 조용한 구간만 기록합니다.
            발표 중 호흡, 멈춤, 생각 정리를 대략적으로 보는 용도입니다.
          </p>
        </section>
      )}

      <section className="feedback-stack">
        <article className="panel feedback-card ai-result-card">
          <div className="panel-header">
            <h2>
              <Mic size={18} />
              오디오 분석
            </h2>
            <button
              className="secondary-button"
              type="button"
              onClick={handleAnalyzeAudio}
              disabled={isAudioAnalyzing || !results.audioBlobId}
            >
              {isAudioAnalyzing ? "전사 및 분석 중..." : "오디오 분석 실행"}
            </button>
          </div>

          {!results.audioBlobId && (
            <p className="helper-text">
              이 결과에는 저장된 마이크 녹음이 없습니다. 새로 리허설을 진행하면서
              마이크 권한을 허용해야 오디오 분석을 할 수 있습니다.
            </p>
          )}

          {recordingUrl && (
            <div className="audio-panel">
              <span className="helper-note">리허설 녹음</span>
              <audio controls src={recordingUrl} />
            </div>
          )}

          {audioError && <p className="error-text">{audioError}</p>}
          {audioWarning && <p className="warning-text">{audioWarning}</p>}

          {results.transcript && (
            <div className="ai-analysis-grid">
              <div className="panel metric-card compact-metric">
                <strong>
                  {currentResults.transcriptCharsPerMinute
                    ? currentResults.transcriptCharsPerMinute
                    : "-"}
                </strong>
                <span>실제 발화 자/분</span>
              </div>
              <div className="panel metric-card compact-metric">
                <strong>{results.fillerCount ?? 0}</strong>
                <span>필러 표현 추정</span>
              </div>
              <div className="panel metric-card compact-metric">
                <strong>{results.scriptCoveragePercent ?? 0}%</strong>
                <span>대본 대비 발화량</span>
              </div>
              <div className="panel metric-card compact-metric">
                <strong>{results.transcriptQualityScore ?? 100}</strong>
                <span>STT 신뢰 점수</span>
              </div>

              <div className="ai-list-block full-span">
                <strong>전사 결과</strong>
                <p className="transcript-block">{results.transcript}</p>
                {results.transcriptWarning && (
                  <small className="warning-text">
                    {results.transcriptRetried
                      ? `재전사 1회 수행. ${results.transcriptWarning}`
                      : results.transcriptWarning}
                  </small>
                )}
              </div>

              {speechAnalysis && (
                <>
                  <div className="sentence-card tone-info-soft">
                    <strong>전달 총평</strong>
                    <p>{speechAnalysis.deliverySummary}</p>
                  </div>
                  <div className="sentence-card tone-warn-soft">
                    <strong>속도 피드백</strong>
                    <p>{speechAnalysis.pacingFeedback}</p>
                  </div>
                  <div className="sentence-card tone-info-soft">
                    <strong>필러 피드백</strong>
                    <p>{speechAnalysis.fillerFeedback}</p>
                  </div>
                  <div className="sentence-card tone-warn-soft">
                    <strong>대본 일치도</strong>
                    <p>{speechAnalysis.scriptAlignmentFeedback}</p>
                  </div>

                  <div className="ai-list-block">
                    <strong>잘한 점</strong>
                    <ul>
                      {speechAnalysis.strengths.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  </div>

                  <div className="ai-list-block">
                    <strong>위험 요소</strong>
                    <ul>
                      {speechAnalysis.risks.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  </div>

                  <div className="ai-list-block full-span">
                    <strong>다음 리허설에서 집중할 점</strong>
                    <ul>
                      {speechAnalysis.nextRunFocus.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  </div>
                </>
              )}
            </div>
          )}
        </article>

        <article className="panel feedback-card ai-result-card">
          <div className="panel-header">
            <h2>
              <Sparkles size={18} />
              GPT 분석
            </h2>
            <button
              className="secondary-button"
              type="button"
              onClick={handleAnalyzeWithAI}
              disabled={isAnalyzing}
            >
              {isAnalyzing ? "분석 중..." : "AI 분석 실행"}
            </button>
          </div>

          {!aiSettings.analysisApiKey && (
            <p className="helper-text">
              OpenAI API 키가 없습니다. [`.env.local`](/Users/onigiriman/workspace/presentation-rehearsal-tool/.env.local)
              에 키를 넣은 뒤 다시 실행하세요.
            </p>
          )}

          {aiError && <p className="error-text">{aiError}</p>}

          {aiAnalysis && (
            <div className="ai-analysis-grid">
              <div className="sentence-card tone-info-soft">
                <strong>총평</strong>
                <p>{aiAnalysis.overallVerdict}</p>
              </div>
              <div className="sentence-card tone-warn-soft">
                <strong>시간 피드백</strong>
                <p>{aiAnalysis.timeFeedback}</p>
              </div>
              <div className="sentence-card tone-info-soft">
                <strong>속도 피드백</strong>
                <p>{aiAnalysis.paceFeedback}</p>
              </div>

              <div className="ai-list-block">
                <strong>잘한 점</strong>
                <ul>
                  {aiAnalysis.strengths.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>

              <div className="ai-list-block">
                <strong>위험 요소</strong>
                <ul>
                  {aiAnalysis.risks.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>

              <div className="ai-list-block">
                <strong>다음 리허설에서 집중할 점</strong>
                <ul>
                  {aiAnalysis.nextRunFocus.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>

              {aiAnalysis.rewrites.length > 0 && (
                <div className="ai-list-block full-span">
                  <strong>AI 문장 다듬기</strong>
                  <div className="sentence-list">
                    {aiAnalysis.rewrites.map((rewrite) => (
                      <div className="sentence-card tone-warn-soft" key={rewrite.original}>
                        <p>
                          <strong>원문</strong>
                          <br />
                          {rewrite.original}
                        </p>
                        <p>
                          <strong>추천</strong>
                          <br />
                          {rewrite.suggestion}
                        </p>
                        <small>{rewrite.reason}</small>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="ai-list-block">
                <strong>다듬은 도입부</strong>
                <p>{aiAnalysis.polishedOpening}</p>
              </div>

              <div className="ai-list-block">
                <strong>다듬은 마무리</strong>
                <p>{aiAnalysis.polishedClosing}</p>
              </div>
            </div>
          )}
        </article>

        {(analysis.isOverTime || analysis.isUnderTime) && (
          <article className="panel feedback-card">
            <h2>
              <Clock3 size={18} />
              시간 관리 피드백
            </h2>
            {analysis.isOverTime ? (
              <>
                <p>목표 시간보다 {Math.abs(Math.round(analysis.timeDiff))}분 초과했습니다.</p>
                <ul>
                  <li>긴 문장을 줄이거나 부가 설명을 덜어내세요.</li>
                  <li>핵심 문장 앞뒤의 군더더기를 없애면 시간이 바로 줄어듭니다.</li>
                  <li>전환 문장은 짧게, 핵심 근거는 명확하게 말하는 편이 좋습니다.</li>
                </ul>
              </>
            ) : (
              <>
                <p>목표 시간보다 {Math.abs(Math.round(analysis.timeDiff))}분 짧습니다.</p>
                <ul>
                  <li>중요 포인트에 예시를 조금 더 붙일 수 있습니다.</li>
                  <li>핵심 문장 뒤에 근거 한 줄을 보강하면 밀도가 좋아집니다.</li>
                  <li>청중이 이해해야 하는 용어는 한 번 더 풀어 설명해보세요.</li>
                </ul>
              </>
            )}
          </article>
        )}

        {analysis.veryLongSentences.length > 0 && (
          <article className="panel feedback-card">
            <h2>
              <FileText size={18} />
              길어서 줄이면 좋은 문장
            </h2>
            <div className="sentence-list">
              {analysis.veryLongSentences.slice(0, 3).map((sentence) => (
                <div className="sentence-card tone-warn-soft" key={sentence}>
                  <p>{sentence}</p>
                  <small>{sentence.length}자, 두 문장으로 나누는 편이 자연스럽습니다.</small>
                </div>
              ))}
            </div>
          </article>
        )}

        {analysis.awkwardSentences.length > 0 && (
          <article className="panel feedback-card">
            <h2>
              <AlertCircle size={18} />
              말하기 어려운 문어체 표현
            </h2>
            <div className="sentence-list">
              {analysis.awkwardSentences.slice(0, 3).map((sentence) => (
                <div className="sentence-card tone-info-soft" key={sentence}>
                  <p>{sentence}</p>
                  <small>더 짧고 직접적인 구어체 표현으로 바꾸는 편이 좋습니다.</small>
                </div>
              ))}
            </div>
            <ul>
              <li>"~하는 바입니다" 대신 "~합니다"</li>
              <li>"~하고자 합니다" 대신 "~하겠습니다"</li>
              <li>"~하는 것입니다" 대신 "~입니다"</li>
            </ul>
          </article>
        )}

        {(analysis.tooFast || analysis.tooSlow) && (
          <article className="panel feedback-card">
            <h2>
              <Zap size={18} />
              말하기 속도
            </h2>
            {analysis.tooFast ? (
              <>
                <p>말하는 속도가 다소 빠릅니다. 현재 {analysis.charsPerMinute}자/분입니다.</p>
                <ul>
                  <li>적정 속도는 350자에서 500자/분 사이입니다.</li>
                  <li>중요한 문장 끝에서 반 박자 쉬어가면 속도가 안정됩니다.</li>
                  <li>호흡이 급해지면 청중도 따라오기 어려워집니다.</li>
                </ul>
              </>
            ) : (
              <>
                <p>말하는 속도가 조금 느립니다. 현재 {analysis.charsPerMinute}자/분입니다.</p>
                <ul>
                  <li>핵심이 아닌 연결 문장은 더 간결하게 줄여보세요.</li>
                  <li>확신 있는 문장은 말끝을 흐리지 않는 편이 좋습니다.</li>
                  <li>불필요한 망설임을 줄이면 전달력이 함께 올라갑니다.</li>
                </ul>
              </>
            )}
          </article>
        )}

        {!currentAnalysis.canMeasurePace && (
          <article className="panel feedback-card">
            <h2>
              <Zap size={18} />
              말하기 속도
            </h2>
            <p>
              리허설 시간이 너무 짧아서 자/분 계산을 생략했습니다. 최소 10초 이상
              읽어야 속도 지표가 의미 있게 나옵니다.
            </p>
          </article>
        )}

        {analysis.longSentences.length === 0 &&
          analysis.awkwardSentences.length === 0 &&
          analysis.idealPace &&
          !analysis.isOverTime &&
          !analysis.isUnderTime && (
            <article className="panel celebration-card">
              <CheckCircle2 size={24} />
              <div>
                <h2>훌륭합니다.</h2>
                <p>대본 구조, 시간, 속도 모두 안정적입니다. 실전에서도 그대로 가져가도 됩니다.</p>
              </div>
            </article>
          )}
      </section>

      <section className="action-row">
        <button className="primary-button large" type="button" onClick={() => navigate("/rehearsal")}>
          <RotateCcw size={18} />
          다시 리허설
        </button>
        <button className="secondary-button large" type="button" onClick={() => navigate("/")}>
          <FileText size={18} />
          대본 수정하기
        </button>
      </section>
    </main>
  );
}
