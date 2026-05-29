# 小小校园安全侦探 Coze 工作流版

这是一个 React + Vite + TypeScript + Node.js/Express 项目，用来调用已经部署好的 Coze《小小校园安全侦探》工作流 API。

前端只请求自己的后端接口 `/api/analyze`，Coze API Token 只保存在后端 `server/.env` 中，不会暴露给浏览器。

## 项目结构

```text
campus-safety-agent/
  client/
    src/
      App.tsx
      components/
      services/
    package.json
  server/
    index.js
    package.json
    .env.example
  README.md
```

## 安全说明

- 不要把 Coze API Token 写进前端代码。
- 不要创建 `VITE_COZE_API_TOKEN`。
- 前端只请求 `/api/analyze`。
- 后端从 `server/.env` 读取 `COZE_API_TOKEN`，再携带 Token 调用 Coze API。
- 前端主页面只展示 `response.answer`，调试信息默认折叠隐藏。

## 配置后端 Token

进入后端目录：

```bash
cd server
```

复制环境变量示例：

```bash
copy .env.example .env
```

把 `server/.env` 改成：

```env
COZE_API_URL=https://9jnts5ykd.coze.site/run
COZE_API_TOKEN=你的 Coze API Token
PORT=3001
```

## 启动后端

```bash
cd server
npm install
npm run dev
```

后端地址：

```text
http://localhost:3001
```

健康检查：

```text
http://localhost:3001/api/health
```

## 启动前端

新开一个终端：

```bash
cd client
npm install
npm run dev
```

前端地址：

```text
http://localhost:5173
```

## 如何测试

1. 先启动后端。
2. 再启动前端。
3. 打开 `http://localhost:5173`。
4. 选择模式 A，输入一张公网可访问的图片 URL。
5. 点击“开始安全检查”。
6. 页面主区域只会展示 Coze 返回的 `answer`。
7. 如需查看 `analysis_json`、`feedback_record`、`feedback_id`，展开“调试信息”。

## 图片输入模式

### 模式 A：图片 URL

适合直接测试 Coze 工作流。图片 URL 必须能被 Coze 服务访问。

### 模式 B：本地上传

当前使用 `mockUploadImage` 模拟上传，并返回一个占位图片 URL。后续可以把 `client/src/services/mockUploadImage.ts` 替换为真实图床或对象存储上传逻辑。

## 后端接口

### POST `/api/analyze`

前端请求：

```json
{
  "imageUrl": "图片URL"
}
```

后端转发给 Coze：

```json
{
  "image": {
    "url": "图片URL",
    "file_type": "image"
  }
}
```

## 常见问题

### 前端提示后端没有配置 Token

请检查 `server/.env` 是否存在，以及 `COZE_API_TOKEN` 是否已经填写。

### Coze 调用失败

请检查：

- Token 是否正确。
- `COZE_API_URL` 是否正确。
- 图片 URL 是否公网可访问。
- Coze 工作流是否已发布并可运行。

### npm 命令不可用

请安装 Node.js LTS 版本，并重新打开终端。
