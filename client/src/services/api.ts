export type AnalyzeResponse = {
  ok?: boolean;
  message?: string;
  status?: number;
  job_id?: string;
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

const MAX_UPLOAD_IMAGE_SIZE = 1.6 * 1024 * 1024;
const TARGET_IMAGE_EDGE = 1280;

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

function buildNetworkErrorMessage() {
  return "安全检查连接中断了。请换一张小一点、清晰一点的 jpg/png 图片再试，或稍后重新点击。";
}

function sleep(ms: number) {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function canvasToBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) {
          resolve(blob);
          return;
        }

        reject(new Error("图片压缩失败，请换一张图片再试。"));
      },
      "image/jpeg",
      quality,
    );
  });
}

async function compressImageFile(file: File): Promise<File> {
  try {
    if (file.size <= MAX_UPLOAD_IMAGE_SIZE && file.type === "image/jpeg") {
      return file;
    }

    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, TARGET_IMAGE_EDGE / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;

    const context = canvas.getContext("2d");
    if (!context) {
      bitmap.close();
      return file;
    }

    context.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();

    let quality = 0.86;
    let blob = await canvasToBlob(canvas, quality);
    while (blob.size > MAX_UPLOAD_IMAGE_SIZE && quality > 0.58) {
      quality -= 0.08;
      blob = await canvasToBlob(canvas, quality);
    }

    const compressedName = file.name.replace(/\.(png|jpe?g)$/i, "") || "campus-safety-image";
    return new File([blob], `${compressedName}.jpg`, { type: "image/jpeg" });
  } catch (error) {
    console.warn("图片压缩失败，改用原图上传。", error);
    return file;
  }
}

export async function analyzeSafetyWorkflow(request: AnalyzeRequest): Promise<AnalyzeResponse> {
  const formData = new FormData();

  if (request.imageFile) {
    formData.append("image", await compressImageFile(request.imageFile));
  } else if (request.imageUrl?.trim()) {
    formData.append("imageUrl", request.imageUrl.trim());
  }

  if (request.childObservation?.trim()) {
    formData.append("child_observation", request.childObservation.trim());
  }

  if (request.afterImageFile) {
    formData.append("after_image", await compressImageFile(request.afterImageFile));
  } else if (request.afterImageUrl?.trim()) {
    formData.append("afterImageUrl", request.afterImageUrl.trim());
  }

  let response: Response;
  try {
    response = await fetch("/api/analyze-jobs", {
      method: "POST",
      body: formData,
    });
  } catch {
    throw new AnalyzeError(buildNetworkErrorMessage(), {
      ok: false,
      message: buildNetworkErrorMessage(),
    });
  }

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new AnalyzeError(buildErrorMessage(data as AnalyzeResponse), data as AnalyzeResponse);
  }

  const jobId = typeof (data as AnalyzeResponse).job_id === "string" ? (data as AnalyzeResponse).job_id : "";
  if (!jobId) {
    return data as AnalyzeResponse;
  }

  for (let attempt = 0; attempt < 90; attempt += 1) {
    await sleep(3000);
    let jobResponse: Response;
    try {
      jobResponse = await fetch(`/api/analyze-jobs/${encodeURIComponent(jobId)}`);
    } catch {
      throw new AnalyzeError(buildNetworkErrorMessage(), {
        ok: false,
        message: buildNetworkErrorMessage(),
        job_id: jobId,
      });
    }

    const jobData = await jobResponse.json().catch(() => ({}));
    const jobStatus = typeof jobData.status === "string" ? jobData.status : "";
    if (jobStatus === "running") {
      continue;
    }

    if (!jobResponse.ok || jobStatus === "failed") {
      throw new AnalyzeError(buildErrorMessage(jobData as AnalyzeResponse), jobData as AnalyzeResponse);
    }

    return jobData as AnalyzeResponse;
  }

  throw new AnalyzeError("AI 检查时间有点久，请稍后重新试一次。", {
    ok: false,
    message: "AI 检查时间有点久，请稍后重新试一次。",
    job_id: jobId,
  });
}
