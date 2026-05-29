export type AnalyzeResponse = {
  answer?: string;
  analysis_json?: unknown;
  feedback_record?: unknown;
  feedback_id?: string;
  [key: string]: unknown;
};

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
    const message =
      typeof data?.message === "string" ? data.message : "安全检查失败，请稍后再试。";
    throw new Error(message);
  }

  return data as AnalyzeResponse;
}
