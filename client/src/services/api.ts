export type AnalyzeResponse = {
  ok?: boolean;
  message?: string;
  status?: number;
  detail?: unknown;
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
    const detailText =
      typeof data?.detail === "object" && data?.detail && "msg" in data.detail
        ? `：${String((data.detail as { msg?: unknown }).msg)}`
        : "";
    const message = typeof data?.message === "string" ? data.message : "安全检查失败，请稍后再试。";
    throw new AnalyzeError(`${message}${statusText}${detailText}`, data as AnalyzeResponse);
  }

  return data as AnalyzeResponse;
}
