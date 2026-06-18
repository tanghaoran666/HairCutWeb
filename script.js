const uploads = new Map();
const styleCards = [...document.querySelectorAll(".style-card")];
const angleTabs = [...document.querySelectorAll(".angle-tab")];
const hairOverlay = document.querySelector("#hair-overlay");
const selectedStyle = document.querySelector("#selected-style");
const matchText = document.querySelector("#match-text");
const styleTags = document.querySelector("#style-tags");
const angleStatus = document.querySelector("#angle-status");
const generationFocus = document.querySelector("#generation-focus");
const mainPreview = document.querySelector("[data-main-preview]");
const generatedPhoto = document.querySelector("#generated-photo");
const generatedImage = document.querySelector("#generated-image");
const resultCaption = document.querySelector("#result-caption");
const aiPrompt = document.querySelector("#ai-prompt");

const inputs = {
  density: document.querySelector("#hair-density"),
  texture: document.querySelector("#hair-texture"),
  face: document.querySelector("#face-shape"),
  care: document.querySelector("#care-time"),
  notes: document.querySelector("#notes"),
  hairX: document.querySelector("#hair-x"),
  hairY: document.querySelector("#hair-y"),
  hairScale: document.querySelector("#hair-scale"),
};

const angleNames = {
  front: "正面",
  side: "侧面",
  back: "后侧",
};

const styleClassByName = {
  法式纹理短发: "crop-texture",
  低渐变油头: "low-fade",
  韩式逗号刘海: "comma",
  美式寸头渐变: "buzz",
};

let currentAngle = "front";
let isGenerating = false;
const generatedResults = new Map();

document.querySelectorAll('input[type="file"]').forEach((input) => {
  input.addEventListener("change", async (event) => {
    const file = event.target.files && event.target.files[0];
    if (!file) return;

    const angle = input.dataset.angle;
    const previous = uploads.get(angle);
    if (previous && previous.url) URL.revokeObjectURL(previous.url);

    currentAngle = angle;
    updateFocus(`正在读取${angleNames[angle]}照片...`);

    try {
      const normalized = await normalizeUploadFile(file);
      const url = normalized.url;
      uploads.set(angle, normalized);
      generatedResults.delete(angle);

      const preview = document.querySelector(`[data-preview="${angle}"]`);
      preview.src = url;
      preview.closest(".upload-tile").classList.add("has-image");

      updateAngles();
      renderAngle();
      updateFocus(normalized.converted ? `已将 HEIC 转为 JPEG，并载入${angleNames[angle]}照片。` : `已载入${angleNames[angle]}照片。`);
    } catch (error) {
      updateFocus(`照片读取失败：${error.message}`);
    }
  });
});

styleCards.forEach((card) => {
  card.addEventListener("click", () => selectStyle(card));
});

angleTabs.forEach((tab) => {
  tab.addEventListener("click", () => {
    currentAngle = tab.dataset.targetAngle;
    renderAngle();
  });
});

document.querySelector("#recommend-button").addEventListener("click", () => {
  const density = inputs.density.value;
  const texture = inputs.texture.value;
  const care = inputs.care.value;

  let recommended = "法式纹理短发";
  if (care === "3 分钟内" && (texture === "粗硬炸" || density === "偏多")) {
    recommended = "美式寸头渐变";
  } else if (care === "愿意造型" && density !== "偏少") {
    recommended = "低渐变油头";
  } else if (texture === "细软塌" || inputs.face.value === "长脸") {
    recommended = "韩式逗号刘海";
  }

  const card = styleCards.find((item) => item.dataset.style === recommended);
  selectStyle(card);
  updateFocus("系统已根据发量、发质、脸型和打理时间推荐该发型。");
});

document.querySelector("#generate-button").addEventListener("click", async () => {
  const upload = getCurrentUpload();
  if (!upload) {
    updateFocus("请先上传至少一张客户现场照片，再生成换发参考。");
    return;
  }

  if (isGenerating) return;

  const current = document.querySelector(".style-card.active");
  const notes = inputs.notes.value.trim();
  const noteText = notes ? `同时满足“${notes}”。` : "优先保持自然、真实、可落地。";
  updateFocus(
    `基于${angleNames[currentAngle]}照片生成 ${current.dataset.style} 效果；保留客户五官、肤色和头型，只调整头发长度、层次、纹理、刘海和边缘。${noteText}`,
  );
  setGenerating(true);

  try {
    const result = await requestGeminiGeneration(upload);
    const imageUrl = `data:${result.image.mimeType};base64,${result.image.data}`;
    generatedResults.set(currentAngle, {
      url: imageUrl,
      mimeType: result.image.mimeType,
      model: result.model,
    });
    generatedImage.src = imageUrl;
    generatedPhoto.classList.add("has-image", "ai-result");
    resultCaption.textContent = `${angleNames[currentAngle]} Gemini 真实生成参考`;
    updateFocus(`Gemini 已生成 ${current.dataset.style} 真实参考图。模型：${result.model}。`);
    animateResult();
  } catch (error) {
    updateFocus(`真实生成失败：${error.message}`);
  } finally {
    setGenerating(false);
  }
});

document.querySelector("#download-button").addEventListener("click", async () => {
  const upload = getCurrentUpload();
  if (!upload) {
    updateFocus("请先上传照片，才能下载换发参考图。");
    return;
  }

  const generated = generatedResults.get(currentAngle);
  const blob = generated ? await fetch(generated.url).then((response) => response.blob()) : await renderCanvasBlob(upload.url);
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `barbervision-${currentAngle}-${Date.now()}.png`;
  link.click();
  URL.revokeObjectURL(link.href);
});

document.querySelector("#copy-prompt-button").addEventListener("click", async () => {
  const text = aiPrompt.value;
  try {
    await navigator.clipboard.writeText(text);
    updateFocus("AI 提示词已复制，可交给后端图像生成接口使用。");
  } catch (error) {
    aiPrompt.focus();
    aiPrompt.select();
    updateFocus("浏览器未允许自动复制，已选中提示词文本。");
  }
});

Object.values(inputs).forEach((input) => {
  input.addEventListener("change", () => {
    applyHairControls();
    updateFocus();
  });
  input.addEventListener("input", () => {
    applyHairControls();
    updateFocus();
  });
});

function selectStyle(card) {
  if (!card) return;
  styleCards.forEach((item) => item.classList.toggle("active", item === card));

  const styleName = card.dataset.style;
  selectedStyle.textContent = styleName;
  matchText.textContent = card.dataset.match;
  styleTags.textContent = card.dataset.tags;

  hairOverlay.className = `hair-overlay ${styleClassByName[styleName]}`;
  updateFocus();
}

function updateAngles() {
  const uploaded = [...uploads.keys()].map((key) => angleNames[key]);
  angleStatus.textContent = uploaded.length ? uploaded.join("、") : "等待上传";

  angleTabs.forEach((tab) => {
    const angle = tab.dataset.targetAngle;
    tab.classList.toggle("active", angle === currentAngle);
    tab.classList.toggle("missing", !uploads.has(angle));
  });
}

function renderAngle() {
  const upload = getCurrentUpload();

  angleTabs.forEach((tab) => {
    tab.classList.toggle("active", tab.dataset.targetAngle === currentAngle);
  });

  if (!upload) {
    mainPreview.innerHTML = `<span>${angleNames[currentAngle]}照片待上传</span>`;
    generatedPhoto.classList.remove("has-image");
    generatedPhoto.classList.remove("ai-result");
    generatedImage.removeAttribute("src");
    resultCaption.textContent = `${angleNames[currentAngle]}新发型参考`;
    updateFocus();
    return;
  }

  mainPreview.innerHTML = `<img src="${upload.url}" alt="客户${angleNames[currentAngle]}照片预览" />`;
  const generated = generatedResults.get(currentAngle);
  generatedImage.src = generated ? generated.url : upload.url;
  generatedPhoto.classList.add("has-image");
  generatedPhoto.classList.toggle("ai-result", Boolean(generated));
  resultCaption.textContent = generated ? `${angleNames[currentAngle]} Gemini 真实生成参考` : `${angleNames[currentAngle]}新发型参考`;
  applyHairControls();
}

function getCurrentUpload() {
  return uploads.get(currentAngle) || null;
}

function applyHairControls() {
  const tuning = getHairTuning();
  const scale = Number(inputs.hairScale.value) / 100;
  generatedPhoto.style.setProperty("--hair-x", `${inputs.hairX.value}px`);
  generatedPhoto.style.setProperty("--hair-y", `${inputs.hairY.value}px`);
  generatedPhoto.style.setProperty("--hair-scale", scale.toString());
  generatedPhoto.style.setProperty("--hair-width-factor", tuning.width.toString());
  generatedPhoto.style.setProperty("--hair-height-factor", tuning.height.toString());
  generatedPhoto.style.setProperty("--hair-opacity", tuning.opacity.toString());
}

function updateFocus(prefix = "") {
  const current = document.querySelector(".style-card.active");
  const base = `发量 ${inputs.density.value}，发质 ${inputs.texture.value}，脸型 ${inputs.face.value}，每日打理 ${inputs.care.value}。`;
  const style = `当前方案为 ${current.dataset.style}，重点处理 ${current.dataset.tags}。`;
  const tuning = `发型层会按${inputs.density.value}和${inputs.texture.value}调整覆盖范围、蓬松度和浓密度。`;
  const angle = uploads.has(currentAngle)
    ? `当前使用${angleNames[currentAngle]}照片。`
    : `当前${angleNames[currentAngle]}照片未上传，可切换到已上传角度或继续上传。`;
  generationFocus.textContent = [prefix, angle, base, style, tuning].filter(Boolean).join(" ");
  aiPrompt.value = buildAiPrompt();
}

function buildAiPrompt() {
  const current = document.querySelector(".style-card.active");
  const notes = inputs.notes.value.trim() || "无额外要求";
  const uploadedAngles = [...uploads.keys()].map((key) => angleNames[key]).join("、") || "尚未上传";

  return [
    "Task: Edit the uploaded customer portrait into a realistic new-hairstyle preview for an in-store barbershop consultation.",
    `输入照片角度：${uploadedAngles}；当前主图：${angleNames[currentAngle]}。`,
    `目标发型：${current.dataset.style}。`,
    `发型标签：${current.dataset.tags}。`,
    `客户参数：发量 ${inputs.density.value}；发质 ${inputs.texture.value}；脸型 ${inputs.face.value}；每日打理 ${inputs.care.value}。`,
    `补充要求：${notes}。`,
    "Preserve the same person, face, skin tone, expression, head pose, camera angle, lighting, clothing, and background.",
    "Only change the hair: length, shape, fringe, texture, volume, sideburns, fade, hairline edge, and styling direction.",
    "The hairstyle must match the stated hair density and texture. Make the hair naturally attached to the head with realistic edges.",
    "Do not change facial features, do not add text, logos, watermarks, hats, glasses, or extra people.",
    "Output one natural photorealistic image suitable for customer confirmation.",
  ].join("\n");
}

async function requestGeminiGeneration(upload) {
  const current = document.querySelector(".style-card.active");
  const imagePayload = await fileToBase64Payload(upload.file);
  const response = await fetch("/api/generate-hairstyle", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      image: imagePayload,
      prompt: buildAiPrompt(),
      angle: currentAngle,
      style: current.dataset.style,
      tags: current.dataset.tags,
      params: {
        density: inputs.density.value,
        texture: inputs.texture.value,
        face: inputs.face.value,
        care: inputs.care.value,
        notes: inputs.notes.value.trim(),
      },
    }),
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail = payload.detail ? ` ${payload.detail}` : "";
    throw new Error(`${payload.error || "Gemini 接口请求失败"}${detail}`);
  }
  if (!payload.image || !payload.image.data) {
    throw new Error("Gemini 没有返回图片。");
  }
  return payload;
}

function fileToBase64Payload(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result);
      const parts = result.split(",");
      resolve({
        mimeType: file.type || "image/png",
        data: parts.length > 1 ? parts[1] : result,
      });
    };
    reader.onerror = () => reject(new Error("读取上传图片失败。"));
    reader.readAsDataURL(file);
  });
}

async function normalizeUploadFile(file) {
  if (!isHeicFile(file)) {
    return {
      file,
      url: URL.createObjectURL(file),
      converted: false,
    };
  }

  const payload = await fileToBase64Payload(file);
  const response = await fetch("/api/convert-image", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      image: {
        mimeType: payload.mimeType,
        data: payload.data,
        filename: file.name,
      },
    }),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || !result.image || !result.image.data) {
    throw new Error(result.error || "HEIC 转 JPEG 失败。请确认使用 python3 server.py 启动本地服务。");
  }

  const convertedFile = base64ToFile(result.image.data, result.image.filename || "converted.jpg", result.image.mimeType || "image/jpeg");
  return {
    file: convertedFile,
    originalFile: file,
    url: URL.createObjectURL(convertedFile),
    converted: true,
  };
}

function isHeicFile(file) {
  const name = file.name.toLowerCase();
  const type = (file.type || "").toLowerCase();
  return name.endsWith(".heic") || name.endsWith(".heif") || type === "image/heic" || type === "image/heif";
}

function base64ToFile(base64, filename, mimeType) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return new File([bytes], filename, { type: mimeType });
}

function setGenerating(nextState) {
  isGenerating = nextState;
  const button = document.querySelector("#generate-button");
  button.disabled = nextState;
  button.textContent = nextState ? "Gemini 生成中..." : "生成换发参考";
  generatedPhoto.classList.toggle("is-generating", nextState);
}

function animateResult() {
  generatedPhoto.animate(
    [
      { transform: "scale(0.985)", filter: "saturate(0.9)" },
      { transform: "scale(1)", filter: "saturate(1.08)" },
    ],
    { duration: 420, easing: "ease-out" },
  );
}

async function renderCanvasBlob(imageUrl) {
  const image = await loadImage(imageUrl);
  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = 1350;
  const ctx = canvas.getContext("2d");

  drawCoverImage(ctx, image, canvas.width, canvas.height);
  drawHairShape(ctx, canvas.width, canvas.height);
  drawFooter(ctx, canvas.width, canvas.height);

  return new Promise((resolve) => canvas.toBlob(resolve, "image/png", 0.95));
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = src;
  });
}

function drawCoverImage(ctx, image, width, height) {
  const sourceRatio = image.width / image.height;
  const targetRatio = width / height;
  let sx = 0;
  let sy = 0;
  let sw = image.width;
  let sh = image.height;

  if (sourceRatio > targetRatio) {
    sw = image.height * targetRatio;
    sx = (image.width - sw) / 2;
  } else {
    sh = image.width / targetRatio;
    sy = (image.height - sh) / 2;
  }

  ctx.drawImage(image, sx, sy, sw, sh, 0, 0, width, height);
}

function drawHairShape(ctx, width, height) {
  const current = document.querySelector(".style-card.active").dataset.style;
  const tuning = getHairTuning();
  const scale = Number(inputs.hairScale.value) / 100;
  const x = width / 2 + Number(inputs.hairX.value) * 3.2;
  const y = height * 0.16 + Number(inputs.hairY.value) * 3.2;
  const hairWidth = width * 0.43 * scale * tuning.width;
  const hairHeight = height * 0.16 * scale * tuning.height;

  ctx.save();
  ctx.globalAlpha = tuning.opacity;
  const gradient = ctx.createLinearGradient(x - hairWidth / 2, y, x + hairWidth / 2, y + hairHeight);
  gradient.addColorStop(0, "#15191c");
  gradient.addColorStop(0.55, "#303941");
  gradient.addColorStop(1, "#59636a");
  ctx.fillStyle = gradient;

  ctx.beginPath();
  if (current === "美式寸头渐变") {
    roundedHair(ctx, x, y + hairHeight * 0.15, hairWidth * 0.9, hairHeight * 0.62, 0.42);
  } else if (current === "低渐变油头") {
    roundedHair(ctx, x, y, hairWidth * 0.95, hairHeight * 0.82, 0.35);
    ctx.fill();
    ctx.globalAlpha = 0.35;
    ctx.fillRect(x - hairWidth * 0.35, y + hairHeight * 0.48, hairWidth * 0.7, hairHeight * 0.2);
    ctx.restore();
    return;
  } else if (current === "韩式逗号刘海") {
    roundedHair(ctx, x, y, hairWidth, hairHeight, 0.48);
    ctx.moveTo(x + hairWidth * 0.12, y + hairHeight * 0.42);
    ctx.quadraticCurveTo(x + hairWidth * 0.28, y + hairHeight * 0.72, x + hairWidth * 0.05, y + hairHeight * 0.88);
  } else {
    roundedHair(ctx, x, y, hairWidth, hairHeight * 0.9, 0.44);
  }
  ctx.fill();

  ctx.globalAlpha = 0.28;
  ctx.strokeStyle = "#f4f0e8";
  ctx.lineWidth = 5;
  for (let index = -3; index <= 3; index += 1) {
    ctx.beginPath();
    ctx.moveTo(x + index * hairWidth * 0.09, y + hairHeight * 0.15);
    ctx.quadraticCurveTo(
      x + index * hairWidth * 0.12,
      y + hairHeight * 0.42,
      x + index * hairWidth * 0.04,
      y + hairHeight * 0.72,
    );
    ctx.stroke();
  }
  ctx.restore();
}

function roundedHair(ctx, x, y, width, height, curve) {
  const left = x - width / 2;
  const right = x + width / 2;
  const bottom = y + height;
  ctx.moveTo(left, bottom);
  ctx.quadraticCurveTo(left + width * 0.08, y + height * curve, x, y);
  ctx.quadraticCurveTo(right - width * 0.08, y + height * curve, right, bottom);
  ctx.lineTo(left, bottom);
}

function getHairTuning() {
  const tuning = {
    width: 1,
    height: 1,
    opacity: 0.9,
  };

  if (inputs.density.value === "偏少") {
    tuning.width *= 0.9;
    tuning.height *= 0.92;
    tuning.opacity *= 0.82;
  }
  if (inputs.density.value === "偏多") {
    tuning.width *= 1.08;
    tuning.height *= 1.06;
    tuning.opacity *= 1.04;
  }
  if (inputs.density.value === "顶部稀疏") {
    tuning.width *= 0.94;
    tuning.height *= 0.86;
    tuning.opacity *= 0.72;
  }
  if (inputs.texture.value === "细软塌") {
    tuning.height *= 0.88;
  }
  if (inputs.texture.value === "粗硬炸") {
    tuning.width *= 1.04;
    tuning.height *= 1.12;
  }
  if (inputs.texture.value === "自然卷" || inputs.texture.value === "轻微沙发") {
    tuning.width *= 1.03;
    tuning.height *= 1.08;
  }

  tuning.opacity = Math.min(tuning.opacity, 0.96);
  return tuning;
}

function drawFooter(ctx, width, height) {
  const current = document.querySelector(".style-card.active").dataset.style;
  ctx.fillStyle = "rgba(255, 255, 255, 0.9)";
  ctx.fillRect(0, height - 96, width, 96);
  ctx.fillStyle = "#1f2428";
  ctx.font = "700 34px sans-serif";
  ctx.fillText(`${current} / ${angleNames[currentAngle]}`, 42, height - 52);
  ctx.fillStyle = "#68727a";
  ctx.font = "24px sans-serif";
  ctx.fillText(`${inputs.density.value} · ${inputs.texture.value} · ${inputs.face.value}`, 42, height - 20);
}

updateAngles();
renderAngle();
applyHairControls();
updateFocus();
