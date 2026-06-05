const DEFAULT_COZE_API_URL = "https://79jnts5ykd.coze.site/run";

export function getCozeConfig() {
  return {
    cozeApiUrl: (process.env.COZE_API_URL || DEFAULT_COZE_API_URL).trim(),
    cozeApiToken: (process.env.COZE_API_TOKEN || "").trim(),
  };
}

export function getCozeErrorMessage(payload) {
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

export async function callCozeWorkflow(cozePayload, extraPayload = {}) {
  const { cozeApiUrl, cozeApiToken } = getCozeConfig();

  if (!cozeApiToken) {
    return {
      statusCode: 500,
      body: {
        ok: false,
        message: "后端还没有配置 COZE_API_TOKEN。请在服务环境变量中填写 Token。",
      },
    };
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
      const cozeErrorMessage = getCozeErrorMessage(payload);
      const message =
        cozeResponse.status === 404
          ? `Coze 工作流地址没有找到。当前后端使用的是 ${cozeApiUrl}，请确认 Coze 发布页面里的接口地址完全一致。`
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

export function buildCozePayload({ imageUrl, afterImageUrl = "", childObservation = "", debugPayload = {} }) {
  const beforeUrl = typeof imageUrl === "string" ? imageUrl.trim() : "";
  const afterUrl = typeof afterImageUrl === "string" ? afterImageUrl.trim() : "";

  if (!beforeUrl) {
    throw new Error("请提供整改前图片。");
  }

  return {
    cozePayload: {
      image: {
        url: beforeUrl,
        file_type: "image",
      },
      child_observation: typeof childObservation === "string" ? childObservation.trim() : "",
      after_image: {
        url: afterUrl,
        file_type: afterUrl ? "image" : "default",
      },
    },
    debugPayload: {
      image_url: beforeUrl,
      after_image_url: afterUrl || null,
      child_observation: typeof childObservation === "string" && childObservation.trim() ? childObservation.trim() : null,
      ...debugPayload,
    },
  };
}
