(() => {
  "use strict";

  const APP_NAME = "Five Guess";
  const MAX_GUESSES = 6;
  const WORD_LEN = 5;
  const SAVE_KEY = "five-guess-save";

  const ANSWERS = window.WORDLE_ANSWERS;
  const VALID_GUESSES = new Set([...ANSWERS, ...window.WORDLE_EXTRA_GUESSES]);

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

  function shuffledAnswers(seedStr) {
    const rng = mulberry32(hashSeed(seedStr));
    const pool = [...ANSWERS];
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    return pool;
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

  // DOM
  const $ = (id) => document.getElementById(id);
  const boardEl = $("board");
  const keyboardEl = $("keyboard");
  const resultEl = $("result");
  const toastEl = $("toast");
  const themeBtn = $("themeBtn");
  const statsModal = $("statsModal");

  // State. Words are dealt like a deck of cards: the list is shuffled once and
  // nothing repeats until every word has been played.
  let deck = { seed: newSeed(), pos: 0 };
  let game = null; // { word, guesses, current, status, hints }
  let stats = { played: 0, won: 0, streak: 0, best: 0, dist: [0, 0, 0, 0, 0, 0] };
  let toastTimer = null;

  function newSeed() {
    return `${Date.now()}-${Math.random()}`;
  }

  function save() {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify({ deck, game, stats }));
    } catch (_) {}
  }

  function load() {
    try {
      const d = JSON.parse(localStorage.getItem(SAVE_KEY));
      if (!d || !d.game || !d.deck || !d.stats) return false;
      ({ deck, game, stats } = d);
      return true;
    } catch (_) {
      return false;
    }
  }

  function nextWord() {
    const last = game && game.word;
    if (deck.pos >= ANSWERS.length) deck = { seed: newSeed(), pos: 0 };
    let word = shuffledAnswers(deck.seed)[deck.pos++];
    if (word === last) word = shuffledAnswers(deck.seed)[deck.pos++];
    game = { word, guesses: [], current: "", status: "playing", hints: [] };
    save();
    renderAll();
  }

  function showToast(msg, ms = 1600) {
    toastEl.textContent = msg;
    toastEl.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove("show"), ms);
  }

  function renderHeader() {
    $("streakLabel").textContent = stats.played
      ? `Solved ${stats.won} · Streak ${stats.streak}`
      : "Unlimited play";
  }

  function renderBoard(animateRow = -1, popLast = false) {
    boardEl.innerHTML = "";
    const hintMap = {};
    game.hints.forEach((h) => { hintMap[h.idx] = h.letter; });

    for (let r = 0; r < MAX_GUESSES; r++) {
      const rowEl = document.createElement("div");
      rowEl.className = "row";
      const isPast = r < game.guesses.length;
      const isCurrent = r === game.guesses.length && game.status === "playing";
      const evals = isPast ? evaluateGuess(game.guesses[r], game.word) : null;

      for (let c = 0; c < WORD_LEN; c++) {
        const tile = document.createElement("div");
        tile.className = "tile";
        if (isPast) {
          tile.textContent = game.guesses[r][c];
          tile.classList.add(evals[c]);
          tile.setAttribute("aria-label", `${game.guesses[r][c]} ${evals[c]}`);
          if (r === animateRow) {
            tile.classList.add("flip");
            tile.style.animationDelay = `${c * 90}ms`;
          }
        } else if (isCurrent) {
          const ch = game.current[c];
          if (ch) {
            tile.textContent = ch;
            tile.classList.add("filled");
            if (popLast && c === game.current.length - 1) tile.classList.add("pop");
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
      [..."QWERTYUIOP"],
      ["SPACER", ..."ASDFGHJKL", "SPACER"],
      [..."ZXCVBNM", "BACK"],
      ["ENTER"],
    ];
    const rank = { absent: 1, present: 2, correct: 3 };
    const letterState = {};
    game.guesses.forEach((g) => {
      evaluateGuess(g, game.word).forEach((res, i) => {
        if (!letterState[g[i]] || rank[res] > rank[letterState[g[i]]]) letterState[g[i]] = res;
      });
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
          btn.classList.add(k === "ENTER" ? "enter" : "wide");
          btn.textContent = k === "ENTER" ? "ENTER" : "⌫";
          if (k === "BACK") btn.setAttribute("aria-label", "Backspace");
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

  // When a word is finished, the result and Next button cover the keyboard.
  function renderResult() {
    const done = game.status !== "playing";
    resultEl.classList.toggle("hidden", !done);
    keyboardEl.classList.toggle("covered", done);
    if (!done) return;
    $("resultText").textContent = game.status === "won"
      ? `Solved in ${game.guesses.length}/${MAX_GUESSES}!`
      : `The word was ${game.word}`;
  }

  function renderAll(animateRow = -1) {
    renderHeader();
    renderBoard(animateRow);
    renderKeyboard();
    renderResult();
  }

  function shakeCurrentRow() {
    const rowEl = boardEl.children[game.guesses.length];
    if (!rowEl) return;
    rowEl.classList.remove("shake");
    void rowEl.offsetWidth;
    rowEl.classList.add("shake");
  }

  function finish(won) {
    game.status = won ? "won" : "lost";
    stats.played++;
    if (won) {
      stats.won++;
      stats.streak++;
      stats.best = Math.max(stats.best, stats.streak);
      stats.dist[game.guesses.length - 1]++;
    } else {
      stats.streak = 0;
    }
  }

  function handleKey(key) {
    if (game.status !== "playing") {
      if (key === "ENTER") nextWord();
      return;
    }
    if (key === "BACK") {
      game.current = game.current.slice(0, -1);
      save();
      renderBoard();
    } else if (key === "ENTER") {
      if (game.current.length < WORD_LEN) {
        shakeCurrentRow();
        showToast("Need 5 letters");
        return;
      }
      if (!VALID_GUESSES.has(game.current)) {
        shakeCurrentRow();
        showToast("Not in word list");
        return;
      }
      const guess = game.current;
      game.guesses.push(guess);
      game.current = "";
      if (guess === game.word) finish(true);
      else if (game.guesses.length >= MAX_GUESSES) finish(false);
      save();
      renderAll(game.guesses.length - 1);
    } else if (/^[A-Z]$/.test(key) && game.current.length < WORD_LEN) {
      game.current += key;
      save();
      renderBoard(-1, true);
    }
  }

  function giveHint() {
    if (game.status !== "playing") return;
    const known = new Set(game.hints.map((h) => h.idx));
    game.guesses.forEach((g) => {
      for (let i = 0; i < WORD_LEN; i++) if (g[i] === game.word[i]) known.add(i);
    });
    const idx = [0, 1, 2, 3, 4].find((i) => !known.has(i));
    if (idx === undefined) {
      showToast("All positions revealed");
      return;
    }
    game.hints.push({ idx, letter: game.word[idx] });
    save();
    renderBoard();
    showToast(`Hint: Letter ${idx + 1} is ${game.word[idx]}`);
  }

  function openStats() {
    const pct = stats.played ? Math.round((stats.won / stats.played) * 100) : 0;
    const box = (n, l) => `<div class="stat-box"><div class="stat-num">${n}</div><div class="stat-lbl">${l}</div></div>`;
    $("statsRow").innerHTML =
      box(stats.played, "Played") + box(`${pct}%`, "Solved") + box(stats.streak, "Streak") + box(stats.best, "Best");
    const max = Math.max(1, ...stats.dist);
    $("distList").innerHTML = stats.dist
      .map((n, i) => `<div class="dist-row"><span>${i + 1}</span><div class="dist-track"><div class="dist-bar" style="width:${(n / max) * 100}%"></div></div><span>${n}</span></div>`)
      .join("");
    statsModal.classList.remove("hidden");
  }

  const closeStats = () => statsModal.classList.add("hidden");

  // Shares the colored grid, never the word itself.
  function buildShareText() {
    const icon = { correct: "🟩", present: "🟨", absent: "⬛" };
    const score = game.status === "won" ? game.guesses.length : "X";
    const hints = game.hints.length ? ` 💡${game.hints.length}` : "";
    const grid = game.guesses.map((g) => evaluateGuess(g, game.word).map((r) => icon[r]).join(""));
    return `${APP_NAME} ${score}/${MAX_GUESSES}${hints} · Streak ${stats.streak}\n\n${grid.join("\n")}`;
  }

  async function share() {
    const text = buildShareText();
    try {
      if (navigator.share) return await navigator.share({ text });
    } catch (err) {
      if (err && err.name === "AbortError") return; // share sheet was dismissed
    }
    try {
      await navigator.clipboard.writeText(text);
      showToast("Copied to clipboard!");
    } catch (_) {
      showToast("Could not copy");
    }
  }

  // Events
  themeBtn.addEventListener("click", () => {
    const root = document.documentElement;
    const next = root.getAttribute("data-theme") === "dark" ? "light" : "dark";
    root.setAttribute("data-theme", next);
    try { localStorage.setItem("five-guess-theme", next); } catch (_) {}
  });

  $("hintBtn").addEventListener("click", giveHint);
  $("statsBtn").addEventListener("click", openStats);
  $("closeStats").addEventListener("click", closeStats);
  $("nextBtn").addEventListener("click", nextWord);
  $("shareBtn").addEventListener("click", share);
  statsModal.addEventListener("click", (e) => { if (e.target === statsModal) closeStats(); });

  window.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (!statsModal.classList.contains("hidden")) {
      if (e.key === "Escape") closeStats();
      return;
    }
    if (e.repeat && e.key !== "Backspace") return;
    if (e.key === "Enter") {
      e.preventDefault(); // stop Enter from also clicking a focused button
      handleKey("ENTER");
    } else if (e.key === "Backspace") handleKey("BACK");
    else if (/^[a-zA-Z]$/.test(e.key)) handleKey(e.key.toUpperCase());
  });

  // Restore theme
  try {
    const savedTheme = localStorage.getItem("five-guess-theme");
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
    if (document.visibilityState === "visible" && swReg) swReg.update().catch(() => {});
  });

  // Tell iPhone visitors in a browser how to install.
  const installTip = $("installTip");
  const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent);
  const installed = navigator.standalone || matchMedia("(display-mode: standalone)").matches;
  let tipDismissed = false;
  try { tipDismissed = localStorage.getItem("five-guess-tip") === "off"; } catch (_) {}
  if (isIOS && !installed && !tipDismissed) installTip.classList.remove("hidden");
  $("closeTip").addEventListener("click", () => {
    installTip.classList.add("hidden");
    try { localStorage.setItem("five-guess-tip", "off"); } catch (_) {}
  });

  if (load()) renderAll();
  else nextWord();
})();
