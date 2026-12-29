/* Trích xuất thông tin thửa đất từ PDF - ứng dụng tĩnh, không có máy chủ. */
"use strict";

const LAND_CODES = new Set([
  "LUC", "LUK", "LUN", "CLN", "HNK", "BHK", "NHK", "NTS", "LMU",
  "ONT", "ODT", "DGT", "DTL", "DTT", "DGD", "DCH", "DRA", "DTS",
  "DNL", "DCT", "DKV", "DCS", "SKC", "SKX", "SKN", "TMD", "CQP",
  "CAN", "RSX", "RPH", "RDD", "RSM", "MNC", "SON", "BCS", "DGT"
]);

const PERSON_PREFIX = /\b(?:Nguyễn|Nguyen|Trần|Tran|Phạm|Pham|Lê|Le|Hoàng|Hoang|Vũ|Vu|Võ|Vo|Đỗ|Do|Bùi|Bui|Đinh|Dinh|Đặng|Dang|Dương|Duong|Hà|Ha|Hồ|Ho|Nông|Nong|Tạ|Ta|Mai|Lương|Luong|Chu|Trịnh|Trinh|Lý|Ly|Đoàn|Doan|Phan|Tô|To|Cao|Quách|Quach|Lưu|Luu)\s+\S+/iu;
const AREA_PATTERN = /\b\d{1,7}(?:[,.]\d{1,2})\b/;

const state = {
  pdf: null, fileName: "", pageNum: 1, baseScale: 1, zoom: 1,
  currentPage: null, rendering: null, selection: null, dragStart: null,
  rows: [], nextId: 1, busy: false, lastOcrText: ""
};
const ui = {};

function initializeApp() {
  for (const id of ["dropZone", "pdfFile", "fileMeta", "pageSelect", "sheetNumber", "scanBtn",
    "progressPanel", "progressText", "progressPercent", "progressBar", "statusMessage",
    "viewer", "emptyPreview", "canvasHost", "pdfCanvas", "selectionRect", "regionInfo",
    "zoomOut", "zoomIn", "zoomValue", "resetSelection", "appendRows", "useVietnamese", "tableBody",
    "recordSummary", "addRow", "downloadCsv", "downloadExcel", "clearRows", "ocrLog", "ocrText"]) {
    ui[id] = document.getElementById(id);
  }

  ui.dropZone.addEventListener("click", () => ui.pdfFile.click());
  ui.dropZone.addEventListener("keydown", e => {
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); ui.pdfFile.click(); }
  });
  ui.dropZone.addEventListener("dragover", e => { e.preventDefault(); ui.dropZone.classList.add("is-dragover"); });
  ui.dropZone.addEventListener("dragleave", () => ui.dropZone.classList.remove("is-dragover"));
  ui.dropZone.addEventListener("drop", e => {
    e.preventDefault(); ui.dropZone.classList.remove("is-dragover");
    if (e.dataTransfer.files.length) loadFile(e.dataTransfer.files[0]);
  });
  ui.pdfFile.addEventListener("change", e => {
    if (e.target.files.length) loadFile(e.target.files[0]);
  });
  ui.pageSelect.addEventListener("change", async () => {
    state.pageNum = Number(ui.pageSelect.value);
    state.selection = null;
    await renderPreview();
  });
  ui.zoomIn.addEventListener("click", () => changeZoom(1.4));
  ui.zoomOut.addEventListener("click", () => changeZoom(1 / 1.4));
  ui.resetSelection.addEventListener("click", () => { state.selection = null; paintSelection(); });
  ui.pdfCanvas.addEventListener("pointerdown", startSelection);
  ui.pdfCanvas.addEventListener("pointermove", updateSelection);
  ui.pdfCanvas.addEventListener("pointerup", finishSelection);
  ui.pdfCanvas.addEventListener("pointercancel", finishSelection);
  ui.scanBtn.addEventListener("click", extractData);
  ui.addRow.addEventListener("click", () => {
    state.rows.push(newRow({sheet: ui.sheetNumber.value.trim()}));
    renderTable();
  });
  ui.downloadCsv.addEventListener("click", exportCsv);
  ui.downloadExcel.addEventListener("click", exportExcel);
  ui.clearRows.addEventListener("click", () => {
    if (state.rows.length && window.confirm("Xóa toàn bộ các dòng trong bảng hiện tại?")) {
      state.rows = []; renderTable(); setStatus("Đã xóa bảng dữ liệu.");
    }
  });
  renderTable();
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initializeApp);
else initializeApp();

function setStatus(message, type = "") {
  ui.statusMessage.textContent = message;
  ui.statusMessage.className = "status-message" + (type ? " " + type : "");
}

function setProgress(percent, message) {
  const p = Math.min(100, Math.max(0, Math.round(percent)));
  ui.progressPanel.hidden = false;
  ui.progressBar.style.width = p + "%";
  ui.progressPercent.textContent = p + "%";
  if (message) ui.progressText.textContent = message;
}

function setBusy(busy) {
  state.busy = busy;
  ui.scanBtn.disabled = busy || !state.pdf;
  ui.scanBtn.textContent = busy ? "Đang nhận dạng, vui lòng đợi…" : "↗  Xuất dữ liệu";
  ui.pageSelect.disabled = busy || !state.pdf;
  ui.pdfFile.disabled = busy;
  ui.zoomIn.disabled = busy || !state.pdf;
  ui.zoomOut.disabled = busy || !state.pdf;
  ui.resetSelection.disabled = busy || !state.selection;
}

async function loadFile(file) {
  if (state.busy) return;
  if (!file || (!file.name.toLowerCase().endsWith(".pdf") && file.type !== "application/pdf")) {
    setStatus("Vui lòng chọn đúng file PDF.", "error"); return;
  }
  if (typeof pdfjsLib === "undefined") {
    setStatus("Chưa tải được thư viện PDF.js. Hãy kiểm tra kết nối Internet và tải lại trang.", "error"); return;
  }
  setBusy(true);
  setStatus("Đang mở bản đồ PDF…");
  try {
    pdfjsLib.GlobalWorkerOptions.workerSrc = new URL("vendor/pdf.worker.min.mjs", document.baseURI).href;
    const bytes = new Uint8Array(await file.arrayBuffer());
    const newPdf = await pdfjsLib.getDocument({data: bytes}).promise;
    if (state.pdf) await state.pdf.destroy().catch(() => {});
    state.pdf = newPdf;
    state.fileName = file.name;
    state.pageNum = 1;
    state.selection = null;
    state.rows = [];
    state.lastOcrText = "";
    ui.ocrLog.hidden = true;
    ui.pageSelect.innerHTML = "";
    for (let page = 1; page <= newPdf.numPages; page++) {
      const option = document.createElement("option");
      option.value = String(page);
      option.textContent = `Trang ${page}`;
      ui.pageSelect.append(option);
    }
    ui.fileMeta.textContent = `${file.name} · ${(file.size / (1024 * 1024)).toFixed(2)} MB · ${newPdf.numPages} trang`;
    const firstPage = await newPdf.getPage(1);
    state.baseScale = Math.min(1.25, Math.max(.4, (ui.viewer.clientWidth - 25) / firstPage.getViewport({scale: 1}).width));
    state.zoom = 1;
    await renderPreview();
    renderTable();
    setStatus("Đã nạp bản đồ. Nhấn “Xuất dữ liệu” để nhận dạng toàn trang hoặc kéo khoanh vùng và chọn chế độ quét vùng.", "success");
  } catch (error) {
    setStatus("Không mở được file PDF: " + readableError(error), "error");
  } finally {
    setBusy(false);
  }
}

async function renderPreview() {
  if (!state.pdf) return;
  if (state.rendering) {
    state.rendering.cancel();
    try { await state.rendering.promise; } catch (_) { /* lần render trước đã hủy */ }
  }
  try {
    const page = await state.pdf.getPage(state.pageNum);
    state.currentPage = page;
    const viewport = page.getViewport({scale: state.baseScale * state.zoom});
    const canvas = ui.pdfCanvas;
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext("2d", {alpha: false});
    state.rendering = page.render({canvasContext: ctx, viewport});
    await state.rendering.promise;
    ui.emptyPreview.hidden = true;
    ui.canvasHost.hidden = false;
    ui.zoomValue.textContent = Math.round(state.zoom * 100) + "%";
    paintSelection();
  } catch (error) {
    if (error?.name !== "RenderingCancelledException") setStatus("Lỗi hiển thị bản đồ: " + readableError(error), "error");
  } finally { state.rendering = null; }
}

async function changeZoom(factor) {
  if (state.busy || !state.pdf) return;
  state.zoom = Math.min(6, Math.max(.55, state.zoom * factor));
  await renderPreview();
}

function normalizedPoint(e) {
  const rect = ui.pdfCanvas.getBoundingClientRect();
  return {
    x: Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width)),
    y: Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height))
  };
}

function boundsBetween(a, b) {
  return {x0: Math.min(a.x, b.x), y0: Math.min(a.y, b.y), x1: Math.max(a.x, b.x), y1: Math.max(a.y, b.y)};
}

function startSelection(e) {
  if (state.busy || !state.pdf || e.button !== 0) return;
  e.preventDefault();
  state.dragStart = normalizedPoint(e);
  state.selection = null;
  ui.pdfCanvas.setPointerCapture(e.pointerId);
  paintSelection();
}

function updateSelection(e) {
  if (!state.dragStart) return;
  state.selection = boundsBetween(state.dragStart, normalizedPoint(e));
  paintSelection();
}

function finishSelection(e) {
  if (!state.dragStart) return;
  state.selection = boundsBetween(state.dragStart, normalizedPoint(e));
  state.dragStart = null;
  if ((state.selection.x1 - state.selection.x0) < .01 || (state.selection.y1 - state.selection.y0) < .01) state.selection = null;
  if (state.selection) document.querySelector('input[name="scanMode"][value="region"]').checked = true;
  paintSelection();
}

function paintSelection() {
  const s = state.selection;
  const rect = ui.selectionRect;
  rect.hidden = !s;
  ui.resetSelection.disabled = !s || state.busy;
  if (!s) { ui.regionInfo.textContent = "Chưa chọn vùng"; return; }
  rect.style.left = (s.x0 * 100) + "%";
  rect.style.top = (s.y0 * 100) + "%";
  rect.style.width = ((s.x1 - s.x0) * 100) + "%";
  rect.style.height = ((s.y1 - s.y0) * 100) + "%";
  ui.regionInfo.textContent = `Đã khoanh ${Math.round((s.x1 - s.x0) * 100)}% chiều rộng × ${Math.round((s.y1 - s.y0) * 100)}% chiều cao`;
}

function newRow(data = {}) {
  return {
    id: state.nextId++, sheet: data.sheet ?? "", parcel: data.parcel ?? "",
    owner: data.owner ?? "", area: data.area ?? "", land: data.land ?? "",
    confidence: data.confidence ?? 0, pageNum: data.pageNum ?? state.pageNum,
    pos: data.pos ?? null
  };
}

async function extractData() {
  if (!state.pdf || state.busy) return;
  const scanMode = document.querySelector('input[name="scanMode"]:checked').value;
  if (scanMode === "region" && !state.selection) {
    setStatus("Anh đang chọn chế độ quét vùng. Hãy kéo chuột khoanh vùng trên bản đồ, hoặc chuyển sang “Toàn bộ trang PDF”.", "warning"); return;
  }
  const useRegion = scanMode === "region" ? state.selection : null;
  setBusy(true);
  setProgress(1, "Đang phân tích bản đồ…");
  setStatus("Đang nhận dạng chữ và thông tin các thửa đất. Vui lòng giữ trang mở.");
  try {
    const page = await state.pdf.getPage(state.pageNum);
    let lines = await extractPdfTextLines(page);
    let origin = "văn bản PDF";
    let candidates = parseLandRecords(lines, state.pageNum);
    // Các bản PDF xuất từ phần mềm vẽ địa chính thường không có text layer.
    // Nếu trích xuất trực tiếp không có đủ kết quả, chạy OCR từ ảnh.
    if (candidates.length === 0 || lines.length < 4 || useRegion) {
      if (typeof Tesseract === "undefined") throw new Error("Không tải được Tesseract.js. Kiểm tra Internet rồi tải lại trang.");
      origin = "OCR hình ảnh";
      lines = await recognizePdfPage(page, useRegion);
      candidates = parseLandRecords(lines, state.pageNum);
    }
    state.lastOcrText = lines.map(line => line.text).join("\n");
    ui.ocrText.textContent = state.lastOcrText || "Không nhận dạng được chữ trong phạm vi đã chọn.";
    ui.ocrLog.hidden = false;

    if (!ui.appendRows.checked) state.rows = [];
    let added = 0;
    for (const c of candidates) {
      if (isDuplicate(c, state.rows)) continue;
      state.rows.push(newRow({...c, sheet: ui.sheetNumber.value.trim()}));
      added++;
    }
    renderTable();
    setProgress(100, "Đã hoàn thành");
    if (!added) {
      setStatus("Chưa tìm được dòng thửa đất đủ thông tin bằng " + origin + ". Hãy phóng to, khoanh một vùng chứa ít thửa rồi quét lại; anh cũng có thể thêm dòng thủ công. Xem mục “Chữ OCR” để biết phần nhận dạng được.", "warning");
    } else {
      setStatus(`Đã nhận diện và thêm ${added} dòng từ ${origin}. Vui lòng đối chiếu số thửa, tên người sử dụng và diện tích với bản đồ trước khi tải Excel.`, "success");
    }
  } catch (error) {
    setStatus("Không hoàn thành nhận dạng: " + readableError(error), "error");
  } finally {
    setBusy(false);
    window.setTimeout(() => { ui.progressPanel.hidden = true; }, 1800);
  }
}

async function extractPdfTextLines(page) {
  const content = await page.getTextContent();
  const rows = [];
  for (const item of content.items || []) {
    const text = item.str?.trim();
    if (!text) continue;
    const x = item.transform[4], y = page.view[3] - item.transform[5];
    rows.push({text, x0: x, y0: y, x1: x + (item.width || text.length * 5), y1: y + (item.height || 9), confidence: 99});
  }
  return rows;
}

async function recognizePdfPage(page, region) {
  const scale = 6;
  const viewport = page.getViewport({scale});
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  const ctx = canvas.getContext("2d", {alpha: false, willReadFrequently: true});
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  setProgress(7, "Đang tạo ảnh độ phân giải cao…");
  await page.render({canvasContext: ctx, viewport}).promise;

  const x0 = region ? Math.floor(region.x0 * canvas.width) : 0;
  const y0 = region ? Math.floor(region.y0 * canvas.height) : 0;
  const x1 = region ? Math.ceil(region.x1 * canvas.width) : canvas.width;
  const y1 = region ? Math.ceil(region.y1 * canvas.height) : canvas.height;
  const width = x1 - x0, height = y1 - y0;
  if (width < 30 || height < 30) throw new Error("Vùng chọn quá nhỏ, hãy khoanh vùng lớn hơn.");

  // Quét toàn trang theo 4 mảnh có phần chồng nhẹ, giúp OCR nhìn rõ chữ nhỏ.
  const columns = region ? (width > 3300 ? 2 : 1) : 2;
  const rowsCount = region ? (height > 2500 ? 2 : 1) : 2;
  const boxes = [];
  for (let row = 0; row < rowsCount; row++) {
    for (let col = 0; col < columns; col++) {
      const overlap = 65;
      const left = Math.max(x0, x0 + Math.floor(col * width / columns) - (col ? overlap : 0));
      const right = Math.min(x1, x0 + Math.ceil((col + 1) * width / columns) + (col < columns - 1 ? overlap : 0));
      const top = Math.max(y0, y0 + Math.floor(row * height / rowsCount) - (row ? overlap : 0));
      const bottom = Math.min(y1, y0 + Math.ceil((row + 1) * height / rowsCount) + (row < rowsCount - 1 ? overlap : 0));
      boxes.push({left, top, width: right - left, height: bottom - top});
    }
  }

  let worker;
  const logger = m => {
    if (m.status === "recognizing text" && typeof m.progress === "number") {
      setProgress(12 + ((currentTile + m.progress) / boxes.length) * 85,
        `Đang nhận diện phần ${currentTile + 1}/${boxes.length}…`);
    }
  };
  let currentTile = 0;
  try {
    const localWorker = new URL("vendor/worker.min.js", document.baseURI).href;
    const localCore = new URL("vendor/core/", document.baseURI).href;
    const localLang = new URL("vendor/lang/", document.baseURI).href;
    const localOptions = {logger, workerPath: localWorker, corePath: localCore,
      langPath: localLang, gzip: true};
    if (ui.useVietnamese.checked) {
      setProgress(10, "Đang tải OCR tiếng Việt…");
      try {
        // Tesseract tải bộ ngôn ngữ qua Internet, còn mã nguồn OCR chạy tại máy.
        worker = await Tesseract.createWorker(["vie", "eng"], 1,
          {logger, workerPath: localWorker, corePath: localCore});
      } catch (_) {
        setProgress(10, "Không tải được tiếng Việt; chuyển sang OCR offline tiếng Anh…");
        worker = await Tesseract.createWorker("eng", 1, localOptions);
      }
    } else {
      setProgress(10, "Đang khởi động OCR offline…");
      worker = await Tesseract.createWorker("eng", 1, localOptions);
    }
    await worker.setParameters({tessedit_pageseg_mode: "11", preserve_interword_spaces: "1"});
    const results = [];
    for (currentTile = 0; currentTile < boxes.length; currentTile++) {
      const box = boxes[currentTile];
      const tile = document.createElement("canvas");
      tile.width = box.width;
      tile.height = box.height;
      const tileContext = tile.getContext("2d", {willReadFrequently: true});
      tileContext.drawImage(canvas, box.left, box.top, box.width, box.height, 0, 0, box.width, box.height);
      enhanceContrast(tileContext, box.width, box.height);
      const result = await worker.recognize(tile, {}, {blocks: true});
      const ocrLines = result.data.blocks
        ? result.data.blocks.flatMap(block => (block.paragraphs || []).flatMap(paragraph => paragraph.lines || []))
        : (result.data.lines || []);
      for (const line of ocrLines) {
        if (!line.text?.trim()) continue;
        results.push({text: line.text.trim(),
          // Chuẩn hóa về đơn vị tọa độ PDF để tránh trùng khi quét nhiều lần.
          x0: (line.bbox.x0 + box.left) / scale, x1: (line.bbox.x1 + box.left) / scale,
          y0: (line.bbox.y0 + box.top) / scale, y1: (line.bbox.y1 + box.top) / scale,
          confidence: line.confidence ?? 0});
      }
      // Phòng trường hợp Tesseract không tạo line-level box.
      if (!ocrLines.length && result.data.text?.trim()) {
        for (const text of result.data.text.split(/\r?\n/).filter(Boolean)) {
          results.push({text, x0: box.left / scale, y0: box.top / scale,
            x1: (box.left + box.width) / scale, y1: (box.top + 20) / scale, confidence: 0});
        }
      }
      tile.width = tile.height = 0;
    }
    return results;
  } finally {
    if (worker) await worker.terminate();
    canvas.width = canvas.height = 0;
  }
}

function enhanceContrast(context, width, height) {
  const image = context.getImageData(0, 0, width, height);
  const pixels = image.data;
  for (let i = 0; i < pixels.length; i += 4) {
    const lum = .299 * pixels[i] + .587 * pixels[i + 1] + .114 * pixels[i + 2];
    const value = lum < 190 ? 0 : 255;
    pixels[i] = pixels[i + 1] = pixels[i + 2] = value;
  }
  context.putImageData(image, 0, 0);
}

function parseLandRecords(lines, pageNum) {
  const clean = lines.map(line => ({...line, text: String(line.text || "").normalize("NFKC").replace(/[|]+/g, "/").replace(/\s+/g, " ").trim()}));
  const candidates = [];
  for (let i = 0; i < clean.length; i++) {
    const line = clean[i];
    const text = line.text.toUpperCase();
    const codeSource = "([A-Z]{2,4}(?:\\s*\\+\\s*[A-Z]{2,4})?)";
    const compactRegex = new RegExp("\\b" + codeSource + "\\s+([0-9]{1,4})\\s*[/]\\s*([0-9]{1,7}(?:[,.][0-9]{1,2})?)", "g");
    let match;
    let foundCompact = false;
    while ((match = compactRegex.exec(text)) !== null) {
      const code = normalizeCode(match[1]);
      if (!isLandCode(code)) continue;
      foundCompact = true;
      candidates.push(buildCandidate(code, match[2], match[3], line, clean, pageNum, "compact"));
    }
    if (foundCompact) continue;
    // Dạng phân tầng: "CLN 56" và "320,6" ngay bên dưới.
    const stackedRegex = new RegExp("\\b" + codeSource + "\\s+([0-9]{1,4})\\b", "g");
    while ((match = stackedRegex.exec(text)) !== null) {
      const code = normalizeCode(match[1]);
      if (!isLandCode(code)) continue;
      const near = findAreaBelow(line, clean, i);
      if (!near) continue;
      candidates.push(buildCandidate(code, match[2], near.area, line, clean, pageNum, "stacked"));
    }
  }
  return dedupeCandidates(candidates);
}

function normalizeCode(code) { return code.replace(/\s/g, "").toUpperCase(); }
function isLandCode(code) { return code.split("+").every(part => LAND_CODES.has(part)); }

function findAreaBelow(upper, lines, upperIndex) {
  const centerX = (upper.x0 + upper.x1) / 2;
  const height = Math.max(3, upper.y1 - upper.y0);
  const maxDistance = Math.max(22, height * 3);
  const candidates = [];
  for (let j = 0; j < lines.length; j++) {
    if (j === upperIndex) continue;
    const lower = lines[j];
    const dy = lower.y0 - upper.y1;
    if (dy < -5 || dy > maxDistance) continue;
    if (/[A-Za-zÀ-ỹĐđ]{3,}/u.test(lower.text)) continue;
    const area = lower.text.match(AREA_PATTERN);
    if (!area) continue;
    const centerLower = (lower.x0 + lower.x1) / 2;
    const dx = Math.abs(centerLower - centerX);
    if (dx > Math.max(26, (upper.x1 - upper.x0) * 1.7)) continue;
    candidates.push({area: area[0], score: dy + dx * .35});
  }
  candidates.sort((a, b) => a.score - b.score);
  return candidates[0] || null;
}

function buildCandidate(land, parcel, area, line, lines, pageNum, pattern) {
  const center = {x: (line.x0 + line.x1) / 2, y: (line.y0 + line.y1) / 2};
  const height = Math.max(3, line.y1 - line.y0);
  let owner = "", ownerDistance = Infinity;
  for (const person of lines) {
    if (!PERSON_PREFIX.test(person.text) || person.text.length > 80) continue;
    const pCenter = {x: (person.x0 + person.x1) / 2, y: (person.y0 + person.y1) / 2};
    const dx = pCenter.x - center.x, dy = pCenter.y - center.y;
    const dist = Math.hypot(dx, dy);
    if (dist < ownerDistance && dist < Math.max(42, height * 4.5)) {
      ownerDistance = dist; owner = person.text;
    }
  }
  return {land, parcel, area, owner, pos: center, pageNum,
    confidence: (line.confidence ?? 60) * (pattern === "stacked" ? .72 : 1) * (owner ? 1 : .85)};
}

function dedupeCandidates(candidates) {
  const distinct = [];
  for (const c of candidates) {
    if (isDuplicate(c, distinct)) continue;
    distinct.push(c);
  }
  return distinct;
}

function isDuplicate(candidate, rows) {
  return rows.some(row => {
    if (String(candidate.parcel) !== String(row.parcel) || candidate.land !== row.land ||
      normalizeArea(candidate.area) !== normalizeArea(row.area) || candidate.pageNum !== row.pageNum) return false;
    if (!candidate.pos || !row.pos) return true;
    return Math.hypot(candidate.pos.x - row.pos.x, candidate.pos.y - row.pos.y) < 28;
  });
}

function normalizeArea(area) { return String(area).replace(/\s/g, "").replace(/\./g, ","); }

function renderTable() {
  ui.tableBody.replaceChildren();
  for (let i = 0; i < state.rows.length; i++) {
    const row = state.rows[i];
    const tr = document.createElement("tr");
    if (row.confidence > 0 && (row.confidence < 65 || !row.owner)) {
      tr.classList.add("row-review");
      tr.title = "Dòng cần kiểm tra lại trên bản đồ gốc";
    }
    const index = document.createElement("td"); index.textContent = String(i + 1); tr.append(index);
    for (const [field, label] of [["sheet", "Tờ bản đồ"], ["parcel", "Số thửa"],
      ["owner", "Người sử dụng"], ["area", "Diện tích"], ["land", "Loại đất"]]) {
      const cell = document.createElement("td");
      const input = document.createElement("input");
      input.className = "table-input";
      input.type = "text";
      input.value = row[field];
      input.setAttribute("aria-label", `${label}, dòng ${i + 1}`);
      input.addEventListener("input", () => { row[field] = input.value; });
      cell.append(input); tr.append(cell);
    }
    const action = document.createElement("td");
    const button = document.createElement("button");
    button.className = "delete-row"; button.type = "button";
    button.textContent = "×"; button.title = `Xóa dòng ${i + 1}`;
    button.addEventListener("click", () => { state.rows.splice(i, 1); renderTable(); });
    action.append(button); tr.append(action);
    ui.tableBody.append(tr);
  }
  if (!state.rows.length) {
    const tr = document.createElement("tr"); tr.className = "placeholder-row";
    const td = document.createElement("td"); td.colSpan = 7;
    td.textContent = "Chưa có dữ liệu thửa đất. Hãy chọn PDF và nhấn “Xuất dữ liệu”.";
    tr.append(td); ui.tableBody.append(tr);
  }
  const count = state.rows.length;
  ui.recordSummary.textContent = count
    ? `Đang có ${count} dòng dữ liệu. Có thể nhấp vào ô để sửa; các dòng tô vàng nhạt cần kiểm tra kỹ.`
    : "Chưa có dữ liệu. Sau khi nhận dạng, anh có thể sửa trực tiếp từng ô.";
  ui.downloadCsv.disabled = ui.downloadExcel.disabled = ui.clearRows.disabled = count === 0;
}

function outputRows() {
  return [["STT", "Tờ bản đồ số", "Thửa đất số", "Người sử dụng", "Diện tích", "Loại đất"],
    ...state.rows.map((r, i) => [i + 1, r.sheet, r.parcel, r.owner, r.area, r.land])];
}

function download(blob, filename) {
  const link = document.createElement("a");
  const url = URL.createObjectURL(blob);
  link.href = url; link.download = filename;
  document.body.append(link); link.click(); link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function exportCsv() {
  if (!state.rows.length) return;
  const csv = outputRows().map(row => row.map(cell => {
    let value = String(cell ?? "");
    // Chặn công thức độc hại nếu chuỗi do OCR/người dùng nhập bắt đầu bằng ký hiệu công thức.
    if (/^\s*[=+@-]/.test(value)) value = "'" + value;
    return '"' + value.replace(/"/g, '""') + '"';
  }).join(";")).join("\r\n");
  download(new Blob(["\ufeff", csv], {type: "text/csv;charset=utf-8"}), "bang_du_lieu_thua_dat.csv");
  setStatus("Đã tạo file CSV. Anh có thể mở bằng Excel; bảng vẫn giữ nguyên để tiếp tục hiệu chỉnh.", "success");
}

function exportExcel() {
  if (!state.rows.length) return;
  const xlsxBytes = makeXlsx(outputRows());
  download(new Blob([xlsxBytes], {type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}),
    "bang_du_lieu_thua_dat.xlsx");
  setStatus("Đã tạo file Excel gồm đúng 6 cột. Anh nên kiểm tra lại bảng với bản đồ gốc trước khi sử dụng chính thức.", "success");
}

// Tạo tệp XLSX chuẩn Office Open XML, không phụ thuộc vào thư viện ngoài.
function makeXlsx(data) {
  const xmlEscape = text => String(text ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;")
    .replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
  const areaToNumber = area => {
    const raw = String(area).trim();
    if (/^\d{1,3}(?:\.\d{3})*(?:,\d+)?$|^\d+(?:,\d+)?$/.test(raw)) {
      return Number(raw.replace(/\./g, "").replace(",", "."));
    }
    return null;
  };
  const sheetRows = data.map((row, i) => {
    const cells = row.map((value, j) => {
      const ref = `${String.fromCharCode(65 + j)}${i + 1}`;
      const n = i === 0 ? null : (j === 0 ? i : (j === 4 ? areaToNumber(value) : null));
      if (n !== null) return `<c r="${ref}"><v>${n}</v></c>`;
      return `<c r="${ref}" t="inlineStr"${i === 0 ? ' s="1"' : ""}><is><t xml:space="preserve">${xmlEscape(value)}</t></is></c>`;
    }).join("");
    return `<row r="${i + 1}">${cells}</row>`;
  }).join("");
  const lastRow = data.length;
  const sheetXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<dimension ref="A1:F${lastRow}"/><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A2" sqref="A2"/></sheetView></sheetViews>
<cols><col min="1" max="1" width="9" customWidth="1"/><col min="2" max="3" width="19" customWidth="1"/><col min="4" max="4" width="37" customWidth="1"/><col min="5" max="5" width="19" customWidth="1"/><col min="6" max="6" width="18" customWidth="1"/></cols>
<sheetData>${sheetRows}</sheetData><autoFilter ref="A1:F${lastRow}"/></worksheet>`;
  const files = [
    ["[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`],
    ["_rels/.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ["xl/workbook.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Danh sach thua dat" sheetId="1" r:id="rId1"/></sheets></workbook>`],
    ["xl/_rels/workbook.xml.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ["xl/styles.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Arial"/></font><font><b/><sz val="11"/><name val="Arial"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`],
    ["xl/worksheets/sheet1.xml", sheetXml]
  ];
  return createZip(files);
}

function createZip(entries) {
  const encoder = new TextEncoder();
  const parts = [], directoryParts = [];
  let offset = 0;
  const crcTable = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    crcTable[n] = c >>> 0;
  }
  for (const [fileName, contents] of entries) {
    const name = encoder.encode(fileName);
    const data = encoder.encode(contents);
    let crc = 0xffffffff;
    for (const byte of data) crc = crcTable[(crc ^ byte) & 255] ^ (crc >>> 8);
    crc = (crc ^ 0xffffffff) >>> 0;
    const local = new Uint8Array(30 + name.length);
    const h = new DataView(local.buffer);
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true);
    h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true);
    h.setUint32(14, crc, true); h.setUint32(18, data.length, true);
    h.setUint32(22, data.length, true); h.setUint16(26, name.length, true);
    local.set(name, 30);
    parts.push(local, data);

    const central = new Uint8Array(46 + name.length);
    const d = new DataView(central.buffer);
    d.setUint32(0, 0x02014b50, true); d.setUint16(4, 20, true);
    d.setUint16(6, 20, true); d.setUint16(8, 0x0800, true);
    d.setUint32(16, crc, true); d.setUint32(20, data.length, true);
    d.setUint32(24, data.length, true); d.setUint16(28, name.length, true);
    d.setUint32(42, offset, true); central.set(name, 46);
    directoryParts.push(central);
    offset += local.length + data.length;
  }
  const centralOffset = offset;
  for (const part of directoryParts) { parts.push(part); offset += part.length; }
  const end = new Uint8Array(22);
  const e = new DataView(end.buffer);
  e.setUint32(0, 0x06054b50, true);
  e.setUint16(8, entries.length, true); e.setUint16(10, entries.length, true);
  e.setUint32(12, offset - centralOffset, true); e.setUint32(16, centralOffset, true);
  parts.push(end);
  const bytes = new Uint8Array(offset + end.length);
  let at = 0;
  for (const part of parts) { bytes.set(part, at); at += part.length; }
  return bytes;
}

function readableError(error) { return error?.message || String(error) || "Lỗi không xác định"; }

// Hỗ trợ kiểm thử parser bằng Node mà không cần tải thư viện hay mở trình duyệt.
if (typeof module !== "undefined" && module.exports) {
  module.exports = {parseLandRecords, dedupeCandidates, normalizeCode, isLandCode, normalizeArea, makeXlsx};
}
