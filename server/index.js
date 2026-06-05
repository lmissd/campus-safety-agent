import cors from "cors";
import dotenv from "dotenv";
import express from "express";
import multer from "multer";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, ".env") });

const app = express();
const uploadDir = path.join(__dirname, "uploads");
const publicUrlFile = path.join(__dirname, ".public-url");
const clientDistDir = path.join(__dirname, "..", "client", "dist");
const clientIndexFile = path.join(clientDistDir, "index.html");
const jobs = new Map();
const JOB_TTL_MS = 20 * 60 * 1000;

const PORT = Number(process.env.PORT || 3001);
const COZE_API_URL = (process.env.COZE_API_URL || "https://79jnts5ykd.coze.site/run").trim();
const COZE_API_TOKEN = (process.env.COZE_API_TOKEN || "").trim();
const hasBuiltClient = fs.existsSync(clientIndexFile);

fs.mkdirSync(uploadDir, { recursive: true });
app.set("trust proxy", true);

setInterval(() => {
  const now = Date.now();
  for (const [jobId, job] of jobs.entries()) {
    if (now - job.createdAt > JOB_TTL_MS) {
      jobs.delete(jobId);
    }
  }
}, 5 * 60 * 1000).unref();

const imageUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, callback) => {
      callback(null, uploadDir);
    },
    filename: (_req, file, callback) => {
      const extensionByMime = {
        "image/jpeg": ".jpg",
        "image/png": ".png",
      };
      const extension = extensionByMime[file.mimetype] || path.extname(file.originalname).toLowerCase();
      callback(null, `${Date.now()}-${crypto.randomUUID()}${extension}`);
    },
  }),
  limits: {
    fileSize: 8 * 1024 * 1024,
  },
  fileFilter: (_req, file, callback) => {
    if (["image/jpeg", "image/png"].includes(file.mimetype)) {
      callback(null, true);
      return;
    }

    callback(new Error("只支持 jpg、jpeg、png 图片。"));
  },
});

function parseUrl(value) {
  try {
    return new URL(value);
  } catch {
    return null;
  }
}

function isLocalUrl(value) {
  const parsed = parseUrl(value);
  return ["localhost", "127.0.0.1", "::1"].includes(parsed?.hostname || "");
}

function normalizeBaseUrl(value) {
  return value.trim().replace(/\/+$/, "");
}

function getConfiguredPublicBaseUrl() {
  const fromEnv = normalizeBaseUrl(process.env.PUBLIC_BASE_URL || "");
  if (fromEnv) {
    return fromEnv;
  }

  try {
    const fromFile = normalizeBaseUrl(fs.readFileSync(publicUrlFile, "utf8"));
    if (fromFile) {
      return fromFile;
    }
  } catch {
    // Optional file written by server/start-tunnel.ps1.
  }

  return "";
}

function getPublicBaseUrl(req) {
  const configured = getConfiguredPublicBaseUrl();
  if (configured && !isLocalUrl(configured)) {
    return configured;
  }

  const host = req.get("host") || "";
  if (!host.startsWith("localhost") && !host.startsWith("127.0.0.1")) {
    return `${req.protocol}://${host}`;
  }

  return "";
}

function buildUploadedImageUrl(req, file) {
  const publicBaseUrl = getPublicBaseUrl(req);
  if (!publicBaseUrl) {
    return "";
  }

  return `${publicBaseUrl}/uploads/${encodeURIComponent(file.filename)}`;
}

function assertRemoteImageUrl(value, fieldLabel) {
  const imageUrl = typeof value === "string" ? value.trim() : "";
  if (!imageUrl) {
    return "";
  }

  const parsed = parseUrl(imageUrl);
  if (!parsed || !["http:", "https:"].includes(parsed.protocol)) {
    throw new Error(`${fieldLabel} 必须是 http:// 或 https:// 开头的图片 URL。`);
  }

  if (isLocalUrl(imageUrl)) {
    throw new Error(`${fieldLabel} 不能是 localhost，本地图片请使用“本地上传”模式。`);
  }

  return imageUrl;
}

function getCozeErrorMessage(payload) {
  if (!payload) {
    return "";
  }

  if (typeof payload === "string") {
    return payload;
  }

  if (typeof payload !== "object") {
    return "";
  }

  for (const key of ["error_message", "msg", "message", "answer"]) {
    if (typeof payload[key] === "string" && payload[key].trim()) {
      return payload[key].trim();
    }
  }

  return getCozeErrorMessage(payload.detail) || getCozeErrorMessage(payload.data);
}

function uploadFields(req, res, next) {
  imageUpload.fields([
    { name: "image", maxCount: 1 },
    { name: "before_image", maxCount: 1 },
    { name: "after_image", maxCount: 1 },
  ])(req, res, (error) => {
    if (!error) {
      next();
      return;
    }

    const isSizeError = error instanceof multer.MulterError && error.code === "LIMIT_FILE_SIZE";
    res.status(400).json({
      ok: false,
      message: isSizeError ? "图片太大了，请上传 8MB 以内的图片。" : error.message || "图片上传失败。",
    });
  });
}

function getUploadedFile(req, fieldName) {
  return Array.isArray(req.files?.[fieldName]) ? req.files[fieldName][0] : null;
}

function resolveImageInput(req, fieldName, urlFieldName, label, required = false) {
  const uploadedFile = getUploadedFile(req, fieldName);
  if (uploadedFile) {
    const imageUrl = buildUploadedImageUrl(req, uploadedFile);
    if (!imageUrl) {
      throw new Error(
        `${label} 已上传到后端，但 Coze 还看不到这张本地图片。请先运行 npm run tunnel，或在 server/.env 设置 PUBLIC_BASE_URL。`,
      );
    }

    return {
      url: imageUrl,
      file_type: "image",
      uploaded_file_name: uploadedFile.filename,
    };
  }

  const imageUrl = assertRemoteImageUrl(req.body?.[urlFieldName], label);
  if (imageUrl) {
    return {
      url: imageUrl,
      file_type: "image",
    };
  }

  if (required) {
    throw new Error(`请提供${label}。`);
  }

  return {
    url: "",
    file_type: "default",
  };
}

function toImagePayload(image) {
  return {
    url: image.url,
    file_type: image.file_type,
  };
}

function buildWorkflowPayload(req) {
  const image = resolveImageInput(req, "image", "imageUrl", "整改前图片", true);
  const beforeImage = resolveImageInput(req, "before_image", "beforeImageUrl", "原始整改前图片", false);
  const afterImage = resolveImageInput(req, "after_image", "afterImageUrl", "整改后图片", false);
  const childObservation = typeof req.body?.child_observation === "string" ? req.body.child_observation.trim() : "";
  const hasAfterImage = Boolean(afterImage.url);
  const sentImageMode = hasAfterImage ? "before_after_comparison" : "single_before_image";
  console.log(
    JSON.stringify({
      event: "analyze_request",
      imageUrl: image.url,
      beforeImageUrl: beforeImage.url || null,
      afterImageUrl: afterImage.url || null,
      hasChildObservation: Boolean(childObservation),
      sentImageMode,
    }),
  );

  const mainImagePayload = toImagePayload(image);
  const beforeImagePayload = toImagePayload(beforeImage.url ? beforeImage : image);
  const afterImagePayload = toImagePayload(afterImage);
  const comparisonInstruction = hasAfterImage
    ? "用户上传了整改前和整改后两张图。主图 image 可能是一张左右对比图：左边是整改前，右边是整改后。请重点判断右边/整改后是否已经改善，不要说没有上传整改后照片。"
    : "用户目前只上传了整改前图片，还没有上传整改后图片。";
  const mergedObservation = [childObservation, comparisonInstruction].filter(Boolean).join("\n");

  return {
    cozePayload: {
      image: mainImagePayload,
      child_observation: mergedObservation,
      before_image: beforeImagePayload,
      beforeImage: beforeImagePayload,
      before: beforeImagePayload,
      after_image: afterImagePayload,
      afterImage: afterImagePayload,
      after: afterImagePayload,
      has_after_image: hasAfterImage,
      sent_image_mode: sentImageMode,
    },
    debugPayload: {
      main_image_url: image.url,
      before_image_url: beforeImage.url || image.url,
      image_url: image.url,
      after_image_url: afterImage.url || null,
      has_after_image: hasAfterImage,
      sent_image_mode: sentImageMode,
      image_file_name: image.uploaded_file_name || null,
      before_image_file_name: beforeImage.uploaded_file_name || image.uploaded_file_name || null,
      after_image_file_name: afterImage.uploaded_file_name || null,
      child_observation: mergedObservation || null,
    },
  };
}

async function callCozeWorkflow(cozePayload, res, extraPayload = {}) {
  if (!COZE_API_TOKEN) {
    return res.status(500).json({
      ok: false,
      message: "后端还没有配置 COZE_API_TOKEN。请在 server/.env 中填写 Token。",
    });
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5 * 60 * 1000);

  try {
    const cozeResponse = await fetch(COZE_API_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${COZE_API_TOKEN}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(cozePayload),
      signal: controller.signal,
    });

    const responseText = await cozeResponse.text();
    console.log(
      JSON.stringify({
        event: "coze_response",
        status: cozeResponse.status,
        ok: cozeResponse.ok,
        responseBytes: responseText.length,
      }),
    );
    let payload;
    try {
      payload = responseText ? JSON.parse(responseText) : {};
    } catch {
      payload = { answer: responseText };
    }

    if (!cozeResponse.ok) {
      const cozeErrorMessage = getCozeErrorMessage(payload);
      const message =
        cozeResponse.status === 404
          ? `Coze 工作流地址没有找到。当前后端使用的是 ${COZE_API_URL}，请确认 Coze 发布页面里的接口地址完全一致。`
          : "Coze 工作流调用失败，请检查 Token、图片 URL、输入参数或工作流状态。";

      return res.status(cozeResponse.status).json({
        ok: false,
        message,
        status: cozeResponse.status,
        coze_error_message: cozeErrorMessage,
        detail: payload,
        request_preview: cozePayload,
        ...extraPayload,
      });
    }

    const responsePayload =
      payload && typeof payload === "object" && !Array.isArray(payload)
        ? { ...payload, ...extraPayload }
        : { answer: String(payload || ""), ...extraPayload };

    return res.json(responsePayload);
  } catch (error) {
    const isTimeout = error instanceof Error && error.name === "AbortError";
    return res.status(502).json({
      ok: false,
      message: isTimeout
        ? "Coze 工作流执行超过 5 分钟，请稍后重试，或检查工作流是否可以改为异步执行。"
        : "暂时无法连接 Coze 工作流，请稍后再试。",
      detail: error instanceof Error ? error.message : String(error),
      request_preview: cozePayload,
      ...extraPayload,
    });
  } finally {
    clearTimeout(timeout);
  }
}

async function runCozeWorkflow(cozePayload, extraPayload = {}) {
  if (!COZE_API_TOKEN) {
    return {
      statusCode: 500,
      body: {
        ok: false,
        message: "后端还没有配置 COZE_API_TOKEN。请在 server/.env 中填写 Token。",
      },
    };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5 * 60 * 1000);

  try {
    const cozeResponse = await fetch(COZE_API_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${COZE_API_TOKEN}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(cozePayload),
      signal: controller.signal,
    });

    const responseText = await cozeResponse.text();
    console.log(
      JSON.stringify({
        event: "coze_response_async",
        status: cozeResponse.status,
        ok: cozeResponse.ok,
        responseBytes: responseText.length,
      }),
    );

    let payload;
    try {
      payload = responseText ? JSON.parse(responseText) : {};
    } catch {
      payload = { answer: responseText };
    }

    if (!cozeResponse.ok) {
      const cozeErrorMessage = getCozeErrorMessage(payload);
      const message =
        cozeResponse.status === 404
          ? `Coze 工作流地址没有找到。当前后端使用的是 ${COZE_API_URL}，请确认 Coze 发布页面里的接口地址完全一致。`
          : "Coze 工作流调用失败，请检查 Token、图片 URL、输入参数或工作流状态。";

      return {
        statusCode: cozeResponse.status,
        body: {
          ok: false,
          message,
          status: cozeResponse.status,
          coze_error_message: cozeErrorMessage,
          detail: payload,
          request_preview: cozePayload,
          ...extraPayload,
        },
      };
    }

    return {
      statusCode: 200,
      body:
        payload && typeof payload === "object" && !Array.isArray(payload)
          ? { ...payload, ...extraPayload }
          : { answer: String(payload || ""), ...extraPayload },
    };
  } catch (error) {
    const isTimeout = error instanceof Error && error.name === "AbortError";
    return {
      statusCode: 502,
      body: {
        ok: false,
        message: isTimeout
          ? "Coze 工作流执行超过 5 分钟，请稍后重试，或检查工作流是否可以改为异步执行。"
          : "暂时无法连接 Coze 工作流，请稍后再试。",
        detail: error instanceof Error ? error.message : String(error),
        request_preview: cozePayload,
        ...extraPayload,
      },
    };
  } finally {
    clearTimeout(timeout);
  }
}

function startAnalyzeJob(cozePayload, debugPayload) {
  const jobId = crypto.randomUUID();
  jobs.set(jobId, {
    id: jobId,
    status: "running",
    createdAt: Date.now(),
    updatedAt: Date.now(),
    result: null,
    error: null,
  });

  void runCozeWorkflow(cozePayload, debugPayload)
    .then((result) => {
      jobs.set(jobId, {
        id: jobId,
        status: result.statusCode >= 200 && result.statusCode < 300 ? "succeeded" : "failed",
        createdAt: jobs.get(jobId)?.createdAt || Date.now(),
        updatedAt: Date.now(),
        result: result.body,
        error: result.statusCode >= 200 && result.statusCode < 300 ? null : result.body,
      });
    })
    .catch((error) => {
      jobs.set(jobId, {
        id: jobId,
        status: "failed",
        createdAt: jobs.get(jobId)?.createdAt || Date.now(),
        updatedAt: Date.now(),
        result: null,
        error: {
          ok: false,
          message: "安全检查任务执行失败，请稍后再试。",
          detail: error instanceof Error ? error.message : String(error),
        },
      });
    });

  return jobId;
}

app.use(
  cors({
    origin: ["http://localhost:5173", "http://127.0.0.1:5173"],
  }),
);
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true }));
app.use("/uploads", express.static(uploadDir));
if (hasBuiltClient) {
  app.use(express.static(clientDistDir));
}

app.get("/api/health", (req, res) => {
  const cozeUrl = parseUrl(COZE_API_URL);
  const configuredPublicBaseUrl = getConfiguredPublicBaseUrl();
  const inferredPublicBaseUrl = getPublicBaseUrl(req);
  const publicBaseUrl = configuredPublicBaseUrl || inferredPublicBaseUrl;
  res.json({
    ok: true,
    service: "campus-safety-agent-server",
    cozeApiConfigured: Boolean(COZE_API_TOKEN),
    cozeApiHost: cozeUrl?.host || "invalid-url",
    cozeApiPath: cozeUrl?.pathname || "",
    publicBaseUrl: publicBaseUrl || null,
    publicBaseUrlSource: configuredPublicBaseUrl ? "configured" : inferredPublicBaseUrl ? "request-host" : "missing",
    localUploadReady: Boolean(publicBaseUrl && !isLocalUrl(publicBaseUrl)),
    workflowVersion: "before-after-comparison-compatible",
    workflowInputCompatibility: ["image", "before_image", "beforeImage", "before", "after_image", "afterImage", "after"],
    frontendServedByBackend: hasBuiltClient,
  });
});

app.post("/api/analyze", uploadFields, async (req, res) => {
  try {
    const { cozePayload, debugPayload } = buildWorkflowPayload(req);
    return callCozeWorkflow(cozePayload, res, debugPayload);
  } catch (error) {
    return res.status(400).json({
      ok: false,
      message: error instanceof Error ? error.message : String(error),
    });
  }
});

app.post("/api/analyze-jobs", uploadFields, async (req, res) => {
  try {
    const { cozePayload, debugPayload } = buildWorkflowPayload(req);
    const jobId = startAnalyzeJob(cozePayload, debugPayload);
    return res.status(202).json({
      ok: true,
      job_id: jobId,
      status: "running",
      message: "安全检查任务已开始，请稍等。",
      ...debugPayload,
    });
  } catch (error) {
    return res.status(400).json({
      ok: false,
      message: error instanceof Error ? error.message : String(error),
    });
  }
});

app.get("/api/analyze-jobs/:jobId", (req, res) => {
  const job = jobs.get(req.params.jobId);
  if (!job) {
    return res.status(404).json({
      ok: false,
      status: "missing",
      message: "没有找到这次安全检查任务，请重新开始。",
    });
  }

  if (job.status === "running") {
    return res.json({
      ok: true,
      job_id: job.id,
      status: job.status,
      message: "AI 还在认真检查图片，请稍等。",
    });
  }

  if (job.status === "failed") {
    return res.status(500).json({
      job_id: job.id,
      status: job.status,
      ...(job.error || {
        ok: false,
        message: "安全检查失败，请稍后再试。",
      }),
    });
  }

  return res.json({
    job_id: job.id,
    status: job.status,
    ...(job.result || {}),
  });
});

app.get("*", (req, res, next) => {
  if (req.path.startsWith("/api/")) {
    next();
    return;
  }

  if (hasBuiltClient) {
    res.sendFile(clientIndexFile);
    return;
  }

  next();
});

app.use((req, res) => {
  res.status(404).json({
    ok: false,
    message: hasBuiltClient
      ? `接口不存在：${req.method} ${req.path}`
      : `接口不存在：${req.method} ${req.path}。如果想用后端直接打开网页，请先在 client 目录运行 npm run build。`,
  });
});

app.listen(PORT, () => {
  console.log(`Campus Safety Agent server is running at http://localhost:${PORT}`);
  if (hasBuiltClient) {
    console.log("Frontend build is being served by the backend.");
  } else {
    console.log("Frontend build not found. Run npm run build in the client directory for one-address production mode.");
  }
});
