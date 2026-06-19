import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  FileImage,
  Link2,
  Loader2,
  Mic,
  MicOff,
  MessageSquareText,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { WorkflowProgress } from "./components/WorkflowProgress";
import { analyzeSafetyWorkflow, AnalyzeError, AnalyzeResponse } from "./services/api";
import { formatChildFriendlyReport } from "./services/reportFormatter";

type ImageMode = "upload" | "url";

const workflowDelay = 460;

type SpeechRecognitionResultLike = {
  isFinal: boolean;
  [index: number]: {
    transcript: string;
  };
};

type SpeechRecognitionEventLike = {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
};

type SpeechRecognitionErrorEventLike = {
  error: string;
};

type BrowserSpeechRecognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};

type BrowserSpeechRecognitionConstructor = new () => BrowserSpeechRecognition;

function getSpeechRecognitionConstructor() {
  const speechWindow = window as Window & {
    SpeechRecognition?: BrowserSpeechRecognitionConstructor;
    webkitSpeechRecognition?: BrowserSpeechRecognitionConstructor;
  };

  return speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition || null;
}

function appendSpeechText(baseText: string, speechText: string) {
  const base = baseText.trim();
  const speech = speechText.trim();
  if (!base) {
    return speech;
  }

  if (!speech) {
    return base;
  }

  const separator = /[。！？!?，,；;：:\s]$/.test(base) ? "" : "。";
  return `${base}${separator}${speech}`;
}

function useImagePreview(file: File | null) {
  const [previewUrl, setPreviewUrl] = useState("");

  useEffect(() => {
    if (!file) {
      setPreviewUrl("");
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    setPreviewUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [file]);

  return previewUrl;
}

function App() {
  const [imageMode, setImageMode] = useState<ImageMode>("upload");
  const [beforeImageUrl, setBeforeImageUrl] = useState("");
  const [afterImageUrl, setAfterImageUrl] = useState("");
  const [beforeFile, setBeforeFile] = useState<File | null>(null);
  const [afterFile, setAfterFile] = useState<File | null>(null);
  const [childObservation, setChildObservation] = useState("");
  const [answer, setAnswer] = useState("");
  const [debugData, setDebugData] = useState<AnalyzeResponse | null>(null);
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [activeStep, setActiveStep] = useState(0);
  const [done, setDone] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [voiceHint, setVoiceHint] = useState("");
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const voiceBaseTextRef = useRef("");
  const voiceFinalTextRef = useRef("");

  const beforePreview = useImagePreview(beforeFile);
  const afterPreview = useImagePreview(afterFile);

  const canSubmit = useMemo(() => {
    return imageMode === "upload" ? Boolean(beforeFile) : beforeImageUrl.trim().length > 0;
  }, [beforeFile, beforeImageUrl, imageMode]);

  async function playWorkflow() {
    setDone(false);
    setActiveStep(0);
    for (let index = 0; index < 10; index += 1) {
      setActiveStep(index);
      await new Promise((resolve) => window.setTimeout(resolve, workflowDelay));
    }
  }

  useEffect(() => {
    return () => {
      recognitionRef.current?.abort();
    };
  }, []);

  function handleVoiceInput() {
    const SpeechRecognition = getSpeechRecognitionConstructor();
    if (!SpeechRecognition) {
      setVoiceHint("当前浏览器不支持网页语音识别，请使用最新版 Chrome 或 Edge。");
      return;
    }

    if (isListening) {
      recognitionRef.current?.stop();
      setVoiceHint("已停止语音输入。");
      return;
    }

    voiceBaseTextRef.current = childObservation;
    voiceFinalTextRef.current = "";

    const recognition = new SpeechRecognition();
    recognition.lang = "zh-CN";
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => {
      setIsListening(true);
      setVoiceHint("正在听，请用普通话说出你的观察。");
    };

    recognition.onresult = (event) => {
      let finalText = voiceFinalTextRef.current;
      let interimText = "";

      for (let index = event.resultIndex; index < event.results.length; index += 1) {
        const transcript = event.results[index][0]?.transcript || "";
        if (event.results[index].isFinal) {
          finalText += transcript;
        } else {
          interimText += transcript;
        }
      }

      voiceFinalTextRef.current = finalText;
      const nextText = appendSpeechText(voiceBaseTextRef.current, `${finalText}${interimText}`);
      setChildObservation(nextText);
    };

    recognition.onerror = (event) => {
      const errorMessages: Record<string, string> = {
        "not-allowed": "麦克风权限被拒绝，请在浏览器地址栏允许麦克风。",
        "no-speech": "没有听到声音，请靠近麦克风再试一次。",
        network: "浏览器语音识别联网失败，请确认 Chrome/Edge 可以联网。",
        "audio-capture": "没有找到麦克风，请检查电脑麦克风。",
      };
      setVoiceHint(`${errorMessages[event.error] || "语音识别失败，请再试一次。"}（${event.error}）`);
      setIsListening(false);
    };

    recognition.onend = () => {
      setIsListening(false);
      recognitionRef.current = null;
      if (voiceFinalTextRef.current.trim()) {
        setVoiceHint("语音已经填入观察框。");
      }
    };

    recognitionRef.current = recognition;

    try {
      recognition.start();
    } catch {
      setIsListening(false);
      recognitionRef.current = null;
      setVoiceHint("语音识别没有启动成功，请刷新页面后再试。");
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSubmit) {
      setError(imageMode === "upload" ? "请先选择整改前图片。" : "请先输入整改前图片 URL。");
      return;
    }

    setAnswer("");
    setDebugData(null);
    setError("");
    setIsLoading(true);

    try {
      const workflowPromise = playWorkflow();
      const data = await analyzeSafetyWorkflow({
        imageFile: imageMode === "upload" ? beforeFile : null,
        imageUrl: imageMode === "url" ? beforeImageUrl : "",
        childObservation,
        afterImageFile: imageMode === "upload" ? afterFile : null,
        afterImageUrl: imageMode === "url" ? afterImageUrl : "",
      });

      await workflowPromise;
      setDone(true);
      setActiveStep(9);
      setDebugData(data);
      setAnswer(formatChildFriendlyReport(data));
    } catch (caughtError) {
      if (caughtError instanceof AnalyzeError) {
        setError(caughtError.message);
        setDebugData(caughtError.data);
      } else {
        setError(caughtError instanceof Error ? caughtError.message : "安全检查失败，请稍后再试。");
      }
      setDone(false);
    } finally {
      setIsLoading(false);
    }
  }

  const beforeDisplayImage = imageMode === "upload" ? beforePreview : beforeImageUrl.trim();
  const afterDisplayImage = imageMode === "upload" ? afterPreview : afterImageUrl.trim();

  return (
    <main className="page-shell">
      <section className="hero">
        <div className="hero-copy">
          <div className="hero-badge">
            <ShieldCheck size={18} />
            Coze 升级工作流 API 安全代理版
          </div>
          <h1>小小校园安全侦探</h1>
          <p>先看小危险，再看改好了吗，让 AI 帮小朋友完成安全观察。</p>
        </div>
        <div className="mascot" aria-hidden="true">
          <Sparkles size={42} />
          <span>安全提醒</span>
        </div>
      </section>

      <section className="layout">
        <form className="panel input-panel" onSubmit={handleSubmit}>
          <div className="section-title">
            <span>安全检查输入</span>
            <strong>{imageMode === "upload" ? "本地上传" : "图片 URL"}</strong>
          </div>

          <div className="mode-tabs" role="tablist" aria-label="图片输入模式">
            <button
              className={imageMode === "upload" ? "selected" : ""}
              type="button"
              onClick={() => setImageMode("upload")}
            >
              <FileImage size={18} />
              本地上传
            </button>
            <button
              className={imageMode === "url" ? "selected" : ""}
              type="button"
              onClick={() => setImageMode("url")}
            >
              <Link2 size={18} />
              图片 URL
            </button>
          </div>

          {imageMode === "upload" ? (
            <>
              <label className="upload-box required">
                <Camera size={28} />
                <span>{beforeFile ? beforeFile.name : "选择整改前图片"}</span>
                <input
                  accept="image/png,image/jpeg,image/jpg"
                  type="file"
                  onChange={(event) => setBeforeFile(event.target.files?.[0] || null)}
                />
              </label>

              <label className="upload-box">
                <CheckCircle2 size={28} />
                <span>{afterFile ? afterFile.name : "选择整改后图片，可不填"}</span>
                <input
                  accept="image/png,image/jpeg,image/jpg"
                  type="file"
                  onChange={(event) => setAfterFile(event.target.files?.[0] || null)}
                />
              </label>

              <p className="mode-note">
                本地图片会先传到后端，再通过临时公网地址交给 Coze。整改后图片可以稍后再补。
              </p>
            </>
          ) : (
            <>
              <label className="field">
                <span>整改前图片 URL</span>
                <input
                  type="url"
                  value={beforeImageUrl}
                  onChange={(event) => setBeforeImageUrl(event.target.value)}
                  placeholder="https://example.com/before.jpg"
                />
              </label>
              <label className="field">
                <span>整改后图片 URL，可不填</span>
                <input
                  type="url"
                  value={afterImageUrl}
                  onChange={(event) => setAfterImageUrl(event.target.value)}
                  placeholder="https://example.com/after.jpg"
                />
              </label>
            </>
          )}

          <label className="field observation-field">
            <div className="observation-header">
              <span>
                <MessageSquareText size={18} />
                小朋友观察，可不填
              </span>
              <button
                aria-pressed={isListening}
                className={`voice-button ${isListening ? "listening" : ""}`}
                onClick={handleVoiceInput}
                type="button"
              >
                {isListening ? <MicOff size={18} /> : <Mic size={18} />}
                {isListening ? "停止说话" : "语音输入"}
              </button>
            </div>
            <textarea
              value={childObservation}
              onChange={(event) => setChildObservation(event.target.value)}
              placeholder="例如：楼梯旁有玩具，地上有水，我觉得容易滑倒。"
              rows={4}
            />
            {voiceHint && <p className="voice-hint">{voiceHint}</p>}
          </label>

          <div className="preview-grid">
            <div className="preview-card">
              <strong>整改前</strong>
              <div className="preview-frame small-preview">
                {beforeDisplayImage ? (
                  <img src={beforeDisplayImage} alt="整改前图片预览" />
                ) : (
                  <div className="empty-preview">
                    <Camera size={30} />
                    <span>必填图片</span>
                  </div>
                )}
              </div>
            </div>

            <div className="preview-card">
              <strong>整改后</strong>
              <div className="preview-frame small-preview">
                {afterDisplayImage ? (
                  <img src={afterDisplayImage} alt="整改后图片预览" />
                ) : (
                  <div className="empty-preview">
                    <CheckCircle2 size={30} />
                    <span>可选图片</span>
                  </div>
                )}
              </div>
            </div>
          </div>

          <button className="primary-action" disabled={isLoading || !canSubmit} type="submit">
            {isLoading ? <Loader2 className="spin" size={20} /> : <ShieldCheck size={20} />}
            {isLoading ? "正在安全检查" : "开始安全检查"}
          </button>
          {isLoading && <p className="run-note">升级工作流会分析图片和整改情况，通常需要 1-3 分钟。</p>}
        </form>

        <div className="right-column">
          <WorkflowProgress activeStep={activeStep} done={done} />

          <section className="panel answer-panel">
            <div className="section-title">
              <span>安全报告</span>
              <strong>给小朋友看</strong>
            </div>

            {error ? (
              <div className="error-box">
                <AlertCircle size={22} />
                <p>{error}</p>
              </div>
            ) : answer ? (
              <article className="answer-card">{answer}</article>
            ) : (
              <div className="waiting-card">准备好图片后，AI 会在这里写出简单温和的安全提醒。</div>
            )}

            {debugData && (
              <details className="debug-box">
                <summary>调试信息</summary>
                <pre>
                  {JSON.stringify(
                    {
                      status: debugData.status ?? null,
                      message: debugData.message ?? null,
                      detail: debugData.detail ?? null,
                      coze_error_message: debugData.coze_error_message ?? null,
                      main_image_url: debugData.main_image_url ?? null,
                      before_image_url: debugData.before_image_url ?? null,
                      image_url: debugData.image_url ?? null,
                      after_image_url: debugData.after_image_url ?? null,
                      has_after_image: debugData.has_after_image ?? null,
                      sent_image_mode: debugData.sent_image_mode ?? null,
                      child_observation: debugData.child_observation ?? null,
                      image_file_name: debugData.image_file_name ?? null,
                      before_image_file_name: debugData.before_image_file_name ?? null,
                      after_image_file_name: debugData.after_image_file_name ?? null,
                      request_preview: debugData.request_preview ?? null,
                      analysis_json: debugData.analysis_json ?? null,
                      feedback_record: debugData.feedback_record ?? null,
                      feedback_id: debugData.feedback_id ?? null,
                    },
                    null,
                    2,
                  )}
                </pre>
              </details>
            )}
          </section>
        </div>
      </section>
    </main>
  );
}

export default App;
