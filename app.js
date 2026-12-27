(() => {
  "use strict";

  const PUZZLE_COUNT = 10;
  const MAX_GUESSES = 6;
  const WORD_LEN = 5;

  const ANSWERS = (window.WORDLE_ANSWERS || []).map((w) => w.toUpperCase());
  const VALID_GUESSES = new Set([
    ...ANSWERS,
    ...(window.WORDLE_EXTRA_GUESSES || []).map((w) => w.toUpperCase()),
  ]);

  // Deterministic PRNG (Mulberry32) seeded from date string YYYY-MM-DD
  function hashSeed(str) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function getLocalDateKey() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function shuffledAnswers(seedStr) {
    const rng = mulberry32(hashSeed(seedStr));
    const pool = [...ANSWERS];
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    return pool;
  }

  function pickRandomWords(seedStr) {
    return shuffledAnswers(seedStr).slice(0, PUZZLE_COUNT);
  }

  // Deal the list out like a deck of cards, 10 a day, and reshuffle only when it
  // runs out, so no daily word repeats within a cycle.
  function pickDailyWords(dateKey) {
    const [y, m, d] = dateKey.split("-").map(Number);
    const day = Math.floor(Date.UTC(y, m - 1, d) / 86400000);
    const daysPerCycle = Math.floor(ANSWERS.length / PUZZLE_COUNT);
    const start = (day % daysPerCycle) * PUZZLE_COUNT;
    return shuffledAnswers(`cycle-${Math.floor(day / daysPerCycle)}`)
      .slice(start, start + PUZZLE_COUNT);
  }

  function evaluateGuess(guess, target) {
    const res = Array(WORD_LEN).fill("absent");
    const counts = {};
    for (let i = 0; i < WORD_LEN; i++) {
      if (guess[i] === target[i]) {
        res[i] = "correct";
      } else {
        counts[target[i]] = (counts[target[i]] || 0) + 1;
      }
    }
    for (let i = 0; i < WORD_LEN; i++) {
      if (res[i] === "correct") continue;
      const ch = guess[i];
      if (counts[ch] > 0) {
        res[i] = "present";
        counts[ch]--;
      }
    }
    return res;
  }

  // State
  let todayKey = getLocalDateKey();
  let mode = "daily"; // "daily" | "random"
  let activeIdx = 0;
  let puzzles = [];
  let toastTimer = null;
  let summaryTimer = null;

  // DOM
  const dateLabel = document.getElementById("dateLabel");
  const modeBtn = document.getElementById("modeBtn");
  const themeBtn = document.getElementById("themeBtn");
  const hintBtn = document.getElementById("hintBtn");
  const summaryBtn = document.getElementById("summaryBtn");
  const switcherEl = document.getElementById("switcher");
  const boardEl = document.getElementById("board");
  const keyboardEl = document.getElementById("keyboard");
  const toastEl = document.getElementById("toast");
  const summaryModal = document.getElementById("summaryModal");
  const closeSummary = document.getElementById("closeSummary");
  const summaryTitle = document.getElementById("summaryTitle");
  const summaryStats = document.getElementById("summaryStats");
  const summaryList = document.getElementById("summaryList");
  const shareBtn = document.getElementById("shareBtn");
  const newRandomBtn = document.getElementById("newRandomBtn");

  const DAILY_PREFIX = "ten-wordle-daily-";
  const RANDOM_KEY = "ten-wordle-random";
  const MODE_KEY = "ten-wordle-mode";

  function storageKey() {
    return mode === "daily" ? DAILY_PREFIX + todayKey : RANDOM_KEY;
  }

  function saveState() {
    try {
      localStorage.setItem(storageKey(), JSON.stringify({ activeIdx, puzzles }));
      localStorage.setItem(MODE_KEY, mode);
    } catch (_) {}
  }

  // Restores the saved set for the current mode. Returns false if there is none.
  function restoreState(expectedWords) {
    try {
      const parsed = JSON.parse(localStorage.getItem(storageKey()));
      if (!parsed || !Array.isArray(parsed.puzzles)) return false;
      if (parsed.puzzles.length !== PUZZLE_COUNT) return false;
      // If the word list was updated, drop the old set so both phones stay in sync.
      if (expectedWords && parsed.puzzles.some((p, i) => p.word !== expectedWords[i])) return false;
      puzzles = parsed.puzzles;
      activeIdx = Math.min(PUZZLE_COUNT - 1, Math.max(0, parsed.activeIdx || 0));
      return true;
    } catch (_) {
      return false;
    }
  }

  function startSet(words) {
    puzzles = words.map((word) => ({
      word,
      guesses: [],
      current: "",
      status: "playing", // "playing" | "won" | "lost"
      hints: [], // array of { idx, letter }
    }));
    activeIdx = 0;
    saveState();
  }

  function loadDailyState() {
    const words = pickDailyWords(todayKey);
    if (!restoreState(words)) startSet(words);
    try {
      Object.keys(localStorage)
        .filter((k) => k.startsWith(DAILY_PREFIX) && k !== DAILY_PREFIX + todayKey)
        .forEach((k) => localStorage.removeItem(k));
      localStorage.setItem(MODE_KEY, mode);
    } catch (_) {}
  }

  function loadRandomState() {
    if (!restoreState()) startSet(pickRandomWords(`${Date.now()}-${Math.random()}`));
    else saveState();
  }

  function startRandomSet() {
    startSet(pickRandomWords(`${Date.now()}-${Math.random()}`));
    renderAll();
  }

  // A Home Screen app can stay open for days, so check the date when it returns.
  function rollOverIfNewDay() {
    const now = getLocalDateKey();
    if (now === todayKey) return;
    todayKey = now;
    if (mode !== "daily") return;
    summaryModal.classList.add("hidden");
    loadDailyState();
    renderAll();
    showToast("New Daily 10!");
  }

  function showToast(msg, ms = 1600) {
    toastEl.textContent = msg;
    toastEl.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove("show"), ms);
  }

  function renderHeader() {
    dateLabel.textContent = mode === "daily" ? todayKey : "Random Practice";
    modeBtn.textContent = mode === "daily" ? "Daily" : "Random";
    newRandomBtn.classList.toggle("hidden", mode !== "random");
    summaryTitle.textContent = mode === "daily" ? `Daily Summary (${todayKey})` : "Random Set Summary";
  }

  function renderSwitcher() {
    switcherEl.innerHTML = "";
    puzzles.forEach((p, idx) => {
      const btn = document.createElement("button");
      btn.className = "sw-btn";
      if (idx === activeIdx) btn.classList.add("active");
      if (p.status === "won") btn.classList.add("won");
      else if (p.status === "lost") btn.classList.add("lost");
      else if (p.guesses.length > 0) btn.classList.add("progress");
      btn.textContent = String(idx + 1);
      btn.setAttribute("aria-label", `Puzzle ${idx + 1}`);
      btn.addEventListener("click", () => {
        activeIdx = idx;
        saveState();
        renderAll();
      });
      switcherEl.appendChild(btn);
    });
  }

  function renderBoard(animateRow = -1, popLast = false) {
    const p = puzzles[activeIdx];
    boardEl.innerHTML = "";
    const hintMap = {};
    p.hints.forEach((h) => { hintMap[h.idx] = h.letter; });

    for (let r = 0; r < MAX_GUESSES; r++) {
      const rowEl = document.createElement("div");
      rowEl.className = "row";

      const isPast = r < p.guesses.length;
      const isCurrent = r === p.guesses.length && p.status === "playing";
      const evals = isPast ? evaluateGuess(p.guesses[r], p.word) : null;

      for (let c = 0; c < WORD_LEN; c++) {
        const tile = document.createElement("div");
        tile.className = "tile";

        if (isPast) {
          tile.textContent = p.guesses[r][c];
          tile.classList.add(evals[c]);
          if (r === animateRow) {
              tile.classList.add("flip");
              tile.style.animationDelay = `${c * 90}ms`;
            }
        } else if (isCurrent) {
          const ch = p.current[c];
          if (ch) {
            tile.textContent = ch;
            tile.classList.add("filled");
            if (popLast && c === p.current.length - 1) tile.classList.add("pop");
          } else if (hintMap[c]) {
            tile.textContent = hintMap[c];
            tile.classList.add("hinted");
          }
        }

        rowEl.appendChild(tile);
      }

      boardEl.appendChild(rowEl);
    }
  }

  function renderKeyboard() {
    const rows = [
      ["Q","W","E","R","T","Y","U","I","O","P"],
      ["SPACER","A","S","D","F","G","H","J","K","L","SPACER"],
      ["ENTER","Z","X","C","V","B","N","M","BACK"],
    ];

    const rank = { absent: 1, present: 2, correct: 3 };
    const letterState = {};
    const p = puzzles[activeIdx];

    p.guesses.forEach((g) => {
      const res = evaluateGuess(g, p.word);
      for (let i = 0; i < WORD_LEN; i++) {
        const ch = g[i];
        if (!letterState[ch] || rank[res[i]] > rank[letterState[ch]]) {
          letterState[ch] = res[i];
        }
      }
    });

    keyboardEl.innerHTML = "";
    rows.forEach((row) => {
      const rEl = document.createElement("div");
      rEl.className = "kb-row";
      row.forEach((k) => {
        if (k === "SPACER") {
          const sp = document.createElement("div");
          sp.className = "key spacer";
          rEl.appendChild(sp);
          return;
        }
        const btn = document.createElement("button");
        btn.className = "key";
        if (k === "ENTER" || k === "BACK") {
          btn.classList.add("wide");
          btn.textContent = k === "ENTER" ? "ENTER" : "⌫";
        } else {
          btn.textContent = k;
          if (letterState[k]) btn.classList.add(letterState[k]);
        }
        btn.addEventListener("click", () => handleKey(k));
        rEl.appendChild(btn);
      });
      keyboardEl.appendChild(rEl);
    });
  }

  function renderAll(animateRow = -1) {
    renderHeader();
    renderSwitcher();
    renderBoard(animateRow);
    renderKeyboard();
  }

  function shakeCurrentRow() {
    const p = puzzles[activeIdx];
    const rowEl = boardEl.children[p.guesses.length];
    if (!rowEl) return;
    rowEl.classList.remove("shake");
    void rowEl.offsetWidth;
    rowEl.classList.add("shake");
  }

  function handleKey(key) {
    const p = puzzles[activeIdx];
    if (p.status !== "playing") {
      if (key === "ENTER") {
        let next = puzzles.findIndex((x, i) => i > activeIdx && x.status === "playing");
        if (next === -1) next = puzzles.findIndex((x) => x.status === "playing");
        if (next !== -1) {
          activeIdx = next;
          saveState();
          renderAll();
        } else {
          openSummary();
        }
      }
      return;
    }

    if (key === "BACK") {
      p.current = p.current.slice(0, -1);
      saveState();
      renderBoard();
      return;
    }

    if (key === "ENTER") {
      if (p.current.length < WORD_LEN) {
        shakeCurrentRow();
        showToast("Need 5 letters");
        return;
      }
      if (!VALID_GUESSES.has(p.current)) {
        shakeCurrentRow();
        showToast("Not in word list");
        return;
      }

      const guess = p.current;
      p.guesses.push(guess);
      p.current = "";
      const rowIndex = p.guesses.length - 1;

      const more = puzzles.some((x) => x !== p && x.status === "playing");
      const nextTip = more ? " · ENTER for next" : "";
      if (guess === p.word) {
        p.status = "won";
        showToast(`Solved in ${p.guesses.length}/${MAX_GUESSES}!${nextTip}`, 2600);
      } else if (p.guesses.length >= MAX_GUESSES) {
        p.status = "lost";
        showToast(`Word was ${p.word}${nextTip}`, 3200);
      }

      saveState();
      renderAll(rowIndex);

      if (puzzles.every((x) => x.status !== "playing")) {
        clearTimeout(summaryTimer);
        summaryTimer = setTimeout(openSummary, 1600);
      }
      return;
    }

    if (/^[A-Z]$/.test(key) && p.current.length < WORD_LEN) {
      p.current += key;
      saveState();
      renderBoard(-1, true);
    }
  }

  function giveHint() {
    const p = puzzles[activeIdx];
    if (p.status !== "playing") return;

    const solvedIdx = new Set();
    p.guesses.forEach((g) => {
      for (let i = 0; i < WORD_LEN; i++) {
        if (g[i] === p.word[i]) solvedIdx.add(i);
      }
    });
    p.hints.forEach((h) => solvedIdx.add(h.idx));

    const remaining = [];
    for (let i = 0; i < WORD_LEN; i++) {
      if (!solvedIdx.has(i)) remaining.push(i);
    }

    if (remaining.length === 0) {
      showToast("All positions revealed");
      return;
    }

    const idx = remaining[0];
    p.hints.push({ idx, letter: p.word[idx] });
    saveState();
    renderBoard();
    showToast(`Hint: Letter ${idx + 1} is ${p.word[idx]}`);
  }

  function buildShareText() {
    const solved = puzzles.filter((p) => p.status === "won").length;
    const header =
      mode === "daily"
        ? `10-Wordle Daily (${todayKey}) — ${solved}/${PUZZLE_COUNT}`
        : `10-Wordle Random — ${solved}/${PUZZLE_COUNT}`;
    const lines = puzzles.map((p, i) => {
      const score =
        p.status === "won" ? `${p.guesses.length}/6` : p.status === "lost" ? "X/6" : "…";
      const hints = p.hints.length ? ` 💡${p.hints.length}` : "";
      const icon = p.status === "won" ? "🟩" : p.status === "lost" ? "⬛" : "⬜";
      return `${String(i + 1).padStart(2, "0")}. ${icon} ${score}${hints}`;
    });
    return `${header}\n\n${lines.join("\n")}`;
  }

  function openSummary() {
    const won = puzzles.filter((p) => p.status === "won").length;
    const played = puzzles.filter((p) => p.status !== "playing").length;
    const avg =
      won > 0
        ? (
            puzzles
              .filter((p) => p.status === "won")
              .reduce((s, p) => s + p.guesses.length, 0) / won
          ).toFixed(1)
        : "—";

    summaryStats.innerHTML = `
      <div class="stat-box"><div class="stat-num">${won}/${PUZZLE_COUNT}</div><div class="stat-lbl">Solved</div></div>
      <div class="stat-box"><div class="stat-num">${played}/${PUZZLE_COUNT}</div><div class="stat-lbl">Finished</div></div>
      <div class="stat-box"><div class="stat-num">${avg}</div><div class="stat-lbl">Avg Guesses</div></div>
    `;

    summaryList.innerHTML = "";
    puzzles.forEach((p, i) => {
      const div = document.createElement("div");
      div.className = "summary-item";
      const wordLabel = p.status === "playing" ? "•••••" : p.word;
      const scoreLabel =
        p.status === "won" ? `${p.guesses.length}/6` : p.status === "lost" ? "X/6" : "—";
      div.innerHTML = `<span>#${i + 1} <strong>${wordLabel}</strong></span><span>${scoreLabel}</span>`;
      summaryList.appendChild(div);
    });

    summaryModal.classList.remove("hidden");
  }

  // Events
  themeBtn.addEventListener("click", () => {
    const root = document.documentElement;
    const next = root.getAttribute("data-theme") === "dark" ? "light" : "dark";
    root.setAttribute("data-theme", next);
    try { localStorage.setItem("ten-wordle-theme", next); } catch (_) {}
  });

  modeBtn.addEventListener("click", () => {
    if (mode === "daily") {
      mode = "random";
      loadRandomState();
      renderAll();
      showToast("Random practice mode");
    } else {
      mode = "daily";
      todayKey = getLocalDateKey();
      loadDailyState();
      renderAll();
      showToast("Back to Daily 10");
    }
  });

  hintBtn.addEventListener("click", giveHint);
  summaryBtn.addEventListener("click", openSummary);
  closeSummary.addEventListener("click", () => summaryModal.classList.add("hidden"));
  summaryModal.addEventListener("click", (e) => {
    if (e.target === summaryModal) summaryModal.classList.add("hidden");
  });

  shareBtn.addEventListener("click", async () => {
    const text = buildShareText();
    try {
      if (navigator.share) {
        await navigator.share({ text });
      } else {
        await navigator.clipboard.writeText(text);
        showToast("Copied to clipboard!");
      }
    } catch (err) {
      if (err && err.name === "AbortError") return; // share sheet was dismissed
      try {
        await navigator.clipboard.writeText(text);
        showToast("Copied to clipboard!");
      } catch (__) {
        showToast("Could not copy");
      }
    }
  });

  newRandomBtn.addEventListener("click", () => {
    summaryModal.classList.add("hidden");
    startRandomSet();
  });

  window.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (!summaryModal.classList.contains("hidden")) {
      if (e.key === "Escape") summaryModal.classList.add("hidden");
      return;
    }
    if (e.repeat && e.key !== "Backspace") return;
    if (e.key === "Enter") {
      e.preventDefault(); // stop Enter from also clicking a focused button
      handleKey("ENTER");
    }
    else if (e.key === "Backspace") handleKey("BACK");
    else if (/^[a-zA-Z]$/.test(e.key)) handleKey(e.key.toUpperCase());
  });

  // Restore theme
  try {
    const savedTheme = localStorage.getItem("ten-wordle-theme");
    if (savedTheme === "light" || savedTheme === "dark") {
      document.documentElement.setAttribute("data-theme", savedTheme);
    }
  } catch (_) {}

  // Offline support, plus automatic updates when a new version is published.
  let swReg = null;
  if ("serviceWorker" in navigator) {
    const hadController = !!navigator.serviceWorker.controller;
    let reloading = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (!hadController || reloading) return;
      reloading = true;
      location.reload(); // progress is already saved
    });
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./sw.js").then((r) => { swReg = r; }).catch(() => {});
    });
  }

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") return;
    rollOverIfNewDay();
    if (swReg) swReg.update().catch(() => {});
  });
  window.addEventListener("pageshow", rollOverIfNewDay);

  // Tell iPhone visitors in a browser how to install.
  const installTip = document.getElementById("installTip");
  const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent);
  const installed = navigator.standalone || matchMedia("(display-mode: standalone)").matches;
  let tipDismissed = false;
  try { tipDismissed = localStorage.getItem("ten-wordle-tip") === "off"; } catch (_) {}
  if (isIOS && !installed && !tipDismissed) installTip.classList.remove("hidden");
  document.getElementById("closeTip").addEventListener("click", () => {
    installTip.classList.add("hidden");
    try { localStorage.setItem("ten-wordle-tip", "off"); } catch (_) {}
  });

  try {
    if (localStorage.getItem(MODE_KEY) === "random") mode = "random";
  } catch (_) {}
  if (mode === "random") loadRandomState();
  else loadDailyState();
  renderAll();
})();
