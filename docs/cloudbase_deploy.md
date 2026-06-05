# CloudBase 稳定链接部署说明

本项目需要后端保护 `COZE_API_TOKEN`，也需要后端处理本地图片上传，所以不要只部署静态网页。推荐部署到 CloudBase 云托管/CloudBase Run，让一个 Node.js 服务同时提供：

- H5 前端页面
- `/api/analyze` 后端代理接口
- `/uploads/...` 上传图片访问地址
- Coze 工作流调用

## 一、控制台上传部署

1. 打开 CloudBase 控制台，进入已经创建好的环境。
2. 选择“云托管”或“服务站”中支持容器/Node 服务的部署入口。
3. 新建服务，服务名建议填写：

```text
campus-safety-agent
```

4. 选择“本地代码上传”或“源码部署”。
5. 上传项目根目录：

```text
D:\vibe_coding_class\饭团\青少年智能体设计大赛\campus-safety-agent
```

6. 构建方式选择 Dockerfile，端口填写：

```text
3000
```

7. 在服务环境变量中填写：

```env
COZE_API_URL=https://79jnts5ykd.coze.site/run
COZE_API_TOKEN=你的真实 Coze Token
PORT=3000
PUBLIC_BASE_URL=https://CloudBase分配给你的服务域名
```

8. 部署成功后，打开 CloudBase 分配的公网访问地址。

## 二、环境变量说明

`COZE_API_TOKEN` 只能填在 CloudBase 后端服务环境变量里，不要写进前端代码，也不要提交到 Git。

`PUBLIC_BASE_URL` 用于本地上传图片后生成公网图片 URL。如果不确定服务域名，可以先部署一次，拿到访问地址后再回到环境变量里补上。

如果没有填写 `PUBLIC_BASE_URL`，后端会尝试根据请求域名自动推断，大多数云托管场景也可以正常工作。

## 三、部署后自检

打开：

```text
https://你的CloudBase域名/api/health
```

确认返回内容里：

```json
{
  "cozeApiConfigured": true,
  "localUploadReady": true,
  "frontendServedByBackend": true
}
```

然后打开首页：

```text
https://你的CloudBase域名
```

测试步骤：

1. 选择“本地上传”。
2. 上传整改前图片。
3. 可选填写“小朋友观察”。
4. 可选上传整改后图片。
5. 点击“开始安全检查”。
6. 等待儿童版安全报告。

## 四、CLI 部署备用命令

如果你已经登录 CloudBase CLI，可以在项目根目录运行：

```bash
tcb cloudrun deploy campus-safety-agent --envId 你的环境ID --port 3000
```

如果 CLI 提示参数名称不同，请以当前 CLI 输出为准，关键配置是：

- 服务名：`campus-safety-agent`
- 代码目录：项目根目录
- Dockerfile：`Dockerfile`
- 容器端口：`3000`
- 环境变量：`COZE_API_URL`、`COZE_API_TOKEN`、`PORT`、`PUBLIC_BASE_URL`

## 五、给别人访问的稳定链接

部署完成后，把 CloudBase 服务的公网域名发给别人即可。这个链接支持电脑浏览器和手机浏览器打开。

示例：

```text
https://campus-safety-agent-xxxxx.service.tcloudbase.com
```
