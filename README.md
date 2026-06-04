# 小小校园安全侦探 Coze 工作流版

这是一个 React + Vite + TypeScript + Node.js/Express 项目，用来调用已经部署好的 Coze《小小校园安全侦探》升级工作流 API。

前端只请求自己的后端接口 `/api/analyze`，Coze API Token 只保存在后端 `server/.env` 中，不会暴露给浏览器。新版工作流支持“整改前图片 + 小朋友观察 + 整改后图片”。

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
COZE_API_URL=https://79jnts5ykd.coze.site/run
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

## 启动本地上传所需的公网临时通道

Coze 工作流运行在云端，不能直接读取你电脑里的本地图片。因此本地上传模式会先把图片传到后端，再通过 Cloudflare 临时通道生成一个公网图片 URL 给 Coze 读取。

后端启动后，再新开一个终端运行：

```bash
cd server
npm run tunnel
```

看到 `Cloudflare 临时公网地址已启动` 后，不要关闭这个窗口。健康检查里如果出现：

```json
{
  "localUploadReady": true
}
```

说明本地上传模式已经可以真正使用。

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
2. 如果要使用本地上传，再启动 `npm run tunnel`。
3. 再启动前端。
4. 打开 `http://localhost:5173`。
5. 模式 A：输入公网可访问的整改前图片 URL，也可以填写整改后图片 URL。
6. 模式 B：选择本地 jpg、jpeg、png 整改前图片，也可以选择整改后图片。
7. 可选填写“小朋友观察”。
8. 点击“开始安全检查”。
9. 页面主区域只会展示 Coze 返回的 `answer`。
10. 如需查看 `analysis_json`、`feedback_record`、`feedback_id` 或请求预览，展开“调试信息”。

## 图片输入模式

### 模式 A：图片 URL

适合直接测试 Coze 工作流。图片 URL 必须能被 Coze 服务访问。

### 模式 B：本地上传

本地图片会先上传到后端 `server/uploads/`，后端再用 Cloudflare 临时通道生成公网图片 URL，并调用 Coze 工作流分析。

比赛或演示时，请保持 `npm run tunnel` 的窗口打开。后续如果接入正式图床或对象存储，可以用固定的 `PUBLIC_BASE_URL` 或替换上传逻辑。

## 后端接口

### POST `/api/analyze`

前端使用 `multipart/form-data` 请求，可以上传本地图片，也可以提交 URL。

可提交字段：

```text
image: 整改前图片文件，可选其一
imageUrl: 整改前图片 URL，可选其一
child_observation: 小朋友观察文字，可不填
after_image: 整改后图片文件，可不填
afterImageUrl: 整改后图片 URL，可不填
```

后端转发给 Coze：

```json
{
  "image": {
    "url": "整改前图片URL",
    "file_type": "image"
  },
  "child_observation": "小朋友观察文字",
  "after_image": {
    "url": "整改后图片URL",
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
- 如果使用本地上传，`npm run tunnel` 是否正在运行。

如果页面显示 404，请重点检查 Coze API 地址是否完全一致。本项目当前默认地址是：

```text
https://79jnts5ykd.coze.site/run
```

如果页面提示 URL 不可访问、SSL 超时或 network error，说明后端已经连到 Coze，但 Coze 云端无法访问你输入的那张图片。请换一张稳定的公网图片 URL 测试。

### npm 命令不可用

请安装 Node.js LTS 版本，并重新打开终端。
