# CloudBase 体验版部署：静态网站托管 + 云函数

这个方案适合当前 CloudBase 体验版环境。最终别人只需要打开一个网站链接，但后台会有一个云函数负责保护 Coze Token 并调用 Coze 工作流。

## 一、最终结构

```text
用户打开静态网站链接
  -> React H5 页面
  -> 调用 CloudBase 云函数 analyzeSafety
  -> 云函数上传图片到云存储并生成临时 URL
  -> 云函数携带 COZE_API_TOKEN 调用 Coze 工作流
  -> 返回儿童版安全报告
```

## 二、先部署云函数

进入 CloudBase 控制台：

```text
云函数 / 函数管理 -> 新建云函数
```

填写：

```text
函数名称：analyzeSafety
运行环境：Node.js 18
代码上传方式：本地上传 / 文件夹上传 / ZIP 上传
```

上传目录：

```text
cloudbase/functions/analyzeSafety
```

云函数环境变量：

```env
COZE_API_URL=https://79jnts5ykd.coze.site/run
COZE_API_TOKEN=你的真实 Coze Token
```

部署后，给云函数开启 HTTP 访问或 HTTP 触发器，得到一个公网访问地址。

这个地址通常类似：

```text
https://你的环境域名/你的HTTP路径/analyzeSafety
```

把这个地址记下来，下一步要填到前端构建环境变量里。

## 三、再部署静态网站

进入：

```text
网站托管 -> 文件上传部署
```

上传整个项目压缩包，或者选择当前项目目录。

表单填写：

```text
项目名称：campus-safety-agent
项目框架：其他
运行时环境：Node.js / Node.js 18
目标目录：./
安装命令：npm run install:all
构建命令：npm run build
构建产物目录：client/dist
部署路径：/
```

高级配置里的环境变量填写：

```env
VITE_ANALYZE_API_URL=你的 analyzeSafety 云函数 HTTP 访问地址
```

注意：这里不要填写 `COZE_API_TOKEN`。Token 只放在云函数环境变量里。

## 四、部署后测试

打开静态网站托管生成的网址：

```text
https://你的静态网站域名
```

测试：

1. 选择“本地上传”。
2. 上传整改前图片。
3. 可选填写“小朋友观察”。
4. 点击“开始安全检查”。
5. 等待儿童版安全报告。

如果网页能打开但点击后报错，请检查：

- 云函数 HTTP 地址是否填到了 `VITE_ANALYZE_API_URL`
- 云函数是否配置了 `COZE_API_TOKEN`
- 云函数是否开启 HTTP 访问
- 云函数是否有云存储权限
- Coze API 地址是否仍是 `https://79jnts5ykd.coze.site/run`

## 五、给评委/别人使用

只需要发送静态网站托管生成的网址。用户不需要知道云函数地址，也不需要配置 Token。
