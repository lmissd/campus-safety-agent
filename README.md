# 小小校园安全侦探 Coze 工作流版

这是一个 React + Vite + TypeScript + Node.js/Express 项目，用来调用已经部署好的 Coze《小小校园安全侦探》升级工作流 API。

前端只请求自己的后端接口 `/api/analyze`，Coze API Token 只保存在后端环境变量中，不会暴露给浏览器。升级版工作流支持“整改前图片 + 小朋友观察 + 整改后图片”，页面会把 Coze 返回结果整理成适合小学低年级小朋友阅读的安全报告。

## 参赛提交建议

根据《AI 智能体开发专项赛》参赛手册，提交资料需要包含源代码或者网络链接、项目基本信息表、项目报告 PPT、报告视频和过程性记录。配置方式应该在 README 或 PPT 中说明，但不建议让评委现场安装 Node.js、填写 Token、启动本地后端和临时通道。

推荐参赛展示方式：

1. 提交源码压缩包或代码仓库，证明项目真实可运行。
2. 额外提交一个稳定的线上访问链接，评委打开网页即可体验。
3. Coze Token 放在部署平台的后端环境变量里，不写进源码。
4. PPT 中说明“前端 -> 自建后端代理 -> Coze 工作流 API”的安全架构。
5. 视频中录制一次完整流程：上传整改前图片、填写观察、可选上传整改后图片、点击安全检查、查看儿童版报告和调试信息。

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
  docs/
    judge_run_guide.md
  package.json
  README.md
```

## 安全说明

- 不要把 Coze API Token 写进前端代码。
- 不要创建 `VITE_COZE_API_TOKEN`。
- 前端只请求 `/api/analyze`。
- 后端从 `server/.env` 或部署平台环境变量读取 `COZE_API_TOKEN`。
- 前端默认只展示儿童版安全报告，`analysis_json`、`feedback_record`、`feedback_id` 放在“调试信息”折叠面板里。

## 本地开发运行

先安装依赖：

```bash
npm run install:all
```

复制后端环境变量文件：

```bash
cd server
copy .env.example .env
```

把 `server/.env` 改成：

```env
COZE_API_URL=https://79jnts5ykd.coze.site/run
COZE_API_TOKEN=你的 Coze API Token
PORT=3001
PUBLIC_BASE_URL=
```

启动后端：

```bash
npm run dev:server
```

新开一个终端，启动前端：

```bash
npm run dev:client
```

访问：

```text
http://localhost:5173
```

## 本地上传图片

Coze 工作流运行在云端，不能直接读取电脑里的本地文件。开发模式下如果要让“本地上传”真正可用，需要给后端开一个临时公网地址：

```bash
npm run dev:tunnel
```

看到健康检查里的 `localUploadReady: true` 后，本地上传图片就可以被 Coze 读取。

健康检查地址：

```text
http://localhost:3001/api/health
```

## 评委体验推荐部署方式

为了让评委不用太多操作，推荐把前端和后端部署成一个 Node.js 应用。

构建前端：

```bash
npm run build
```

启动生产服务：

```bash
npm run start
```

构建后，后端会自动托管 `client/dist`，因此只需要打开后端地址即可访问完整网页：

```text
http://localhost:3001
```

正式部署到云平台后，评委只需要打开你的公网地址，例如：

```text
https://你的项目域名
```

线上环境变量示例：

```env
COZE_API_URL=https://79jnts5ykd.coze.site/run
COZE_API_TOKEN=真实 Token 只填在部署平台后台
PORT=3001
PUBLIC_BASE_URL=https://你的项目域名
```

如果部署平台会自动提供公网域名，`PUBLIC_BASE_URL` 可以不填，后端会尝试从访问请求中推断公网地址。

## CloudBase 稳定链接部署

如果当前 CloudBase 环境是体验版，推荐使用“静态网站托管 + 云函数”：

```text
React H5 静态网页 -> CloudBase 云函数 analyzeSafety -> Coze 工作流
```

这样最终给别人发送的仍然是一个稳定网站链接，Coze Token 只保存在云函数环境变量中。

静态网站托管填写：

```text
项目名称：campus-safety-agent
项目框架：其他
运行时环境：Node.js 18
目标目录：./
安装命令：npm run install:all
构建命令：npm run build
构建产物目录：client/dist
部署路径：/
```

静态网站构建环境变量：

```env
VITE_ANALYZE_API_URL=你的 analyzeSafety 云函数 HTTP 访问地址
```

云函数环境变量：

```env
COZE_API_URL=https://79jnts5ykd.coze.site/run
COZE_API_TOKEN=真实 Token 只填在云函数后台
```

详细步骤见：[docs/cloudbase_static_function_deploy.md](docs/cloudbase_static_function_deploy.md)。

如果 CloudBase 环境支持云托管/CloudBase Run，也可以使用 `Dockerfile` 部署成前后端一体服务。这个是备选方案，不适用于云托管入口灰色不可用的体验版环境。

云托管备选配置：

```text
服务名：campus-safety-agent
部署方式：Dockerfile / 云托管
容器端口：3000
```

环境变量：

```env
COZE_API_URL=https://79jnts5ykd.coze.site/run
COZE_API_TOKEN=真实 Token 只填在 CloudBase 后台
PORT=3000
PUBLIC_BASE_URL=https://CloudBase分配给你的服务域名
```

详细步骤见：[docs/cloudbase_deploy.md](docs/cloudbase_deploy.md)。

## OpenAI/Coze 工作流调用说明

前端提交 `multipart/form-data` 到 `/api/analyze`，后端转换成 Coze 工作流需要的格式：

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

如果没有整改后图片，后端会传：

```json
{
  "url": "",
  "file_type": "default"
}
```

## 比赛材料中可以这样说明配置

PPT 或说明文档中建议写清楚：

- 前端页面负责上传图片、展示工作流进度和儿童版安全报告。
- 后端代理负责保存上传图片、生成可访问图片地址、保护 Coze Token、调用 Coze 工作流。
- Coze 工作流负责多模态图片理解、风险识别、风险等级判断、安全建议生成和反馈记录。
- Token 不放在网页里，避免泄露。
- 评委体验使用线上部署链接，评委不需要填写环境变量。

## 注意事项

本系统只用于儿童安全教育提醒，不替代老师、家长或专业安全检查。高风险场景必须提醒小朋友找老师、家长或其他大人帮忙。
