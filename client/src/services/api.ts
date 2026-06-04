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
  image_url?: string;
  after_image_url?: string | null;
  image_file_name?: string | null;
  after_image_file_name?: string | null;
  child_observation?: string | null;
  request_preview?: unknown;
  [key: string]: unknown;
};

export type AnalyzeRequest = {
  imageFile?: File | null;
  imageUrl?: string;
  childObservation?: string;
  afterImageFile?: File | null;
  afterImageUrl?: string;
};

export class AnalyzeError extends Error {
  data: AnalyzeResponse;

  constructor(message: string, data: AnalyzeResponse) {
    super(message);
    this.name = "AnalyzeError";
    this.data = data;
  }
}

function buildErrorMessage(data: AnalyzeResponse) {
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

  return `${message}${statusText}${cozeErrorText || detailText}`;
}

export async function analyzeSafetyWorkflow(request: AnalyzeRequest): Promise<AnalyzeResponse> {
  const formData = new FormData();

  if (request.imageFile) {
    formData.append("image", request.imageFile);
  } else if (request.imageUrl?.trim()) {
    formData.append("imageUrl", request.imageUrl.trim());
  }

  if (request.childObservation?.trim()) {
    formData.append("child_observation", request.childObservation.trim());
  }

  if (request.afterImageFile) {
    formData.append("after_image", request.afterImageFile);
  } else if (request.afterImageUrl?.trim()) {
    formData.append("afterImageUrl", request.afterImageUrl.trim());
  }

  const response = await fetch("/api/analyze", {
    method: "POST",
    body: formData,
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new AnalyzeError(buildErrorMessage(data as AnalyzeResponse), data as AnalyzeResponse);
  }

  return data as AnalyzeResponse;
}
