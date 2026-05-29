export type AnalyzeResponse = {
  ok?: boolean;
  message?: string;
  status?: number;
  detail?: unknown;
  coze_error_message?: string;
  answer?: string;
  analysis_json?: unknown;
  feedback_record?: unknown;
  feedback_id?: string;
  [key: string]: unknown;
};

export class AnalyzeError extends Error {
  data: AnalyzeResponse;

  constructor(message: string, data: AnalyzeResponse) {
    super(message);
    this.name = "AnalyzeError";
    this.data = data;
  }
}

export async function analyzeImage(imageUrl: string): Promise<AnalyzeResponse> {
  const response = await fetch("/api/analyze", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ imageUrl }),
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    const statusText = typeof data?.status === "number" ? `（状态码 ${data.status}）` : "";
    const cozeErrorText =
      typeof data?.coze_error_message === "string" && data.coze_error_message
        ? `：${data.coze_error_message}`
        : "";
    const detailText =
      typeof data?.detail === "object" && data?.detail && "msg" in data.detail
        ? `：${String((data.detail as { msg?: unknown }).msg)}`
        : "";
    const message = typeof data?.message === "string" ? data.message : "安全检查失败，请稍后再试。";
    throw new AnalyzeError(`${message}${statusText}${cozeErrorText || detailText}`, data as AnalyzeResponse);
  }

  return data as AnalyzeResponse;
}

export async function analyzeUploadedImage(file: File): Promise<AnalyzeResponse> {
  const formData = new FormData();
  formData.append("image", file);

  const response = await fetch("/api/analyze-upload", {
    method: "POST",
    body: formData,
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    const statusText = typeof data?.status === "number" ? `（状态码 ${data.status}）` : "";
    const cozeErrorText =
      typeof data?.coze_error_message === "string" && data.coze_error_message
        ? `：${data.coze_error_message}`
        : "";
    const detailText =
      typeof data?.detail === "object" && data?.detail && "msg" in data.detail
        ? `：${String((data.detail as { msg?: unknown }).msg)}`
        : "";
    const message = typeof data?.message === "string" ? data.message : "安全检查失败，请稍后再试。";
    throw new AnalyzeError(`${message}${statusText}${cozeErrorText || detailText}`, data as AnalyzeResponse);
  }

  return data as AnalyzeResponse;
}
