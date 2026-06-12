/* ============================================================
   INDEXEDDB KATMANI
   Veritabanı adı: MusicPlayerDB  |  Sürüm: 1
   Object store: "tracks"
     - keyPath: "id" (otomatik artan)
     - Alanlar: name (string), buffer (ArrayBuffer — ham ses verisi), duration (number)
============================================================ */

const DB_NAME    = "MusicPlayerDB";
const DB_VERSION = 1;
const STORE      = "tracks";

let db = null; // Açık DB bağlantısı burada tutulur

/**
 * IndexedDB'yi açar / ilk kurulumda store'u oluşturur.
 * Promise döndürür — başarılı olursa db nesnesini verir.
 */
function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);

    // Veritabanı ilk kez açılıyorsa ya da sürüm yükseltiliyorsa:
    req.onupgradeneeded = (e) => {
      const database = e.target.result;
      if (!database.objectStoreNames.contains(STORE)) {
        // id alanını otomatik artan primary key olarak tanımla
        database.createObjectStore(STORE, { keyPath: "id", autoIncrement: true });
      }
    };

    req.onsuccess = (e) => resolve(e.target.result);
    req.onerror   = (e) => reject(e.target.error);
  });
}

/**
 * Yeni şarkıyı veritabanına ekler.
 * @param {{ name: string, buffer: ArrayBuffer, duration: number }} track
 * @returns {Promise<number>} Oluşturulan kayıt id'si
 */
function dbAdd(track) {
  return new Promise((resolve, reject) => {
    const tx  = db.transaction(STORE, "readwrite");
    const req = tx.objectStore(STORE).add(track);
    req.onsuccess = (e) => resolve(e.target.result); // Dönen değer yeni id
    req.onerror   = (e) => reject(e.target.error);
  });
}

/**
 * Tüm şarkıları veritabanından getirir.
 * @returns {Promise<Array>}
 */
function dbGetAll() {
  return new Promise((resolve, reject) => {
    const tx  = db.transaction(STORE, "readonly");
    const req = tx.objectStore(STORE).getAll();
    req.onsuccess = (e) => resolve(e.target.result);
    req.onerror   = (e) => reject(e.target.error);
  });
}

/**
 * Belirli id'li şarkıyı siler.
 * @param {number} id
 */
function dbDelete(id) {
  return new Promise((resolve, reject) => {
    const tx  = db.transaction(STORE, "readwrite");
    const req = tx.objectStore(STORE).delete(id);
    req.onsuccess = () => resolve();
    req.onerror   = (e) => reject(e.target.error);
  });
}

/**
 * Tüm store'u temizler.
 */
function dbClear() {
  return new Promise((resolve, reject) => {
    const tx  = db.transaction(STORE, "readwrite");
    const req = tx.objectStore(STORE).clear();
    req.onsuccess = () => resolve();
    req.onerror   = (e) => reject(e.target.error);
  });
}

/* ============================================================
   UYGULAMA DURUMU
============================================================ */
let tracks     = [];   // Bellekteki şarkı dizisi: { id, name, buffer, duration, url }
let currentIdx = -1;
let isPlaying  = false;
let isMuted    = false;
let lastVol    = 80;

/* ============================================================
   DOM REFERANSLARI
============================================================ */
const audio         = document.getElementById("audio");
const fileInput     = document.getElementById("file-input");
const playlistEl    = document.getElementById("playlist");
const emptyHint     = document.getElementById("empty-hint");
const statusText    = document.getElementById("status-text");
const dbDot         = document.getElementById("db-dot");
const btnClear      = document.getElementById("btn-clear");
const coverArt      = document.getElementById("cover-art");
const coverPH       = document.getElementById("cover-ph");
const songTitle     = document.getElementById("song-title");
const songArtist    = document.getElementById("song-artist");
const timeCur       = document.getElementById("time-cur");
const timeTot       = document.getElementById("time-tot");
const progressTrack = document.getElementById("progress-track");
const progressFill  = document.getElementById("progress-fill");
const btnPlay       = document.getElementById("btn-play");
const btnPrev       = document.getElementById("btn-prev");
const btnNext       = document.getElementById("btn-next");
const volSlider     = document.getElementById("vol-slider");
const volLabel      = document.getElementById("vol-label");
const volIcon       = document.getElementById("vol-icon");
const toastEl       = document.getElementById("toast");

/* ============================================================
   YARDIMCILAR
============================================================ */
function fmt(sec) {
  if (!sec || isNaN(sec)) return "0:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2,"0")}`;
}

let toastTimer;
function toast(msg, dur = 2500) {
  clearTimeout(toastTimer);
  toastEl.textContent = msg;
  toastEl.classList.add("show");
  toastTimer = setTimeout(() => toastEl.classList.remove("show"), dur);
}

function setStatus(state, msg) {
  dbDot.className  = `db-dot ${state}`;
  statusText.textContent = msg;
}

function syncPlayIcon() {
  btnPlay.querySelector("i").className = isPlaying ? "ti ti-player-pause" : "ti ti-player-play";
  btnPlay.setAttribute("aria-label", isPlaying ? "Durdur" : "Oynat");
}

function syncVolIcon(v) {
  const val = isMuted ? 0 : v;
  volIcon.className = "ti vol-icon " + (val === 0 ? "ti-volume-off" : val < 50 ? "ti-volume" : "ti-volume-2");
}

function syncButtons() {
  const has = tracks.length > 0;
  btnPlay.disabled = !has;
  btnPrev.disabled = !has;
  btnNext.disabled = !has;
}

/**
 * ArrayBuffer'dan geçici bir blob URL üretir.
 * Bu URL yalnızca mevcut sayfa oturumu boyunca geçerlidir;
 * ama her oturumda buffer veritabanından okunarak yeniden üretilir.
 */
function bufferToUrl(buffer) {
  const blob = new Blob([buffer], { type: "audio/mpeg" });
  return URL.createObjectURL(blob);
}

/* ============================================================
   PLAYLİST RENDER
============================================================ */
function renderPlaylist() {
  playlistEl.innerHTML = "";

  if (!tracks.length) {
    playlistEl.appendChild(emptyHint);
    emptyHint.style.display = "";
    setStatus("ready", "Veritabanı hazır — şarkı yok");
    syncButtons();
    return;
  }

  setStatus("ready", `${tracks.length} şarkı kayıtlı`);

  tracks.forEach((t, i) => {
    const li = document.createElement("li");
    li.className = "track-item" + (i === currentIdx ? " active" : "");
    if (i === currentIdx && isPlaying) li.classList.add("playing");
    li.dataset.idx = i;
    li.setAttribute("tabindex", "0");
    li.setAttribute("aria-label", t.name);

    li.innerHTML = `
      <div class="eq-icon" aria-hidden="true">
        <div class="eq-bar"></div>
        <div class="eq-bar"></div>
        <div class="eq-bar"></div>
      </div>
      <span class="track-num">${i + 1}</span>
      <div class="track-info">
        <p class="track-name">${t.name}</p>
        <p class="track-dur">${t.duration ? fmt(t.duration) : "—"}</p>
      </div>
      <button class="del-btn" data-id="${t.id}" title="Şarkıyı sil" aria-label="${t.name} şarkısını sil">
        <i class="ti ti-x"></i>
      </button>
    `;

    li.addEventListener("click", (e) => {
      // Sil butonuna tıklandıysa şarkı yükleme yapma
      if (e.target.closest(".del-btn")) return;
      loadTrack(i, true);
    });

    li.addEventListener("keydown", e => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); loadTrack(i, true); }
    });

    li.querySelector(".del-btn").addEventListener("click", (e) => {
      e.stopPropagation();
      deleteTrack(i);
    });

    playlistEl.appendChild(li);
  });

  syncButtons();
}

/* ============================================================
   DOSYA YÜKLEME → IndexedDB'ye KAYDET
   File nesnesi okunur, ArrayBuffer'a dönüştürülür, DB'ye yazılır.
============================================================ */
async function handleFiles(files) {
  const audioFiles = Array.from(files).filter(f => f.type.startsWith("audio/"));
  if (!audioFiles.length) { toast("Geçerli ses dosyası bulunamadı"); return; }

  setStatus("busy", "Kaydediliyor…");

  let added = 0;
  for (const file of audioFiles) {
    try {
      // Dosyayı ArrayBuffer olarak oku (IndexedDB ikili veriyi saklar)
      const buffer = await file.arrayBuffer();
      const name   = file.name.replace(/\.[^.]+$/, "");

      // Süreyi geçici Audio nesnesiyle ölç
      const duration = await measureDuration(buffer);

      // Veritabanına yaz — dönen değer yeni kaydın id'si
      const id = await dbAdd({ name, buffer, duration });

      // Bellek dizisine de ekle (blob URL şimdi üretilir)
      tracks.push({ id, name, buffer, url: bufferToUrl(buffer), duration });
      added++;
    } catch (err) {
      console.error("Dosya eklenemedi:", err);
    }
  }

  if (added) {
    renderPlaylist();
    toast(`${added} şarkı kaydedildi`);
    // İlk ekleme ise birinci şarkıyı hazırla (otomatik çalmadan)
    if (tracks.length === added) loadTrack(0, false);
  }
}

/**
 * ArrayBuffer'dan şarkı süresini ölçer.
 * Geçici bir blob URL üretip boş bir Audio nesnesine yükler.
 * @returns {Promise<number>} Saniye cinsinden süre
 */
function measureDuration(buffer) {
  return new Promise((resolve) => {
    const url = bufferToUrl(buffer);
    const tmp = new Audio(url);
    tmp.addEventListener("loadedmetadata", () => {
      URL.revokeObjectURL(url); // Geçici URL'yi serbest bırak
      resolve(tmp.duration || 0);
    });
    tmp.addEventListener("error", () => resolve(0));
  });
}

/* ============================================================
   VERİTABANINDAN YÜKLEME (sayfa açılışı)
   Kayıtlı tüm şarkılar okunur, her biri için blob URL üretilir.
============================================================ */
async function loadFromDB() {
  setStatus("busy", "Şarkılar yükleniyor…");
  try {
    const rows = await dbGetAll();
    tracks = rows.map(row => ({
      ...row,
      url: bufferToUrl(row.buffer) // Her oturumda yeni blob URL
    }));
    renderPlaylist();
    if (tracks.length) {
      setStatus("ready", `${tracks.length} şarkı yüklendi`);
    }
  } catch (err) {
    setStatus("error", "Yükleme hatası");
    console.error(err);
  }
}

/* ============================================================
   ŞARKI SİLME
   @param {number} idx - tracks dizisindeki sıra
============================================================ */
async function deleteTrack(idx) {
  const track = tracks[idx];
  try {
    // Veritabanından sil
    await dbDelete(track.id);

    // Blob URL'yi bellek sızıntısını önlemek için serbest bırak
    URL.revokeObjectURL(track.url);

    // Bellekten çıkar
    tracks.splice(idx, 1);

    // Çalan şarkı silindiyse dur
    if (idx === currentIdx) {
      audio.pause();
      audio.src = "";
      isPlaying  = false;
      currentIdx = -1;
      resetPlayer();
    } else if (idx < currentIdx) {
      // Üstteki bir şarkı silindiyse index'i kaydır
      currentIdx--;
    }

    renderPlaylist();
    toast(`"${track.name}" silindi`);
  } catch (err) {
    toast("Silinemedi: " + err.message);
  }
}

/* ============================================================
   TÜM ŞARKILARI TEMİZLE
============================================================ */
async function clearAll() {
  if (!tracks.length) return;
  if (!confirm(`${tracks.length} şarkının tamamı silinsin mi? Bu işlem geri alınamaz.`)) return;

  try {
    // Tüm blob URL'leri serbest bırak
    tracks.forEach(t => URL.revokeObjectURL(t.url));

    await dbClear();
    tracks     = [];
    currentIdx = -1;
    isPlaying  = false;
    audio.pause();
    audio.src  = "";

    resetPlayer();
    renderPlaylist();
    toast("Tüm şarkılar silindi");
  } catch (err) {
    toast("Temizleme hatası: " + err.message);
  }
}

/** Oynatıcıyı başlangıç durumuna döndürür */
function resetPlayer() {
  songTitle.textContent   = "Şarkı seç";
  songArtist.textContent  = "MP3 ekleyerek başla";
  progressFill.style.width = "0%";
  timeCur.textContent     = "0:00";
  timeTot.textContent     = "0:00";
  syncPlayIcon();
  syncButtons();
  coverArt.style.display = "none";
  coverPH.style.display  = "flex";
  coverArt.classList.remove("playing");
  coverPH.style.transform = "";
}

/* ============================================================
   ŞARKI YÜKLEME
============================================================ */
function loadTrack(idx, play = false) {
  if (idx < 0 || idx >= tracks.length) return;
  currentIdx    = idx;
  const t       = tracks[idx];

  audio.src             = t.url;
  songTitle.textContent = t.name;
  songArtist.textContent = fmt(t.duration) + " • Kayıtlı";
  coverArt.style.display = "none";
  coverPH.style.display  = "flex";

  progressFill.style.width = "0%";
  timeCur.textContent = "0:00";
  timeTot.textContent = t.duration ? fmt(t.duration) : "0:00";

  document.querySelectorAll(".track-item").forEach((li, i) => {
    li.classList.toggle("active", i === idx);
    li.classList.remove("playing");
  });

  if (play) playAudio();
  else { isPlaying = false; syncPlayIcon(); coverArt.classList.remove("playing"); }
}

/* ============================================================
   OYNAT / DURDUR
============================================================ */
function playAudio() {
  audio.play().catch(err => toast("Oynatılamadı: " + err.message));
  isPlaying = true;
  syncPlayIcon();
  coverPH.style.transform = "scale(1.03)";
  const li = playlistEl.querySelectorAll(".track-item")[currentIdx];
  if (li) li.classList.add("playing");
}

function pauseAudio() {
  audio.pause();
  isPlaying = false;
  syncPlayIcon();
  coverPH.style.transform = "";
  const li = playlistEl.querySelectorAll(".track-item")[currentIdx];
  if (li) li.classList.remove("playing");
}

function nextTrack() {
  if (!tracks.length) return;
  loadTrack((currentIdx + 1) % tracks.length, true);
}

function prevTrack() {
  if (!tracks.length) return;
  if (audio.currentTime > 3) audio.currentTime = 0;
  else loadTrack((currentIdx - 1 + tracks.length) % tracks.length, true);
}

/* ============================================================
   SES KONTROLÜ
============================================================ */
function setVolume(v) {
  const val     = Math.max(0, Math.min(100, v));
  audio.volume  = val / 100;
  volSlider.value       = val;
  volLabel.textContent  = `${val}%`;
  syncVolIcon(val);
}

function toggleMute() {
  isMuted = !isMuted;
  if (isMuted) {
    lastVol      = parseInt(volSlider.value) || 80;
    audio.volume = 0;
    volLabel.textContent = "0%";
  } else {
    audio.volume         = lastVol / 100;
    volSlider.value      = lastVol;
    volLabel.textContent = `${lastVol}%`;
  }
  syncVolIcon(parseInt(volSlider.value));
}

/* ============================================================
   AUDIO OLAYLARI
============================================================ */
audio.addEventListener("timeupdate", () => {
  if (!audio.duration) return;
  const pct = (audio.currentTime / audio.duration) * 100;
  progressFill.style.width = `${pct}%`;
  timeCur.textContent      = fmt(audio.currentTime);
  progressTrack.setAttribute("aria-valuenow", Math.round(pct));
});

audio.addEventListener("loadedmetadata", () => {
  timeTot.textContent = fmt(audio.duration);
  if (currentIdx >= 0 && !tracks[currentIdx].duration) {
    tracks[currentIdx].duration = audio.duration;
  }
});

audio.addEventListener("ended", nextTrack);

/* ============================================================
   İLERLEME ÇUBUĞU — TIKLA / SÜRÜKLE
============================================================ */
function seekFromEvent(e) {
  if (!audio.duration) return;
  const rect  = progressTrack.getBoundingClientRect();
  const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
  audio.currentTime = ratio * audio.duration;
}

progressTrack.addEventListener("click", seekFromEvent);

let dragging = false;
progressTrack.addEventListener("mousedown", () => dragging = true);
document.addEventListener("mousemove",  e => { if (dragging) seekFromEvent(e); });
document.addEventListener("mouseup",    ()  => dragging = false);

progressTrack.addEventListener("keydown", e => {
  if (!audio.duration) return;
  if (e.key === "ArrowRight") audio.currentTime = Math.min(audio.currentTime + 5, audio.duration);
  if (e.key === "ArrowLeft")  audio.currentTime = Math.max(audio.currentTime - 5, 0);
});

/* ============================================================
   BUTON OLAYLARI
============================================================ */
btnPlay.addEventListener("click", () => {
  if (currentIdx === -1 && tracks.length) loadTrack(0, true);
  else isPlaying ? pauseAudio() : playAudio();
});

btnPrev.addEventListener("click", prevTrack);
btnNext.addEventListener("click", nextTrack);
btnClear.addEventListener("click", clearAll);

fileInput.addEventListener("change", (e) => {
  handleFiles(e.target.files);
  fileInput.value = "";
});

volSlider.addEventListener("input", () => {
  isMuted = false;
  lastVol = parseInt(volSlider.value);
  setVolume(lastVol);
});

volIcon.addEventListener("click", toggleMute);

/* ============================================================
   SÜRÜKLE & BIRAK
============================================================ */
document.addEventListener("dragover", e => e.preventDefault());
document.addEventListener("drop", e => {
  e.preventDefault();
  handleFiles(e.dataTransfer.files);
});

/* ============================================================
   KLAVYE KISA YOLLARI
============================================================ */
document.addEventListener("keydown", e => {
  if (["INPUT","TEXTAREA","LABEL"].includes(e.target.tagName)) return;
  if (e.key === " ")                    { e.preventDefault(); btnPlay.click(); }
  if (e.key === "ArrowRight" && e.altKey) nextTrack();
  if (e.key === "ArrowLeft"  && e.altKey) prevTrack();
});

/* ============================================================
   BAŞLANGIÇ — DB aç, kayıtları yükle
============================================================ */
(async () => {
  setVolume(80);
  syncButtons();
  try {
    db = await openDB();
    await loadFromDB();
  } catch (err) {
    setStatus("error", "IndexedDB açılamadı");
    console.error(err);
    toast("Veritabanı açılamadı. Tarayıcı desteği yok olabilir.");
  }
})();