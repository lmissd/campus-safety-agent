const cloudbase = require("@cloudbase/node-sdk");

const DEFAULT_COZE_API_URL = "https://79jnts5ykd.coze.site/run";
const MAX_IMAGE_SIZE = 8 * 1024 * 1024;

function jsonResponse(statusCode, body) {
  return {
    statusCode,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Headers": "Content-Type, Authorization",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Content-Type": "application/json; charset=utf-8",
    },
    body: JSON.stringify(body),
  };
}

function parseBody(event) {
  if (!event) {
    return {};
  }

  if (event.httpMethod === "OPTIONS" || event.requestContext?.httpMethod === "OPTIONS") {
    return { isPreflight: true };
  }

  const rawBody = event.body || event.rawBody || event;
  if (typeof rawBody === "string") {
    try {
      return JSON.parse(rawBody);
    } catch {
      return {};
    }
  }

  if (rawBody && typeof rawBody === "object") {
    return rawBody;
  }

  return {};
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

function parseDataUrl(dataUrl) {
  if (typeof dataUrl !== "string" || !dataUrl.startsWith("data:image/")) {
    throw new Error("图片数据格式不正确，请重新选择 jpg 或 png 图片。");
  }

  const match = dataUrl.match(/^data:(image\/(?:png|jpeg|jpg));base64,(.+)$/);
  if (!match) {
    throw new Error("只支持 jpg、jpeg、png 图片。");
  }

  const mimeType = match[1] === "image/jpg" ? "image/jpeg" : match[1];
  const buffer = Buffer.from(match[2], "base64");
  if (buffer.length > MAX_IMAGE_SIZE) {
    throw new Error("图片太大了，请上传 8MB 以内的图片。");
  }

  return { buffer, mimeType };
}

function extensionFromMime(mimeType) {
  return mimeType === "image/png" ? "png" : "jpg";
}

async function uploadImageData(app, imageData, fieldName) {
  if (!imageData) {
    return "";
  }

  const { buffer, mimeType } = parseDataUrl(imageData);
  const extension = extensionFromMime(mimeType);
  const cloudPath = `campus-safety-agent/${fieldName}-${Date.now()}-${Math.random()
    .toString(16)
    .slice(2)}.${extension}`;

  const uploadResult = await app.uploadFile({
    cloudPath,
    fileContent: buffer,
  });

  const fileID = uploadResult.fileID;
  const tempResult = await app.getTempFileURL({
    fileList: [fileID],
  });

  const item = tempResult.fileList?.[0];
  const tempFileURL = item?.tempFileURL || item?.download_url || "";
  if (!tempFileURL) {
    throw new Error("图片已经上传，但没有生成可访问的临时 URL。");
  }

  return tempFileURL;
}

async function callCoze(cozePayload, debugPayload) {
  const cozeApiUrl = (process.env.COZE_API_URL || DEFAULT_COZE_API_URL).trim();
  const cozeApiToken = (process.env.COZE_API_TOKEN || "").trim();

  if (!cozeApiToken) {
    return jsonResponse(500, {
      ok: false,
      message: "云函数还没有配置 COZE_API_TOKEN，请在 CloudBase 云函数环境变量中填写 Token。",
    });
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5 * 60 * 1000);

  try {
    const cozeResponse = await fetch(cozeApiUrl, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${cozeApiToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(cozePayload),
      signal: controller.signal,
    });

    const responseText = await cozeResponse.text();
    let payload;
    try {
      payload = responseText ? JSON.parse(responseText) : {};
    } catch {
      payload = { answer: responseText };
    }

    if (!cozeResponse.ok) {
      return jsonResponse(cozeResponse.status, {
        ok: false,
        message:
          cozeResponse.status === 404
            ? `Coze 工作流地址没有找到。当前使用的是 ${cozeApiUrl}，请确认接口地址完全一致。`
            : "Coze 工作流调用失败，请检查 Token、图片 URL、输入参数或工作流状态。",
        status: cozeResponse.status,
        coze_error_message: getCozeErrorMessage(payload),
        detail: payload,
        request_preview: cozePayload,
        ...debugPayload,
      });
    }

    const body =
      payload && typeof payload === "object" && !Array.isArray(payload)
        ? { ...payload, ...debugPayload }
        : { answer: String(payload || ""), ...debugPayload };

    return jsonResponse(200, body);
  } catch (error) {
    const isTimeout = error && error.name === "AbortError";
    return jsonResponse(502, {
      ok: false,
      message: isTimeout
        ? "Coze 工作流执行超过 5 分钟，请稍后重试。"
        : "暂时无法连接 Coze 工作流，请稍后再试。",
      detail: error instanceof Error ? error.message : String(error),
      request_preview: cozePayload,
      ...debugPayload,
    });
  } finally {
    clearTimeout(timeout);
  }
}

exports.main = async (event, context) => {
  const body = parseBody(event);
  if (body.isPreflight) {
    return jsonResponse(200, { ok: true });
  }

  try {
    const app = cloudbase.init({
      env: cloudbase.SYMBOL_CURRENT_ENV,
    });

    const imageUrl = body.imageUrl?.trim() || (await uploadImageData(app, body.imageData, "before"));
    const afterImageUrl =
      body.afterImageUrl?.trim() || (body.afterImageData ? await uploadImageData(app, body.afterImageData, "after") : "");
    const childObservation = typeof body.child_observation === "string" ? body.child_observation.trim() : "";

    if (!imageUrl) {
      return jsonResponse(400, {
        ok: false,
        message: "请先上传整改前图片，或填写整改前图片 URL。",
      });
    }

    const cozePayload = {
      image: {
        url: imageUrl,
        file_type: "image",
      },
      child_observation: childObservation,
      after_image: {
        url: afterImageUrl,
        file_type: afterImageUrl ? "image" : "default",
      },
    };

    return callCoze(cozePayload, {
      image_url: imageUrl,
      after_image_url: afterImageUrl || null,
      child_observation: childObservation || null,
      input_mode: body.input_mode || "cloudbase-function",
      cloudbase_request_id: context?.requestId || null,
    });
  } catch (error) {
    return jsonResponse(400, {
      ok: false,
      message: error instanceof Error ? error.message : String(error),
    });
  }
};
