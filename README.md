# BarberVision 发型参考网站

这是一个给 barbershop 店内使用的发型咨询 demo。页面支持上传客户现场照片，按正面、侧面、后侧三种角度管理预览，选择发型或让系统按客户参数推荐，并通过 Gemini 图片模型生成真实换发型参考图。

## 使用方式

需要用本地服务启动，这样 Gemini API Key 不会暴露在浏览器里：

```bash
GEMINI_API_KEY=你的_gemini_api_key python3 server.py
```

然后访问 `http://127.0.0.1:4173/`。

不要直接用 `file://.../index.html` 打开真实生成 demo。直接打开文件时，浏览器无法访问本地的 Gemini 生成接口，也无法把 HEIC 转成 JPEG。

默认模型是 `gemini-3.1-flash-image`。如果你的 key 暂时没有这个模型权限，可以这样切换：

```bash
GEMINI_API_KEY=你的_gemini_api_key GEMINI_MODEL=gemini-2.5-flash-image python3 server.py
```

## 已实现功能

- 上传单张照片或正面、侧面、后侧三角度照片。
- 支持常见浏览器图片格式；HEIC/HEIF 会通过本地服务转换成 JPEG 后再预览和生成。
- 发型库选择：法式纹理短发、低渐变油头、韩式逗号刘海、美式寸头渐变。
- 系统推荐：根据发量、发质、脸型、每日打理时间推荐发型。
- 发型参数：发量、发质、脸型、打理时间、补充要求。
- 真实生成：把客户照片、发型选择和发质参数提交给本地 Gemini 接口，返回真实换发型图片。
- 本地参考层：生成前会先显示可微调的发型参考层，方便现场沟通位置和比例。
- 下载参考图：优先下载 Gemini 返回的真实生成图；未生成时下载本地参考层效果图。
- AI 提示词：自动生成提交给 Gemini 的图片编辑提示词。

## 本地服务说明

`server.py` 做两件事：

- 提供本地网页访问：`http://127.0.0.1:4173/`
- 提供生成接口：`POST /api/generate-hairstyle`
- 提供 HEIC 转换接口：`POST /api/convert-image`

这个服务只跑在本机，用于 demo。后续部署到 Cloudflare 时，可以把同样的生成逻辑迁移到 Cloudflare Pages Function 或 Worker。

## Cloudflare Pages 部署

项目已经包含 Cloudflare Pages Functions：

- `functions/api/generate-hairstyle.js`：线上 Gemini 图片生成接口。
- `functions/api/convert-image.js`：线上 HEIC 提示接口。Cloudflare 没有 macOS `sips`，线上请上传 JPG、PNG 或 WebP。

Cloudflare Pages 需要配置环境变量：

```text
GEMINI_API_KEY=你的 Gemini API Key
GEMINI_MODEL=gemini-3.1-flash-image
```

如果模型权限不同，可以把 `GEMINI_MODEL` 改成你的 Gemini 图片模型。

推荐部署方式：

1. 把项目推到 GitHub。
2. 在 Cloudflare Dashboard 创建 Pages 项目并连接这个仓库。
3. Build command 留空或使用 `npm run build`。
4. Build output directory 填 `.`。
5. 在 Pages 的环境变量里添加 `GEMINI_API_KEY` 和可选的 `GEMINI_MODEL`。
