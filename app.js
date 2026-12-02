
const PERIOD_SECONDS = 35 * 60;
const HALF_SECONDS = 10 * 60;
const ALERT_SECONDS = 15;
let audioContext = null;
let pauseStartedAt = null;
let lastAlert = -1;
let lastPauseAlert = 0;
let activeTones = [];
function unlockAudio() {
  try {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return;
    if (!audioContext) audioContext = new Audio();
    if (audioContext.state !== "running") audioContext.resume().catch(() => {});
  } catch (_) {}
}
function silenceAlerts() {
  for (const tone of activeTones) { try { tone.stop(); } catch (_) {} }
  activeTones = [];
  try { navigator.vibrate?.(0); } catch (_) {}
}
function beep(count = 1, vibrate = false) {
  if (audioContext?.state === "running") {
    for (let i = 0; i < count; i++) {
      const osc = audioContext.createOscillator();
      const gain = audioContext.createGain();
      const t = audioContext.currentTime + i * 0.30;
      osc.type = "sine"; osc.frequency.value = 880;
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.exponentialRampToValueAtTime(0.22, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.19);
      osc.connect(gain); gain.connect(audioContext.destination);
      activeTones.push(osc);
      osc.onended = () => { activeTones = activeTones.filter(x => x !== osc); osc.disconnect(); gain.disconnect(); };
      osc.start(t); osc.stop(t + 0.20);
    }
  }
  if (vibrate) { try { navigator.vibrate?.(count === 2 ? [200, 100, 200] : 200); } catch (_) {} }
}
function phaseLimit() { return state.phase === "halftime" ? HALF_SECONDS : PERIOD_SECONDS; }
function updateStatus() {
  if (state.matchFinished) setStatus("Partido finalizado. TXT generado.");
  else if (state.pauseReason) setStatus("Pausa referee activa");
  else if (!state.isRunning) setStatus("Listo para iniciar");
  else if (state.phase === "halftime") setStatus(state.elapsedSeconds >= HALF_SECONDS ? "Entretiempo cumplido. Iniciar segundo período." : "Entretiempo en curso");
  else setStatus(state.elapsedSeconds >= PERIOD_SECONDS ? "Tiempo cumplido. El juego continúa." : `Período ${state.period} en juego`);
}

const STORAGE_KEY = "rugby-match-pwa-state-v2";

const EVENT_TYPES = {
  try: { label: "Try", points: 5, summary: "TRY" },
  conversion: { label: "Conversión", points: 2, summary: "CONVERSIÓN" },
  penal: { label: "Penal", points: 3, summary: "PENAL" },
  drop: { label: "Drop", points: 3, summary: "DROP" },
  tryPenal: { label: "Try Penal", points: 7, summary: "TRYPENAL" },
};
const CARD_TYPES = {
  yellow: "Amarilla",
  red20: "Roja 20 min",
  red: "Roja",
  blue: "Azul",
};

const SUMMARY_ROWS = ["try", "conversion", "penal", "drop", "tryPenal"];
let activeTextUrl = "";
let editingEventId = null;

const state = {
  period: 1,
  phase: "play",
  hasStarted: false,
  elapsedSeconds: 0,
  timerId: null,
  isRunning: false,
  runStartedAtMs: null,
  runBaseElapsedSeconds: 0,
  pauseReason: null,
  matchFinished: false,
  events: [],
  curupaCode: "",
  rivalName: "RIVAL",
  crests: {
    rival: "",
  },
};

const dom = {
  rivalCrestInput: document.getElementById("rivalCrestInput"),
  rivalCrestPreview: document.getElementById("rivalCrestPreview"),
  curupaCode: document.getElementById("curupaCode"),
  rivalName: document.getElementById("rivalName"),
  scoreCurupaName: document.getElementById("scoreCurupaName"),
  scoreRivalName: document.getElementById("scoreRivalName"),
  scoreCurupa: document.getElementById("scoreCurupa"),
  scoreRival: document.getElementById("scoreRival"),
  periodLabel: document.getElementById("periodLabel"),
  clockDisplay: document.getElementById("clockDisplay"),
  timerStatus: document.getElementById("timerStatus"),
  startPeriodBtn: document.getElementById("startPeriodBtn"),
  refereePauseBtn: document.getElementById("refereePauseBtn"),
  cardsBtn: document.getElementById("cardsBtn"),
  endPeriodBtn: document.getElementById("endPeriodBtn"),
  eventBtn: document.getElementById("eventBtn"),
  historyBtn: document.getElementById("historyBtn"),
  newMatchBottomBtn: document.getElementById("newMatchBottomBtn"),
  textNotice: document.getElementById("textNotice"),
  textOpenLink: document.getElementById("textOpenLink"),
  textDownloadLink: document.getElementById("textDownloadLink"),
  closeTextNoticeBtn: document.getElementById("closeTextNoticeBtn"),
  eventModal: document.getElementById("eventModal"),
  cardsModal: document.getElementById("cardsModal"),
  historyModal: document.getElementById("historyModal"),
  eventForm: document.getElementById("eventForm"),
  cardsForm: document.getElementById("cardsForm"),
  eventType: document.getElementById("eventType"),
  eventPeriod: document.getElementById("eventPeriod"),
  eventTime: document.getElementById("eventTime"),
  playerName: document.getElementById("playerName"),
  cardPeriod: document.getElementById("cardPeriod"),
  cardTime: document.getElementById("cardTime"),
  cardType: document.getElementById("cardType"),
  cardPlayerName: document.getElementById("cardPlayerName"),
  cardsRivalTeamOptionLabel: document.getElementById("cardsRivalTeamOptionLabel"),
  rivalTeamOptionLabel: document.getElementById("rivalTeamOptionLabel"),
  historyBody: document.getElementById("historyBody"),
  emptyHistory: document.getElementById("emptyHistory"),
  summaryBody: document.getElementById("summaryBody"),
  downloadTextBtn: document.getElementById("downloadTextBtn"),
};

function formatTime(totalSeconds) {
  const minutes = Math.floor(totalSeconds / 60).toString().padStart(2, "0");
  const seconds = (totalSeconds % 60).toString().padStart(2, "0");
  return `${minutes}:${seconds}`;
}

function todayISO() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function getRivalName() {
  return state.rivalName.trim() || "RIVAL";
}

function createEventId() {
  if (crypto?.randomUUID) {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function getScore() {
  return state.events.reduce(
    (score, event) => {
      if (event.team === "CURUPA") {
        score.curupa += event.value;
      } else {
        score.rival += event.value;
      }
      return score;
    },
    { curupa: 0, rival: 0 }
  );
}

function getSummary() {
  const summary = SUMMARY_ROWS.reduce((acc, eventKey) => {
    acc[eventKey] = { CURUPA: 0, RIVAL: 0 };
    return acc;
  }, {});

  state.events.forEach((event) => {
    if (summary[event.eventKey]) {
      summary[event.eventKey][event.team] += 1;
    }
  });

  return summary;
}

function setStatus(message) {
  dom.timerStatus.textContent = message;
}

function persistState() {
  const snapshot = {
    period: state.period,
    phase: state.phase,
    hasStarted: state.hasStarted,
    elapsedSeconds: state.elapsedSeconds,
    pauseReason: state.pauseReason,
    isRunning: state.isRunning,
    runStartedAtMs: state.runStartedAtMs,
    runBaseElapsedSeconds: state.runBaseElapsedSeconds,
    pauseStartedAt,
    lastAlert,
    lastPauseAlert,
    matchFinished: state.matchFinished,
    events: state.events,
    curupaCode: state.curupaCode,
    rivalName: state.rivalName,
    crests: state.crests,
  };

  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot)); } catch (error) { console.warn("No se pudo guardar el partido", error); }
}

function restoreState() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (!saved || typeof saved !== "object") {
      return;
    }

    state.period = saved.period === 2 ? 2 : 1;
    state.phase = saved.phase === "halftime" ? "halftime" : "play";
    state.hasStarted = Boolean(saved.hasStarted ?? (saved.elapsedSeconds > 0 || saved.period === 2 || saved.pauseReason));
    state.elapsedSeconds = Number.isFinite(saved.elapsedSeconds) ? saved.elapsedSeconds : 0;
    state.pauseReason = saved.pauseReason || null;
    state.matchFinished = Boolean(saved.matchFinished);
    state.events = Array.isArray(saved.events) ? saved.events : [];
    state.curupaCode = typeof saved.curupaCode === "string" ? saved.curupaCode : "";
    state.rivalName = typeof saved.rivalName === "string" && saved.rivalName.trim() ? saved.rivalName : "RIVAL";
    state.crests = {
      rival: saved.crests?.rival || "",
    };
    state.isRunning = Boolean(saved.isRunning && !state.matchFinished && !state.pauseReason && Number.isFinite(saved.runStartedAtMs));
    state.runStartedAtMs = state.isRunning ? saved.runStartedAtMs : null;
    state.runBaseElapsedSeconds = state.isRunning && Number.isFinite(saved.runBaseElapsedSeconds) ? saved.runBaseElapsedSeconds : state.elapsedSeconds;
    if (state.isRunning) state.elapsedSeconds = elapsedNow();
    pauseStartedAt = state.pauseReason ? (Number.isFinite(saved.pauseStartedAt) ? saved.pauseStartedAt : Date.now()) : null;
    lastPauseAlert = state.pauseReason ? Math.max(saved.lastPauseAlert || 0, Math.floor((Date.now() - pauseStartedAt) / 15000)) : 0;
    lastAlert = Math.max(-1, Math.floor((state.elapsedSeconds - phaseLimit()) / ALERT_SECONDS));
  } catch {
    try { localStorage.removeItem(STORAGE_KEY); } catch (_) {}
  }
}

function renderCrest(boxInput, preview, dataUrl) {
  const box = boxInput.closest(".crest-box");
  preview.src = dataUrl || "";
  box.classList.toggle("has-image", Boolean(dataUrl));
}

function renderScore() {
  const score = getScore();
  dom.scoreCurupa.textContent = score.curupa;
  dom.scoreRival.textContent = score.rival;
  dom.scoreCurupaName.textContent = state.curupaCode ? `CURUPA ${state.curupaCode}` : "CURUPA";
  dom.scoreRivalName.textContent = getRivalName();
  dom.rivalTeamOptionLabel.textContent = getRivalName();
  dom.cardsRivalTeamOptionLabel.textContent = getRivalName();
}

function renderHistory() {
  dom.historyBody.replaceChildren();

  state.events.forEach((event) => {
    const row = document.createElement("tr");
    const cells = [
      event.period,
      event.time,
      event.team === "CURUPA" ? "CURUPA" : getRivalName(),
      event.player || "-",
      event.eventLabel,
      event.value,
    ];

    cells.forEach((cellValue) => {
      const cell = document.createElement("td");
      cell.textContent = cellValue;
      row.appendChild(cell);
    });

    const actionCell = document.createElement("td");
    const deleteButton = document.createElement("button");
    deleteButton.className = "delete-event-button";
    deleteButton.type = "button";
    deleteButton.dataset.eventId = event.id;
    deleteButton.setAttribute("aria-label", `Borrar evento ${event.eventLabel} de ${event.team}`);
    deleteButton.textContent = "Borrar";
    actionCell.appendChild(deleteButton);
    row.appendChild(actionCell);

    const editCell = document.createElement("td");
    const editButton = document.createElement("button");
    editButton.className = "edit-event-button";
    editButton.type = "button";
    editButton.dataset.eventId = event.id;
    editButton.setAttribute("aria-label", `Editar evento ${event.eventLabel} de ${event.team}`);
    editButton.textContent = "Editar";
    editCell.appendChild(editButton);
    row.appendChild(editCell);

    dom.historyBody.appendChild(row);
  });

  dom.emptyHistory.hidden = state.events.length > 0;
}

function renderSummary() {
  const summary = getSummary();
  dom.summaryBody.replaceChildren();

  SUMMARY_ROWS.forEach((eventKey) => {
    const row = document.createElement("tr");
    const labelCell = document.createElement("td");
    const curupaCell = document.createElement("td");
    const rivalCell = document.createElement("td");

    labelCell.textContent = EVENT_TYPES[eventKey].summary;
    curupaCell.textContent = summary[eventKey].CURUPA;
    rivalCell.textContent = summary[eventKey].RIVAL;

    row.append(labelCell, curupaCell, rivalCell);
    dom.summaryBody.appendChild(row);
  });
}

function renderControls() {
  const paused = state.pauseReason === "referee";
  const halftime = state.phase === "halftime";
  dom.refereePauseBtn.classList.toggle("is-active", paused);
  dom.startPeriodBtn.disabled = state.matchFinished || (state.isRunning && !halftime);
  dom.refereePauseBtn.disabled = state.matchFinished || halftime || !state.hasStarted;
  dom.cardsBtn.disabled = state.matchFinished || halftime;
  dom.eventBtn.disabled = state.matchFinished || halftime;
  dom.endPeriodBtn.disabled = state.matchFinished || halftime || !state.hasStarted;
  dom.endPeriodBtn.textContent = state.period === 1 ? "Fin de período" : "Fin de partido";
  dom.newMatchBottomBtn.disabled = !state.matchFinished;
}
function renderClock() {
  dom.periodLabel.textContent = state.phase === "halftime" ? "ENTRETIEMPO" : `Período ${state.period}`;
  dom.clockDisplay.textContent = formatTime(state.elapsedSeconds);
  dom.clockDisplay.setAttribute("datetime", `PT${state.elapsedSeconds}S`);
  updateStatus();
}
function render() {
  dom.curupaCode.value = state.curupaCode;
  dom.rivalName.value = state.rivalName === "RIVAL" ? "" : state.rivalName;
  renderClock();
  renderCrest(dom.rivalCrestInput, dom.rivalCrestPreview, state.crests.rival);
  renderScore(); renderHistory(); renderSummary(); renderControls();
}
function elapsedNow() {
  if (!state.isRunning) return state.elapsedSeconds;
  return state.runBaseElapsedSeconds + Math.max(0, Math.floor((Date.now() - state.runStartedAtMs) / 1000));
}
function stopTimer() {
  state.elapsedSeconds = elapsedNow();
  state.runStartedAtMs = null;
  state.runBaseElapsedSeconds = state.elapsedSeconds;
  state.isRunning = false;
}
function ensureTick() { if (!state.timerId) state.timerId = setInterval(tick, 250); }
function tick() {
  if (state.matchFinished) return;
  if (state.pauseReason) {
    const slot = Math.floor((Date.now() - pauseStartedAt) / 15000);
    if (slot > lastPauseAlert) { lastPauseAlert = slot; beep(1, true); persistState(); }
    return;
  }
  if (!state.isRunning) return;
  const old = state.elapsedSeconds;
  state.elapsedSeconds = elapsedNow();
  const slot = Math.floor((state.elapsedSeconds - phaseLimit()) / ALERT_SECONDS);
  if (slot >= 0 && slot > lastAlert) {
    lastAlert = slot;
    beep(state.phase === "halftime" ? 2 : 1, true);
  }
  if (state.elapsedSeconds !== old) { persistState(); renderClock(); }
}
function beginClock() {
  state.pauseReason = null; pauseStartedAt = null; lastPauseAlert = 0;
  state.hasStarted = true;
  state.runBaseElapsedSeconds = state.elapsedSeconds;
  state.runStartedAtMs = Date.now();
  state.isRunning = true;
  lastAlert = Math.floor((state.elapsedSeconds - phaseLimit()) / ALERT_SECONDS);
  ensureTick(); persistState(); render();
}
function startTimer() {
  if (state.matchFinished) return;
  unlockAudio();
  if (state.phase === "halftime") {
    silenceAlerts(); stopTimer();
    state.phase = "play"; state.period = 2; state.elapsedSeconds = 0;
    beginClock(); return;
  }
  if (state.isRunning) return;
  silenceAlerts(); beginClock();
}
function togglePause(reason) {
  if (state.matchFinished || state.phase === "halftime" || !state.hasStarted) return;
  unlockAudio(); silenceAlerts();
  if (state.pauseReason === reason) { beginClock(); return; }
  stopTimer(); state.pauseReason = reason;
  pauseStartedAt = Date.now(); lastPauseAlert = 0;
  ensureTick(); persistState(); render();
}
function finishPeriod() {
  if (state.matchFinished || state.phase === "halftime" || !state.hasStarted) return;
  unlockAudio(); silenceAlerts(); stopTimer(); state.pauseReason = null;
  if (state.period === 1) {
    state.phase = "halftime"; state.elapsedSeconds = 0;
    beginClock(); return;
  }
  state.matchFinished = true;
  clearInterval(state.timerId); state.timerId = null;
  persistState(); render(); generateTextFile();
}

function openModal(modal) {
  modal.hidden = false;
  const focusable = modal.querySelector("button, input, select, textarea");
  focusable?.focus();
}

function closeModal(modal) {
  modal.hidden = true;
}

function prepareNewEvent() {
  editingEventId = null;
  document.getElementById("eventModalTitle").textContent = "Evento del partido";
  dom.eventForm.reset();
  dom.eventForm.elements.team.value = "CURUPA";
  dom.eventPeriod.value = String(state.period);
  dom.eventTime.value = formatTime(elapsedNow());
  openModal(dom.eventModal);
}

function openEditEvent(eventId) {
  const event = state.events.find((item) => item.id === eventId);
  if (!event) {
    return;
  }

  editingEventId = eventId;
  if (event.eventKey === "card") {
    document.getElementById("cardsModalTitle").textContent = "Editar tarjeta";
    dom.cardsForm.elements.team.value = event.team;
    dom.cardPeriod.value = String(event.period);
    dom.cardTime.value = event.time;
    dom.cardType.value = event.cardType || Object.keys(CARD_TYPES).find(key => `Tarjeta ${CARD_TYPES[key]}` === event.eventLabel) || "";
    dom.cardPlayerName.value = event.player || "";
    closeModal(dom.historyModal); openModal(dom.cardsModal); return;
  }
  document.getElementById("eventModalTitle").textContent = "Editar incidencia";
  dom.eventForm.elements.team.value = event.team;
  dom.eventPeriod.value = String(event.period);
  dom.eventTime.value = event.time;
  dom.eventType.value = event.eventKey;
  dom.playerName.value = event.player || "";
  closeModal(dom.historyModal);
  openModal(dom.eventModal);
}

function normalizeEventTime(value) {
  const match = String(value || "").trim().match(/^(\d{1,}):(\d{1,2})$/);
  if (!match) {
    return null;
  }

  const minutes = Number(match[1]);
  const seconds = Number(match[2]);
  if (!Number.isInteger(minutes) || !Number.isInteger(seconds) || seconds > 59) {
    return null;
  }

  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

function saveEvent(formData) {
  const eventKey = formData.get("eventType");
  const eventType = EVENT_TYPES[eventKey];
  const team = formData.get("team") === "RIVAL" ? "RIVAL" : "CURUPA";
  const player = String(formData.get("playerName") || "").trim();
  const period = formData.get("eventPeriod") === "2" ? 2 : 1;
  const time = normalizeEventTime(formData.get("eventTime"));

  if (!eventType || !time) {
    alert("Revisá el tiempo. Usá formato MM:SS, por ejemplo 03:25.");
    return false;
  }

  const eventPayload = {
    id: editingEventId || createEventId(),
    period,
    time,
    team,
    eventKey,
    eventLabel: eventType.label,
    value: eventType.points,
    player,
  };

  if (editingEventId) {
    const eventIndex = state.events.findIndex((event) => event.id === editingEventId);
    if (eventIndex !== -1) {
      state.events[eventIndex] = eventPayload;
    }
    editingEventId = null;
  } else {
    state.events.push(eventPayload);
  }

  persistState();
  render();
  return true;
}

function prepareCardsEvent() {
  editingEventId = null;
  document.getElementById("cardsModalTitle").textContent = "Tarjetas";
  dom.cardsForm.reset();
  dom.cardsForm.elements.team.value = "CURUPA";
  dom.cardPeriod.value = String(state.period);
  dom.cardTime.value = formatTime(elapsedNow());
  openModal(dom.cardsModal);
}

function saveCardEvent(formData) {
  const cardType = formData.get("cardType");
  const team = formData.get("team") === "RIVAL" ? "RIVAL" : "CURUPA";
  const period = formData.get("cardPeriod") === "2" ? 2 : 1;
  const time = normalizeEventTime(formData.get("cardTime"));
  const player = String(formData.get("cardPlayerName") || "").trim();
  const cardLabel = CARD_TYPES[cardType];

  if (!cardLabel || !time) {
    alert("Revisá el tiempo. Usá formato MM:SS, por ejemplo 03:25.");
    return false;
  }

  const payload = {
    id: editingEventId || createEventId(),
    period,
    time,
    team,
    eventKey: "card",
    cardType,
    eventLabel: `Tarjeta ${cardLabel}`,
    value: 0,
    player,
  };
  if (editingEventId) {
    const index = state.events.findIndex(event => event.id === editingEventId);
    if (index >= 0) state.events[index] = payload;
  } else state.events.push(payload);
  editingEventId = null;
  persistState(); render(); return true;
}

function deleteEvent(eventId) {
  const eventIndex = state.events.findIndex((event) => event.id === eventId);
  if (eventIndex === -1) {
    return;
  }

  const event = state.events[eventIndex];
  const confirmed = confirm(`¿Borrar este evento?\n\n${event.period} | ${event.time} | ${event.eventLabel} | ${event.player || "-"}`);
  if (!confirmed) {
    return;
  }

  state.events.splice(eventIndex, 1);
  persistState();
  render();
}

function sanitizeFilePart(value) {
  const cleaned = value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]/g, "");
  return cleaned || "Rival";
}

function getTextReport() {
  const date = todayISO();
  const rivalName = getRivalName();
  const score = getScore();
  const summary = getSummary();
  const joinCols = (cols) => cols.map(col => String(col ?? "").replace(/[\t\r\n]/g, " ")).join("\t");

  const lines = [
    "Registro de partido",
    `Fecha: ${date}`,
    `Resultado final: CURUPA ${score.curupa} - ${score.rival} ${rivalName}`,
    "",
    "Historial completo",
    joinCols(["PER", "TIEMPO", "EQUIPO", "JUGADOR", "EVENTO", "VALOR"]),
  ];

  if (state.events.length === 0) {
    lines.push("Sin eventos registrados");
  } else {
    state.events.forEach((event) => {
      lines.push(
        joinCols([
          event.period,
          event.time,
          event.team === "CURUPA" ? "CURUPA" : rivalName,
          event.player || "-",
          event.eventLabel,
          event.value,
        ])
      );
    });
  }

  lines.push("", "Resumen", joinCols(["EVENTO", "CURUPA", "RIVAL"]));
  SUMMARY_ROWS.forEach((eventKey) => {
    lines.push(joinCols([EVENT_TYPES[eventKey].summary, summary[eventKey].CURUPA, summary[eventKey].RIVAL]));
  });

  return `${lines.join("\n")}\n`;
}

function showTextResult(blob, fileName) {
  if (activeTextUrl) {
    URL.revokeObjectURL(activeTextUrl);
  }

  activeTextUrl = URL.createObjectURL(blob);
  dom.textOpenLink.href = activeTextUrl;
  dom.textDownloadLink.href = activeTextUrl;
  dom.textDownloadLink.download = fileName;
  dom.textNotice.hidden = false;

  const downloadLink = document.createElement("a");
  downloadLink.href = activeTextUrl;
  downloadLink.download = fileName;
  downloadLink.style.display = "none";
  document.body.appendChild(downloadLink);
  downloadLink.click();
  downloadLink.remove();
}

function generateTextFile() {
  const date = todayISO();
  const rivalName = getRivalName();
  const fileName = `${date}_${sanitizeFilePart(rivalName)}.txt`;
  const blob = new Blob([getTextReport()], { type: "text/plain;charset=utf-8" });
  showTextResult(blob, fileName);
}

function handleCrestUpload(side, input, preview) {
  const file = input.files?.[0];
  if (!file) {
    return;
  }

  const reader = new FileReader();
  reader.addEventListener("load", () => {
    state.crests[side] = String(reader.result || "");
    renderCrest(input, preview, state.crests[side]);
    persistState();
  });
  reader.readAsDataURL(file);
}

function resetMatch() {
  const confirmed = confirm("¿Iniciar un partido nuevo y borrar el historial actual?");
  if (!confirmed) {
    return;
  }

  stopTimer();
  silenceAlerts();
  clearInterval(state.timerId); state.timerId = null;
  state.phase = "play"; state.hasStarted = false;
  state.period = 1;
  state.elapsedSeconds = 0;
  state.runBaseElapsedSeconds = 0;
  state.runStartedAtMs = null;
  state.pauseReason = null;
  state.matchFinished = false;
  state.events = [];
  lastAlert = -1; lastPauseAlert = 0; pauseStartedAt = null; editingEventId = null;
  dom.textNotice.hidden = true;
  if (activeTextUrl) { URL.revokeObjectURL(activeTextUrl); activeTextUrl = ""; }
  setStatus("Listo para iniciar");
  persistState();
  render();
}

function bindEvents() {
  dom.startPeriodBtn.addEventListener("click", startTimer);
  dom.endPeriodBtn.addEventListener("click", finishPeriod);
  dom.refereePauseBtn.addEventListener("click", () => togglePause("referee"));
  dom.cardsBtn.addEventListener("click", prepareCardsEvent);
  dom.eventBtn.addEventListener("click", prepareNewEvent);
  dom.historyBtn.addEventListener("click", () => openModal(dom.historyModal));
  dom.downloadTextBtn.addEventListener("click", generateTextFile);
  dom.closeTextNoticeBtn.addEventListener("click", () => {
    dom.textNotice.hidden = true;
  });
  dom.newMatchBottomBtn.addEventListener("click", resetMatch);

  dom.historyBody.addEventListener("click", (event) => {
    const deleteButton = event.target.closest(".delete-event-button");
    if (deleteButton) {
      deleteEvent(deleteButton.dataset.eventId);
      return;
    }

    const editButton = event.target.closest(".edit-event-button");
    if (editButton) {
      openEditEvent(editButton.dataset.eventId);
    }
  });

  dom.curupaCode.addEventListener("input", (event) => {
    state.curupaCode = event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4);
    event.target.value = state.curupaCode;
    persistState();
    renderScore();
  });

  dom.rivalName.addEventListener("input", (event) => {
    state.rivalName = event.target.value.trim() || "RIVAL";
    persistState();
    renderScore();
  });

  dom.rivalCrestInput.addEventListener("change", () => handleCrestUpload("rival", dom.rivalCrestInput, dom.rivalCrestPreview));

  dom.eventForm.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!saveEvent(new FormData(dom.eventForm))) return;
    dom.eventForm.reset();
    dom.eventForm.elements.team.value = "CURUPA";
    editingEventId = null;
    document.getElementById("eventModalTitle").textContent = "Evento del partido";
    closeModal(dom.eventModal);
  });

  dom.cardsForm.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!saveCardEvent(new FormData(dom.cardsForm))) return;
    closeModal(dom.cardsModal);
  });

  document.addEventListener("pointerdown", unlockAudio);
  document.addEventListener("keydown", unlockAudio);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) tick(); });
  window.addEventListener("pagehide", persistState);
  document.addEventListener("click", (event) => {
    const closeTarget = event.target.closest("[data-close-modal]");
    if (closeTarget) {
      closeModal(document.getElementById(closeTarget.dataset.closeModal));
    }
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      closeModal(dom.eventModal);
      closeModal(dom.cardsModal);
      closeModal(dom.historyModal);
    }
  });

  [dom.eventModal, dom.cardsModal, dom.historyModal].forEach((modal) => {
    modal.addEventListener("click", (event) => {
      if (event.target === modal) {
        closeModal(modal);
      }
    });
  });
}

function registerServiceWorker() {
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("sw.js").catch(() => {
      // The app still works as a normal web page if registration is unavailable.
    });
  }
}

restoreState();
if ((state.pauseReason || state.isRunning) && !state.matchFinished) ensureTick();
bindEvents();
render();
registerServiceWorker();

