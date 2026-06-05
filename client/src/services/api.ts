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

const analyzeApiUrl = (import.meta.env.VITE_ANALYZE_API_URL || "/api/analyze").trim();
const usesJsonAnalyzeApi = analyzeApiUrl !== "/api/analyze";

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

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("读取图片失败，请重新选择图片。"));
    reader.readAsDataURL(file);
  });
}

async function analyzeWithJsonApi(request: AnalyzeRequest): Promise<AnalyzeResponse> {
  const payload: Record<string, unknown> = {
    child_observation: request.childObservation?.trim() || "",
    input_mode: "static-hosting",
  };

  if (request.imageFile) {
    payload.imageData = await fileToDataUrl(request.imageFile);
  } else if (request.imageUrl?.trim()) {
    payload.imageUrl = request.imageUrl.trim();
  }

  if (request.afterImageFile) {
    payload.afterImageData = await fileToDataUrl(request.afterImageFile);
  } else if (request.afterImageUrl?.trim()) {
    payload.afterImageUrl = request.afterImageUrl.trim();
  }

  const response = await fetch(analyzeApiUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new AnalyzeError(buildErrorMessage(data as AnalyzeResponse), data as AnalyzeResponse);
  }

  return data as AnalyzeResponse;
}

export async function analyzeSafetyWorkflow(request: AnalyzeRequest): Promise<AnalyzeResponse> {
  if (usesJsonAnalyzeApi) {
    return analyzeWithJsonApi(request);
  }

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
