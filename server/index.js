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

const PORT = Number(process.env.PORT || 3001);
const COZE_API_URL = (process.env.COZE_API_URL || "https://79jnts5ykd.coze.site/run").trim();
const COZE_API_TOKEN = (process.env.COZE_API_TOKEN || "").trim();

fs.mkdirSync(uploadDir, { recursive: true });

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

function isMockUploadUrl(value) {
  const parsed = parseUrl(value);
  return parsed?.hostname === "example.com" && parsed.pathname.includes("/mock-campus-safety/");
}

function isLocalImageUrl(value) {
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
    // The file is optional. It is written by the local tunnel helper script.
  }

  return "";
}

function getPublicBaseUrl(req) {
  const configured = getConfiguredPublicBaseUrl();
  if (configured && !isLocalImageUrl(configured)) {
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

  const record = payload;
  for (const key of ["error_message", "msg", "message", "answer"]) {
    if (typeof record[key] === "string" && record[key].trim()) {
      return record[key].trim();
    }
  }

  return getCozeErrorMessage(record.detail) || getCozeErrorMessage(record.data);
}

function uploadSingleImage(req, res, next) {
  imageUpload.single("image")(req, res, (error) => {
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

async function callCozeWithImageUrl(imageUrl, res, extraPayload = {}) {
  if (!COZE_API_TOKEN) {
    return res.status(500).json({
      ok: false,
      message: "后端还没有配置 COZE_API_TOKEN。请在 server/.env 中填写 Token。",
    });
  }

  try {
    const cozeResponse = await fetch(COZE_API_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${COZE_API_TOKEN}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        image: {
          url: imageUrl,
          file_type: "image",
        },
      }),
    });

    const responseText = await cozeResponse.text();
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
          : "Coze 工作流调用失败，请检查 Token、图片 URL 或工作流状态。";

      return res.status(cozeResponse.status).json({
        ok: false,
        message,
        status: cozeResponse.status,
        coze_error_message: cozeErrorMessage,
        detail: payload,
        ...extraPayload,
      });
    }

    const responsePayload =
      payload && typeof payload === "object" && !Array.isArray(payload)
        ? { ...payload, ...extraPayload }
        : { answer: String(payload || ""), ...extraPayload };

    return res.json(responsePayload);
  } catch (error) {
    return res.status(502).json({
      ok: false,
      message: "暂时无法连接 Coze 工作流，请稍后再试。",
      detail: error instanceof Error ? error.message : String(error),
      ...extraPayload,
    });
  }
}

app.use(
  cors({
    origin: ["http://localhost:5173", "http://127.0.0.1:5173"],
  }),
);
app.use(express.json({ limit: "1mb" }));
app.use("/uploads", express.static(uploadDir));

app.get("/api/health", (_req, res) => {
  const cozeUrl = parseUrl(COZE_API_URL);
  const publicBaseUrl = getConfiguredPublicBaseUrl();
  res.json({
    ok: true,
    service: "campus-safety-agent-server",
    cozeApiConfigured: Boolean(COZE_API_TOKEN),
    cozeApiHost: cozeUrl?.host || "invalid-url",
    cozeApiPath: cozeUrl?.pathname || "",
    publicBaseUrl: publicBaseUrl || null,
    localUploadReady: Boolean(publicBaseUrl && !isLocalImageUrl(publicBaseUrl)),
  });
});

app.post("/api/upload", uploadSingleImage, (req, res) => {
  if (!req.file) {
    return res.status(400).json({
      ok: false,
      message: "请先选择一张图片。",
    });
  }

  const imageUrl = buildUploadedImageUrl(req, req.file);
  if (!imageUrl) {
    return res.status(500).json({
      ok: false,
      message:
        "图片已经上传到后端，但还没有公网访问地址。请先启动 Cloudflare 临时通道，或在 server/.env 设置 PUBLIC_BASE_URL。",
      detail: {
        savedAs: req.file.filename,
        localPath: `/uploads/${req.file.filename}`,
      },
    });
  }

  return res.json({
    ok: true,
    imageUrl,
    fileName: req.file.filename,
  });
});

app.post("/api/analyze-upload", uploadSingleImage, async (req, res) => {
  if (!req.file) {
    return res.status(400).json({
      ok: false,
      message: "请先选择一张图片。",
    });
  }

  const imageUrl = buildUploadedImageUrl(req, req.file);
  if (!imageUrl) {
    return res.status(500).json({
      ok: false,
      message:
        "图片已经上传到后端，但 Coze 还看不到这张本地图片。请先启动 Cloudflare 临时通道，或在 server/.env 设置 PUBLIC_BASE_URL。",
      detail: {
        savedAs: req.file.filename,
        localPath: `/uploads/${req.file.filename}`,
      },
    });
  }

  return callCozeWithImageUrl(imageUrl, res, {
    uploaded_image_url: imageUrl,
    uploaded_file_name: req.file.filename,
  });
});

app.post("/api/analyze", async (req, res) => {
  const imageUrl = typeof req.body?.imageUrl === "string" ? req.body.imageUrl.trim() : "";

  if (!imageUrl) {
    return res.status(400).json({
      ok: false,
      message: "请先提供图片 URL。",
    });
  }

  const parsedImageUrl = parseUrl(imageUrl);
  if (!parsedImageUrl || !["http:", "https:"].includes(parsedImageUrl.protocol)) {
    return res.status(400).json({
      ok: false,
      message: "请输入以 http:// 或 https:// 开头的图片 URL。",
    });
  }

  if (isMockUploadUrl(imageUrl)) {
    return res.status(400).json({
      ok: false,
      message:
        "本地上传模式目前只是预览演示，还没有接入真实图床。Coze 需要能在公网访问的图片 URL，请先切换到“图片 URL”模式测试。",
      detail: {
        mockImageUrl: imageUrl,
        nextStep: "后续把 client/src/services/mockUploadImage.ts 替换成真实对象存储上传即可。",
      },
    });
  }

  if (isLocalImageUrl(imageUrl)) {
    return res.status(400).json({
      ok: false,
      message: "Coze 云端无法访问 localhost 或本机图片地址，请使用公网可访问的图片 URL。",
    });
  }

  return callCozeWithImageUrl(imageUrl, res);
});

app.use((req, res) => {
  res.status(404).json({
    ok: false,
    message: `接口不存在：${req.method} ${req.path}`,
  });
});

app.listen(PORT, () => {
  console.log(`Campus Safety Agent server is running at http://localhost:${PORT}`);
});
