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
  main_image_url?: string;
  before_image_url?: string | null;
  image_url?: string;
  after_image_url?: string | null;
  has_after_image?: boolean;
  sent_image_mode?: string;
  image_file_name?: string | null;
  before_image_file_name?: string | null;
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
const COMPARISON_WIDTH = 1600;
const COMPARISON_HEIGHT = 960;
const COMPARISON_PADDING = 24;
const COMPARISON_GAP = 24;
const COMPARISON_LABEL_HEIGHT = 78;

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

function drawImageContain(
  context: CanvasRenderingContext2D,
  image: ImageBitmap,
  x: number,
  y: number,
  width: number,
  height: number,
) {
  const imageRatio = image.width / image.height;
  const boxRatio = width / height;
  const drawWidth = imageRatio > boxRatio ? width : height * imageRatio;
  const drawHeight = imageRatio > boxRatio ? width / imageRatio : height;
  const drawX = x + (width - drawWidth) / 2;
  const drawY = y + (height - drawHeight) / 2;
  context.drawImage(image, drawX, drawY, drawWidth, drawHeight);
}

async function createBeforeAfterComparisonFile(beforeFile: File, afterFile: File): Promise<File | null> {
  try {
    const [beforeBitmap, afterBitmap] = await Promise.all([createImageBitmap(beforeFile), createImageBitmap(afterFile)]);
    const canvas = document.createElement("canvas");
    canvas.width = COMPARISON_WIDTH;
    canvas.height = COMPARISON_HEIGHT;

    const context = canvas.getContext("2d");
    if (!context) {
      beforeBitmap.close();
      afterBitmap.close();
      return null;
    }

    context.fillStyle = "#f4fbf7";
    context.fillRect(0, 0, canvas.width, canvas.height);

    context.fillStyle = "#0f766e";
    context.font = "bold 38px sans-serif";
    context.textAlign = "center";
    context.fillText("请对比两张图：左边整改前，右边整改后", canvas.width / 2, 54);

    const panelWidth = (canvas.width - COMPARISON_PADDING * 2 - COMPARISON_GAP) / 2;
    const panelHeight = canvas.height - COMPARISON_PADDING * 2 - COMPARISON_LABEL_HEIGHT - 54;
    const panelTop = COMPARISON_LABEL_HEIGHT + COMPARISON_PADDING;
    const beforeX = COMPARISON_PADDING;
    const afterX = COMPARISON_PADDING + panelWidth + COMPARISON_GAP;

    const drawPanel = (x: number, label: string, color: string, image: ImageBitmap) => {
      context.fillStyle = "#ffffff";
      context.fillRect(x, panelTop, panelWidth, panelHeight);
      context.strokeStyle = color;
      context.lineWidth = 8;
      context.strokeRect(x, panelTop, panelWidth, panelHeight);

      context.fillStyle = color;
      context.font = "bold 42px sans-serif";
      context.textAlign = "center";
      context.fillText(label, x + panelWidth / 2, panelTop - 22);

      drawImageContain(context, image, x + 12, panelTop + 12, panelWidth - 24, panelHeight - 24);
    };

    drawPanel(beforeX, "整改前", "#ef4444", beforeBitmap);
    drawPanel(afterX, "整改后", "#16a34a", afterBitmap);

    beforeBitmap.close();
    afterBitmap.close();

    const blob = await canvasToBlob(canvas, 0.86);
    return new File([blob], "before-after-comparison.jpg", { type: "image/jpeg" });
  } catch (error) {
    console.warn("生成整改前后对比图失败，改用分开上传。", error);
    return null;
  }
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
    const beforeImageFile = await compressImageFile(request.imageFile);
    const afterImageFile = request.afterImageFile ? await compressImageFile(request.afterImageFile) : null;
    const comparisonFile = afterImageFile ? await createBeforeAfterComparisonFile(beforeImageFile, afterImageFile) : null;

    formData.append("image", comparisonFile ? await compressImageFile(comparisonFile) : beforeImageFile);

    if (comparisonFile) {
      formData.append("before_image", beforeImageFile);
    }

    if (afterImageFile) {
      formData.append("after_image", afterImageFile);
    }
  } else if (request.imageUrl?.trim()) {
    formData.append("imageUrl", request.imageUrl.trim());
    formData.append("beforeImageUrl", request.imageUrl.trim());
  }

  if (request.childObservation?.trim()) {
    formData.append("child_observation", request.childObservation.trim());
  }

  if (!request.imageFile && request.afterImageUrl?.trim()) {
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
