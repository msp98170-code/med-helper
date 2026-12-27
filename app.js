"use strict";

/* ===== ข้อมูลยาอยู่ใน data/medications.json (ต้องให้เภสัชกรตรวจก่อนใช้จริง) =====
   targetIndex = ลำดับภาพใน MindAR, qr = ข้อความใน QR Code
   ยาที่ผู้ดูแลเพิ่มเองเก็บใน localStorage */
let DEFAULTS = [];
let MEDICINES = [];

const SLOTS = [
  {key:"morning", label:"เช้า", icon:"🌅"},
  {key:"noon",    label:"กลางวัน", icon:"☀️"},
  {key:"evening", label:"เย็น", icon:"🌇"},
  {key:"bed",     label:"ก่อนนอน", icon:"🌙"}
];

const $ = id => document.getElementById(id);
let current = null, rate = 0.7, scanTimer = null;

/* localStorage อาจถูกปิด (เช่น โหมดส่วนตัว) จึงต้องกันพัง */
const store = {
  get(k){ try { return localStorage.getItem(k); } catch(e){ return null; } },
  set(k,v){ try { localStorage.setItem(k,v); return true; } catch(e){ return false; } }
};

/* ป้องกันข้อความที่ผู้ใช้พิมพ์ กลายเป็นโค้ด HTML */
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

function readJSON(key, fallback){
  try { const v = JSON.parse(store.get(key)); return Array.isArray(v) ? v : fallback; } catch(e){ return fallback; }
}

/* ----- สลับโหมด ----- */
function setMode(mode){
  const senior = mode !== "care";
  document.body.classList.toggle("senior", senior);
  $("btnSenior").setAttribute("aria-pressed", senior);
  $("btnCare").setAttribute("aria-pressed", !senior);
  store.set("medMode", mode);
}

/* ----- การ์ดข้อมูลยา ----- */
/* [จุดเชื่อมกล้องจริง #2] ฟังก์ชันนี้คือจุดรับผลการสแกน
   กล้องจริงแค่เรียก showMedicine("para") เมื่อตรวจเจอซองยา */
function showMedicine(id){
  const m = MEDICINES.find(x => x.id === id);
  if(!m) return;
  stopSpeak();
  showTab("scan");
  current = m;
  $("scanText").textContent = "✔ พบ: " + m.name;
  $("result").innerHTML = `
    <article class="ar-card">
      <h3>${esc(m.icon)} ${esc(m.name)}</h3>
      <p class="use">${esc(m.use)}</p>
      <p class="dose">${esc(m.dose)}</p>
      <div class="times">${SLOTS.map(s => {
        const on = m.times.includes(s.key);
        return `<div class="time${on?" on":""}" aria-label="${s.label} ${on?"กิน":"ไม่ได้กำหนด"}"><span aria-hidden="true">${s.icon}</span>${s.label}<br>${on?"✔":"–"}</div>`;
      }).join("")}</div>
      <p class="meal">🍚 ${esc(m.timing)}<br>${esc(m.meal)}</p>
      <div class="warn">⚠️ คำเตือน: ${esc(m.warning)}</div>
      ${m.asNeeded || m.group ? `<div class="stack" style="margin-top:14px"><button type="button" class="primary" data-take="${esc(m.id)}">📝 บันทึกว่ากินยานี้แล้ว</button></div>` : ""}
      <div class="care caregiver-only"><b>สำหรับผู้ดูแล:</b> ${esc(m.caregiver || "-")}<br>ข้อความสำหรับทำ QR: <b>${esc(m.qr)}</b></div>
    </article>`;
  $("voice").hidden = false;
  $("result").scrollIntoView({block:"start"});
  /* บางเบราว์เซอร์ (เช่น iPhone) อาจไม่ยอมอ่านเอง ปุ่ม "ฟังเสียงอ่าน" ยังใช้ได้ */
  if($("autoRead").checked) speak();
}

function mockScan(id){
  clearTimeout(scanTimer);
  stopSpeak();
  current = null;
  $("result").innerHTML = "";
  $("voice").hidden = true;
  const box = $("scanner");
  box.classList.remove("scanning");
  void box.offsetWidth; // เริ่มแอนิเมชันใหม่
  box.classList.add("scanning");
  $("scanText").textContent = "กำลังสแกน…";
  scanTimer = setTimeout(() => { box.classList.remove("scanning"); showMedicine(id); }, 900);
}

/* ----- เสียงอ่าน (Web Speech API) ----- */
const canSpeak = "speechSynthesis" in window;
if(canSpeak) speechSynthesis.getVoices(); // โหลดรายชื่อเสียงล่วงหน้า

function stopSpeak(){
  if(canSpeak) speechSynthesis.cancel();
  $("voiceMsg").textContent = "";
}

function speak(){
  if(!current) return;
  if(!canSpeak){ $("voiceMsg").textContent = "เครื่องนี้อ่านออกเสียงไม่ได้"; return; }
  stopSpeak();
  const m = current;
  let text = [m.name, m.use, m.dose, m.timing, m.meal, "คำเตือน " + m.warning].join(". ");
  if(!document.body.classList.contains("senior")) text += ". สำหรับผู้ดูแล " + m.caregiver;
  text = text.replace(/มก\./g,"มิลลิกรัม").replace(/–/g," ถึง ");

  const u = new SpeechSynthesisUtterance(text);
  u.lang = "th-TH";
  u.rate = rate;
  const voices = speechSynthesis.getVoices();
  const th = voices.find(v => v.lang.toLowerCase().startsWith("th"));
  if(th) u.voice = th;
  else if(voices.length) $("voiceMsg").textContent = "ไม่พบเสียงภาษาไทย ถ้าไม่ได้ยิน ให้ติดตั้งเสียงไทยในตั้งค่าเครื่อง";
  u.onerror = e => {
    if(e.error !== "canceled" && e.error !== "interrupted")
      $("voiceMsg").textContent = "อ่านเสียงไม่สำเร็จ ลองเปิดด้วย Chrome หรือ Safari";
  };
  speechSynthesis.speak(u);
}

/* ----- เช็กลิสต์ประจำวัน (ขึ้นวันใหม่ = เริ่มใหม่) ----- */
function todayKey(){
  const d = new Date();
  return `medCheck-${d.getFullYear()}-${d.getMonth()+1}-${d.getDate()}`;
}
let shownDay = "";

function loadChecks(){
  try { return JSON.parse(store.get(todayKey())) || {}; } catch(e){ return {}; }
}

function renderChecklist(){
  shownDay = todayKey();
  const saved = loadChecks();
  $("today").textContent = new Date().toLocaleDateString("th-TH",{weekday:"long",day:"numeric",month:"long",year:"numeric"});
  /* ยาที่กินเมื่อมีอาการ (พาราเซตามอล) ไม่ใส่ในตาราง เพื่อไม่ให้เข้าใจว่าต้องกินทุกวัน */
  $("checklist").innerHTML = SLOTS.flatMap(s =>
    MEDICINES.filter(m => m.times.includes(s.key)).map(m => {
      const k = s.key + "-" + m.id;
      return `<label class="check${saved[k]?" done":""}">
        <input type="checkbox" data-key="${esc(k)}"${saved[k]?" checked":""}>
        <span><b>${s.icon} ${s.label}</b><br>${esc(m.name)}</span></label>`;
    })
  ).join("");
  updateProgress();
}

function updateProgress(msg){
  const all = document.querySelectorAll("#checklist input");
  const done = document.querySelectorAll("#checklist input:checked").length;
  $("progress").textContent = msg || `กินแล้ว ${done} จาก ${all.length} รายการ`;
}

/* ----- รายการยา: ค่าเริ่มต้น + ที่เพิ่มเอง ----- */
function refreshMedicines(){
  const custom = readJSON("medCustom", []).filter(m => m && m.id && m.name && Array.isArray(m.times));
  MEDICINES = DEFAULTS.concat(custom);
  renderScanButtons();
  renderSearch();
  renderChecklist();
  renderDoseLog();
}

const medButton = (m, label) =>
  `<button type="button" data-id="${esc(m.id)}"><span class="ico" aria-hidden="true">${esc(m.icon)}</span><span><small>${label}</small>${esc(m.name)}</span></button>`;

function renderScanButtons(){
  $("scanButtons").innerHTML = MEDICINES.map(m => medButton(m, "สแกนซองยา")).join("");
}

/* ----- ค้นหายาสำรอง ----- */
let showAll = false;
function renderSearch(){
  const q = $("search").value.trim().toLowerCase();
  const found = MEDICINES.filter(m => q ? (m.name + " " + m.use).toLowerCase().includes(q) : showAll);
  $("searchResults").innerHTML = found.map(m => medButton(m, "เปิดข้อมูลยา")).join("")
    || (q ? "<p>ไม่พบยานี้ ให้ถามผู้ดูแลหรือเภสัชกร</p>" : "");
}

/* ----- บันทึกยาตามอาการ (กันกินซ้ำ) -----
   ยาที่มีตัวยาเดียวกัน (group) นับรวมกัน */
const HOUR = 3600000;
const groupOf = m => m.group || m.id;
const getLog = () => readJSON("medDoseLog", []).filter(e => e && Number.isFinite(e.t));
function saveLog(list){
  const old = Date.now() - 7 * 24 * HOUR;
  return store.set("medDoseLog", JSON.stringify(list.filter(e => e.t > old)));
}

function doseStatus(group){
  const meds = MEDICINES.filter(m => groupOf(m) === group);
  let gap = Math.max(0, ...meds.map(m => m.minGapHours || 0));
  let max = Math.min(Infinity, ...meds.map(m => m.maxDoses || Infinity));
  if(group === "paracetamol"){ gap = Math.max(gap, 4); max = Math.min(max, 4); }
  const entries = getLog().filter(e => e.group === group).sort((a,b) => a.t - b.t);
  const now = Date.now();
  const recent = entries.filter(e => now - e.t < 24 * HOUR);
  const last = entries[entries.length - 1];
  let next = last ? last.t + gap * HOUR : 0;
  if(recent.length >= max) next = Math.max(next, recent[recent.length - max].t + 24 * HOUR);
  return { gap, max, last, count: recent.length, next, blocked: next > now };
}

function timeText(t){
  const d = new Date(t), now = new Date();
  const days = Math.round((new Date(d).setHours(0,0,0,0) - new Date(now).setHours(0,0,0,0)) / (24 * HOUR));
  const day = days === 0 ? "วันนี้" : days === -1 ? "เมื่อวาน" : days === 1 ? "พรุ่งนี้" : d.toLocaleDateString("th-TH",{day:"numeric",month:"short"});
  return `${day} ${d.toLocaleTimeString("th-TH",{hour:"2-digit",minute:"2-digit"})} น.`;
}

/* คืนค่า false ถ้าผู้ใช้ยกเลิก */
function recordDose(m, src){
  const st = doseStatus(groupOf(m));
  if(st.blocked && !confirm(`⚠️ ยังไม่ถึงเวลา!\nกินครั้งล่าสุด ${timeText(st.last.t)}\nควรรอถึง ${timeText(st.next)}\n\nถ้ายังไม่ได้กิน ให้กด "ยกเลิก"\nกด "ตกลง" เฉพาะเมื่อกินไปแล้วจริง`)) return false;
  if(!st.blocked && !src && !confirm(`ยืนยันว่ากิน ${m.name} แล้ว?`)) return false;
  const ok = saveLog(getLog().concat({ t: Date.now(), group: groupOf(m), id: m.id, name: m.name, src: src || "" }));
  $("doseMsg").textContent = !ok ? "⚠️ เครื่องนี้บันทึกไม่ได้ ให้จดเวลาไว้บนกระดาษ"
    : st.blocked ? "⚠️ บันทึกแล้ว แต่กินเร็วหรือบ่อยเกินไป ให้โทรถามเภสัชกรหรือแพทย์ทันที"
    : "✔ บันทึกแล้ว " + timeText(Date.now());
  renderDoseLog();
  return true;
}

function renderDoseLog(){
  const groups = [...new Set(MEDICINES.filter(m => m.asNeeded || m.group).map(groupOf))];
  /* ยาที่เคยบันทึกยังแสดงอยู่ แม้ลบรายการยาแล้ว */
  getLog().forEach(e => { if(!groups.includes(e.group)) groups.push(e.group); });
  $("doseLog").innerHTML = groups.map(g => {
    const med = MEDICINES.find(m => groupOf(m) === g);
    const st = doseStatus(g);
    const title = g === "paracetamol" ? "ยาที่มีพาราเซตามอล" : (med ? med.name : st.last.name);
    return `<div class="panel">
      <h3>${esc(title)}</h3>
      <p>${st.last ? `กินครั้งล่าสุด: <b>${timeText(st.last.t)}</b><br>${esc(st.last.name)}<br>ใน 24 ชั่วโมง: ${st.count} ครั้ง` : "ยังไม่มีบันทึก"}</p>
      ${st.blocked ? `<p class="alert">✋ ยังไม่ควรกินซ้ำ<br>รอถึง ${timeText(st.next)}</p>`
        : st.last ? `<p class="note">พ้นระยะห่างที่ตั้งไว้แล้ว กินเมื่อมีอาการเท่านั้น</p>` : ""}
      <div class="stack">
        ${med ? `<button type="button" data-take="${esc(med.id)}">📝 บันทึกว่ากินแล้ว</button>` : ""}
        ${st.last ? `<button type="button" class="stop caregiver-only" data-undo="${esc(g)}">ลบบันทึกล่าสุด</button>` : ""}
      </div></div>`;
  }).join("") || "<p>ยังไม่มียาตามอาการ</p>";
}

/* ----- ฟอร์มเพิ่มยา ----- */
function syncForm(){
  const f = $("medForm").elements;
  const para = f.para.checked || /พาราเซตามอล|paracetamol|acetaminophen/i.test(f.name.value);
  $("timeFields").hidden = f.asNeeded.checked;
  $("gapFields").hidden = !(f.asNeeded.checked || para);
  return para;
}

function addMedicine(event){
  event.preventDefault();
  const form = $("medForm"), f = form.elements;
  const para = syncForm(), asNeeded = f.asNeeded.checked;
  const val = n => f[n].value.trim();
  const times = asNeeded ? [] : [...form.querySelectorAll('[name="times"]:checked')].map(x => x.value);
  const fail = msg => { $("formError").textContent = msg; };
  if(["name","use","dose","warning"].some(n => !val(n))) return fail("กรอกช่องที่มี * ให้ครบ");
  if(!asNeeded && !times.length) return fail("เลือกเวลากิน หรือเลือก \"กินเฉพาะเมื่อมีอาการ\"");
  if((asNeeded || para) && !(Number(f.gap.value) > 0 && Number(f.max.value) > 0)) return fail("กรอกระยะห่างและจำนวนครั้งสูงสุดตามฉลากยา");
  const id = "c" + Date.now();
  const label = SLOTS.filter(s => times.includes(s.key)).map(s => s.label).join(" ");
  const med = { id, qr: "MED:" + id, icon: "💊", name: val("name"), use: val("use"), dose: val("dose"),
    times, asNeeded, timing: asNeeded ? "กินเมื่อมีอาการ" : "กินเวลา " + label,
    meal: val("meal"), warning: val("warning"), caregiver: val("caregiver") };
  if(para) med.group = "paracetamol";
  if(asNeeded || para){ med.minGapHours = Number(f.gap.value); med.maxDoses = Number(f.max.value); }
  if(!store.set("medCustom", JSON.stringify(readJSON("medCustom", []).concat(med))))
    return fail("เครื่องนี้บันทึกข้อมูลไม่ได้");
  form.reset(); syncForm(); fail("");
  refreshMedicines();
  showMedicine(id);
}

/* ----- โหมดสแกน: จำลอง / กล้องจริง ----- */
const QR_LIB = "https://unpkg.com/html5-qrcode@2.3.8/html5-qrcode.min.js";
let qr = null, cameraSession = 0, cameraQueue = Promise.resolve(), libPromise = null;

/* โหลดไลบรารีเมื่อจะใช้กล้องเท่านั้น หน้าเว็บจึงเปิดเร็ว */
function loadQrLib(){
  if(window.Html5Qrcode) return Promise.resolve();
  if(!libPromise) libPromise = new Promise((resolve, reject) => {
    const el = document.createElement("script");
    el.src = QR_LIB;
    el.onload = resolve;
    el.onerror = () => { libPromise = null; el.remove(); reject(new Error("LIB_LOAD")); };
    document.head.appendChild(el);
  });
  return libPromise;
}

function cameraMessage(err){
  const s = String(err && (err.name + " " + err.message) || "") + " " + String(err);
  if(/LIB_LOAD/.test(s)) return "โหลดตัวอ่าน QR ไม่ได้ ตรวจอินเทอร์เน็ตแล้วลองใหม่";
  if(/NotAllowed|Permission|SecurityError/i.test(s)) return "ยังไม่ได้อนุญาตให้ใช้กล้อง กดรูปแม่กุญแจข้างที่อยู่เว็บ เลือกอนุญาตกล้อง แล้วลองใหม่";
  if(/NotFound|Overconstrained|DevicesNotFound/i.test(s)) return "ไม่พบกล้องในเครื่องนี้";
  if(/NotReadable|TrackStart/i.test(s)) return "กล้องถูกแอปอื่นใช้อยู่ ปิดแอปนั้นแล้วลองใหม่";
  return "เปิดกล้องไม่ได้ ลองเปิดด้วย Chrome หรือ Safari";
}

/* เรียงคำสั่งเปิด/ปิดกล้องทีละอย่าง กันกล้องค้างเมื่อกดเร็ว ๆ */
function stopCamera(){
  cameraSession++;
  cameraQueue = cameraQueue.then(async () => {
    if(!qr) return;
    const old = qr; qr = null;
    try { await old.stop(); old.clear(); } catch(e){}
    $("reader").innerHTML = "";
  });
  return cameraQueue;
}

function cameraFail(text){
  $("cameraError").textContent = "⚠️ " + text + " (ใช้ช่องค้นหายาด้านล่างแทนได้)";
  $("scanText").textContent = "กล้องใช้งานไม่ได้";
  $("btnRescan").hidden = false;
}

function startCamera(){
  stopCamera();
  const session = cameraSession;
  $("cameraError").textContent = "";
  $("btnRescan").hidden = true;
  if(!window.isSecureContext) return cameraFail("กล้องใช้ได้เมื่อเปิดเว็บผ่าน https หรือ localhost เท่านั้น");
  if(!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return cameraFail("เบราว์เซอร์นี้ใช้กล้องไม่ได้ ให้เปิดด้วย Chrome หรือ Safari (ไม่ใช่เปิดในแอปแชต)");
  $("scanText").textContent = "กำลังเปิดกล้อง… ถ้ามีคำถาม ให้กด \"อนุญาต\"";
  cameraQueue = cameraQueue.then(async () => {
    try {
      await loadQrLib();
      if(session !== cameraSession) return;
      const reader = new Html5Qrcode("reader");
      await reader.start({ facingMode: "environment" }, { fps: 10 }, text => onScan(text, session));
      qr = reader; // ถ้าเปลี่ยนโหมดระหว่างเปิด คำสั่งปิดที่รอคิวจะปิดให้
      if(session === cameraSession) $("scanText").textContent = "หันกล้องไปที่ QR บนซองยา";
    } catch(e){
      $("reader").innerHTML = "";
      if(session === cameraSession) cameraFail(cameraMessage(e));
    }
  });
}

/* [จุดเชื่อมกล้องจริง #2.1] รับข้อความจาก QR แล้วแสดงการ์ดยา */
function onScan(text, session){
  if(session !== cameraSession) return;
  const m = MEDICINES.find(x => x.qr === String(text).trim());
  if(!m){ $("scanText").textContent = "ไม่รู้จัก QR นี้ ลองอันอื่น"; return; }
  stopCamera();
  $("btnRescan").hidden = false;
  showMedicine(m.id);
}

function setScanMode(camera){
  clearTimeout(scanTimer);
  $("scanner").classList.remove("scanning");
  $("btnDemo").setAttribute("aria-pressed", !camera);
  $("btnCamera").setAttribute("aria-pressed", camera);
  $("scanButtons").hidden = camera;
  if(camera) return startCamera();
  stopCamera();
  $("cameraError").textContent = "";
  $("btnRescan").hidden = true;
  $("scanText").textContent = "กดปุ่มด้านล่าง เพื่อจำลองการสแกน";
}

/* ----- ผูกปุ่ม ----- */
$("scanButtons").addEventListener("click", e => {
  const b = e.target.closest("button");
  if(b) mockScan(b.dataset.id);
});
$("searchResults").addEventListener("click", e => {
  const b = e.target.closest("button");
  if(!b) return;
  clearTimeout(scanTimer);
  $("scanner").classList.remove("scanning");
  if(qr || $("btnCamera").getAttribute("aria-pressed") === "true"){ stopCamera(); $("btnRescan").hidden = false; }
  showMedicine(b.dataset.id);
});
$("search").addEventListener("input", renderSearch);
$("btnAll").onclick = () => {
  showAll = !showAll;
  $("btnAll").textContent = showAll ? "ซ่อนรายชื่อยา" : "ดูรายชื่อยาทั้งหมด";
  renderSearch();
};
document.addEventListener("click", e => {
  const take = e.target.closest("[data-take]"), undo = e.target.closest("[data-undo]");
  if(take){
    const m = MEDICINES.find(x => x.id === take.dataset.take);
    if(m) recordDose(m);
  }
  if(undo && confirm("ลบบันทึกล่าสุด? ลบเฉพาะเมื่อกดผิดและไม่ได้กินยาจริง")){
    const list = getLog().sort((a,b) => a.t - b.t);
    const i = list.map(x => x.group).lastIndexOf(undo.dataset.undo);
    if(i >= 0) list.splice(i, 1);
    saveLog(list);
    $("doseMsg").textContent = "";
    renderDoseLog();
  }
});
$("btnDemo").onclick = () => setScanMode(false);
$("btnCamera").onclick = () => setScanMode(true);
$("btnRescan").onclick = startCamera;
$("medForm").addEventListener("submit", addMedicine);
$("medForm").addEventListener("input", syncForm);
$("btnDefaults").onclick = () => {
  if(!confirm("ลบยาที่เพิ่มเองทั้งหมด และกลับเป็นค่าเริ่มต้น? (ประวัติการกินยายังอยู่)")) return;
  store.set("medCustom", "[]");
  clearTimeout(scanTimer);
  stopSpeak();
  current = null;
  $("result").innerHTML = "";
  $("voice").hidden = true;
  refreshMedicines();
};

$("btnSenior").onclick = () => { stopSpeak(); setMode("senior"); };
$("btnCare").onclick = () => { stopSpeak(); setMode("care"); };
$("btnSpeak").onclick = speak;
$("btnStop").onclick = stopSpeak;

document.querySelectorAll("[data-rate]").forEach(b => b.onclick = () => {
  rate = Number(b.dataset.rate);
  document.querySelectorAll("[data-rate]").forEach(x => x.setAttribute("aria-pressed", x === b));
  if(canSpeak && speechSynthesis.speaking) speak();
});

$("checklist").addEventListener("change", e => {
  if(shownDay !== todayKey()){ renderChecklist(); return; } // ข้ามเที่ยงคืนแล้ว
  const key = e.target.dataset.key;
  const m = MEDICINES.find(x => key.endsWith("-" + x.id));
  if(m && m.group){
    const src = todayKey() + ":" + key;
    if(e.target.checked){
      if(!recordDose(m, src)){ e.target.checked = false; return; }
    } else { saveLog(getLog().filter(x => x.src !== src)); renderDoseLog(); }
  }
  const saved = loadChecks();
  saved[key] = e.target.checked;
  const ok = store.set(todayKey(), JSON.stringify(saved));
  e.target.closest("label").classList.toggle("done", e.target.checked);
  updateProgress(ok ? "" : "เครื่องนี้บันทึกข้อมูลไม่ได้");
});

$("btnReset").onclick = () => {
  if(confirm("ล้างเครื่องหมายของวันนี้ทั้งหมด?")){ store.set(todayKey(),"{}"); renderChecklist(); }
};

document.addEventListener("visibilitychange", () => {
  if(document.hidden){
    if($("btnCamera").getAttribute("aria-pressed") === "true"){ stopCamera(); $("btnRescan").hidden = false; }
    return;
  }
  if(shownDay !== todayKey()) renderChecklist();
  renderDoseLog();
});
window.addEventListener("pagehide", () => { stopSpeak(); stopCamera(); $("btnRescan").hidden = $("btnCamera").getAttribute("aria-pressed") !== "true"; });
setInterval(renderDoseLog, 60000); // อัปเดตสถานะเวลา

/* [จุดเชื่อมกล้องจริง #3] เพิ่มโค้ดรับเหตุการณ์จากกล้องตรงนี้
   QR: ทำแล้วในฟังก์ชัน startCamera() และ onScan()
   MindAR (หนึ่ง entity ต่อหนึ่งภาพเป้าหมาย):
     MEDICINES.forEach(m => document.querySelector(`[mindar-image-target="targetIndex: ${m.targetIndex}"]`)
       .addEventListener("targetFound", () => showMedicine(m.id)));
*/

/* ----- ขนาดตัวอักษร และอ่านอัตโนมัติ ----- */
function setSize(n){
  const size = ["0","1","2"].includes(n) ? n : "0";
  document.documentElement.dataset.size = size;
  document.querySelectorAll("[data-size]").forEach(b => { if(b.tagName === "BUTTON") b.setAttribute("aria-pressed", b.dataset.size === size); });
  store.set("medSize", size);
}
document.querySelectorAll("button[data-size]").forEach(b => b.onclick = () => setSize(b.dataset.size));
$("autoRead").checked = store.get("medAutoRead") !== "off";
$("autoRead").onchange = e => {
  store.set("medAutoRead", e.target.checked ? "on" : "off");
  if(!e.target.checked) stopSpeak();
};
setSize(store.get("medSize"));

/* ----- เบอร์ผู้ดูแล ----- */
function showPhone(){
  const n = store.get("medPhone") || "";
  $("phone").value = n;
  $("callCare").hidden = !n;
  $("callCare").href = n ? "tel:" + n : "#";
}
$("phoneForm").addEventListener("submit", e => {
  e.preventDefault();
  const n = $("phone").value.replace(/[\s-]/g, "");
  if(n && !/^\+?\d{9,14}$/.test(n)){ $("phoneMsg").textContent = "เบอร์ไม่ถูกต้อง ตรวจอีกครั้ง"; return; }
  if(!store.set("medPhone", n)){ $("phoneMsg").textContent = "เครื่องนี้บันทึกไม่ได้"; return; }
  $("phoneMsg").textContent = n ? "✔ บันทึกแล้ว" : "✔ ลบเบอร์แล้ว";
  showPhone();
});
showPhone();

/* ----- ฟังวิธีใช้ ----- */
$("btnHelpSpeak").onclick = () => {
  if(!canSpeak){ $("helpMsg").textContent = "เครื่องนี้อ่านออกเสียงไม่ได้"; return; }
  stopSpeak();
  const u = new SpeechSynthesisUtterance("วิธีใช้งาน. หนึ่ง กดสแกนซองยา หรือค้นหาชื่อยา. สอง อ่านหรือฟังข้อมูลยา ดูคำเตือนให้ดี. สาม กินยาแล้ว ให้กดบันทึก หรือติ๊กในรายการ");
  u.lang = "th-TH";
  u.rate = rate;
  speechSynthesis.speak(u);
};
$("btnHelpStop").onclick = stopSpeak;

/* ----- แท็บด้านล่าง ----- */
function showTab(name){
  const now = document.querySelector('.tabs [aria-current="page"]').dataset.tab;
  if(now === name) return;
  if(now === "scan"){
    clearTimeout(scanTimer);
    $("scanner").classList.remove("scanning");
    if($("btnCamera").getAttribute("aria-pressed") === "true"){ stopCamera(); $("btnRescan").hidden = false; }
  }
  stopSpeak();
  ["scan","log","help"].forEach(t => $("tab-" + t).hidden = t !== name);
  document.querySelectorAll(".tabs button").forEach(b => {
    if(b.dataset.tab === name) b.setAttribute("aria-current", "page");
    else b.removeAttribute("aria-current");
  });
  $("doseMsg").textContent = "";
  window.scrollTo(0, 0);
}
document.querySelectorAll(".tabs button").forEach(b => b.onclick = () => showTab(b.dataset.tab));
$("doseMsg").onclick = () => $("doseMsg").textContent = "";

/* ----- ปุ่มเปิดใน Chrome (เฉพาะ Android) -----
   เบราว์เซอร์ในแอปบางตัวอ่านออกเสียงไม่ได้ จึงให้ผู้ใช้ย้ายไปเปิดใน Chrome */
if(/Android/i.test(navigator.userAgent) && location.protocol === "https:"){
  const url = "intent://" + location.host + location.pathname + "#Intent;scheme=https;package=com.android.chrome;end";
  document.querySelectorAll(".openChrome").forEach(box => {
    box.hidden = false;
    box.querySelector("a").href = url;
  });
}

/* ----- เริ่มทำงาน ----- */
async function init(){
  setMode(store.get("medMode") || "senior");
  try {
    /* หาในโฟลเดอร์ data ก่อน ถ้าไม่มีให้หาที่เดียวกับ index.html (กรณีอัปโหลดจากมือถือ) */
    let res = await fetch("data/medications.json");
    if(!res.ok) res = await fetch("medications.json");
    if(!res.ok) throw new Error(res.status);
    DEFAULTS = (await res.json()).medicines;
    if(!Array.isArray(DEFAULTS)) throw new Error("format");
  } catch(e){
    DEFAULTS = [];
    $("dataError").textContent = location.protocol === "file:"
      ? "⚠️ โหลดข้อมูลยาไม่ได้ เพราะเปิดไฟล์โดยตรง ให้อัปขึ้นเว็บ หรือรันผ่าน localhost"
      : "⚠️ โหลดข้อมูลยาไม่ได้ ตรวจไฟล์ data/medications.json แล้วลองใหม่";
  }
  refreshMedicines();
}
init();
