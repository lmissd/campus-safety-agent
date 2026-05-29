import cors from "cors";
import "dotenv/config";
import express from "express";

const app = express();

const PORT = Number(process.env.PORT || 3001);
const COZE_API_URL = process.env.COZE_API_URL || "https://9jnts5ykd.coze.site/run";
const COZE_API_TOKEN = process.env.COZE_API_TOKEN || "";

app.use(
  cors({
    origin: ["http://localhost:5173", "http://127.0.0.1:5173"],
  }),
);
app.use(express.json({ limit: "1mb" }));

app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    service: "campus-safety-agent-server",
    cozeApiConfigured: Boolean(COZE_API_TOKEN),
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
      return res.status(cozeResponse.status).json({
        ok: false,
        message: "Coze 工作流调用失败，请检查 Token、图片 URL 或工作流状态。",
        status: cozeResponse.status,
        detail: payload,
      });
    }

    return res.json(payload);
  } catch (error) {
    return res.status(502).json({
      ok: false,
      message: "暂时无法连接 Coze 工作流，请稍后再试。",
      detail: error instanceof Error ? error.message : String(error),
    });
  }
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
