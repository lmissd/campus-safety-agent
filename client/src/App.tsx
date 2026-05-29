import { FormEvent, useEffect, useMemo, useState } from "react";
import { AlertCircle, Camera, FileImage, Link2, Loader2, ShieldCheck, Sparkles } from "lucide-react";
import { WorkflowProgress } from "./components/WorkflowProgress";
import { analyzeImage, analyzeUploadedImage, AnalyzeError, AnalyzeResponse } from "./services/api";

type InputMode = "url" | "upload";

const workflowDelay = 520;

function App() {
  const [mode, setMode] = useState<InputMode>("url");
  const [imageUrl, setImageUrl] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [answer, setAnswer] = useState("");
  const [debugData, setDebugData] = useState<AnalyzeResponse | null>(null);
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [activeStep, setActiveStep] = useState(0);
  const [done, setDone] = useState(false);

  const canSubmit = useMemo(() => {
    return mode === "url" ? imageUrl.trim().length > 0 : Boolean(file);
  }, [file, imageUrl, mode]);

  useEffect(() => {
    if (!file) {
      setPreviewUrl("");
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    setPreviewUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [file]);

  async function playWorkflow() {
    setDone(false);
    setActiveStep(0);
    for (let index = 0; index < 8; index += 1) {
      setActiveStep(index);
      await new Promise((resolve) => window.setTimeout(resolve, workflowDelay));
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSubmit) {
      setError(mode === "url" ? "请先输入图片 URL。" : "请先选择一张图片。");
      return;
    }

    setAnswer("");
    setDebugData(null);
    setError("");
    setIsLoading(true);

    try {
      const workflowPromise = playWorkflow();
      const data = mode === "url" ? await analyzeImage(imageUrl.trim()) : await analyzeUploadedImage(file!);
      await workflowPromise;
      setDone(true);
      setActiveStep(7);
      setDebugData(data);
      setAnswer(data.answer || "AI 已完成检查，但没有返回 answer 字段。");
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

  const activeImage = mode === "url" ? imageUrl.trim() : previewUrl;

  return (
    <main className="page-shell">
      <section className="hero">
        <div className="hero-copy">
          <div className="hero-badge">
            <ShieldCheck size={18} />
            Coze 工作流 API 安全代理版
          </div>
          <h1>小小校园安全侦探</h1>
          <p>上传或填写图片地址，让 AI 帮小朋友找出身边的小危险。</p>
        </div>
        <div className="mascot" aria-hidden="true">
          <Sparkles size={42} />
          <span>安全提醒</span>
        </div>
      </section>

      <section className="layout">
        <form className="panel input-panel" onSubmit={handleSubmit}>
          <div className="section-title">
            <span>图片输入</span>
            <strong>{mode === "url" ? "模式 A" : "模式 B"}</strong>
          </div>

          <div className="mode-tabs" role="tablist" aria-label="图片输入模式">
            <button
              className={mode === "url" ? "selected" : ""}
              type="button"
              onClick={() => setMode("url")}
            >
              <Link2 size={18} />
              图片 URL
            </button>
            <button
              className={mode === "upload" ? "selected" : ""}
              type="button"
              onClick={() => setMode("upload")}
            >
              <FileImage size={18} />
              本地上传
            </button>
          </div>

          {mode === "url" ? (
            <label className="field">
              <span>图片 URL</span>
              <input
                type="url"
                value={imageUrl}
                onChange={(event) => setImageUrl(event.target.value)}
                placeholder="https://example.com/classroom.jpg"
              />
            </label>
          ) : (
            <>
              <label className="upload-box">
                <Camera size={28} />
                <span>{file ? file.name : "选择校园或家庭环境图片"}</span>
                <input
                  accept="image/png,image/jpeg,image/jpg"
                  type="file"
                  onChange={(event) => setFile(event.target.files?.[0] || null)}
                />
              </label>
              <p className="mode-note">
                本地图片会先传到后端，再通过临时公网地址交给 Coze 分析。
              </p>
            </>
          )}

          <div className="preview-frame">
            {activeImage ? (
              <img src={activeImage} alt="待分析图片预览" />
            ) : (
              <div className="empty-preview">
                <Camera size={36} />
                <span>这里会显示图片预览</span>
              </div>
            )}
          </div>

          <button className="primary-action" disabled={isLoading || !canSubmit} type="submit">
            {isLoading ? <Loader2 className="spin" size={20} /> : <ShieldCheck size={20} />}
            {isLoading ? "正在安全检查" : "开始安全检查"}
          </button>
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
                      uploaded_image_url: debugData.uploaded_image_url ?? null,
                      uploaded_file_name: debugData.uploaded_file_name ?? null,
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
