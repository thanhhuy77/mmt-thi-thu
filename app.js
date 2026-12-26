(() => {
  'use strict';

  const ALL_QUESTIONS = window.MMT_QUESTIONS || [];
  const STORAGE_PROGRESS_KEY = 'mmt_quiz_mastery_v1';
  const STORAGE_SESSION_KEY = 'mmt_quiz_active_session_v1';
  const STORAGE_SETTINGS_KEY = 'mmt_quiz_settings_v1';
  const STORAGE_THEME_KEY = 'mmt_quiz_theme_v1';
  const STORAGE_HISTORY_KEY = 'mmt_quiz_history_v1';

  const CHAPTER_DEFS = [
    {
      id: '0',
      short: 'Phần 0',
      title: 'Câu hỏi Ghép nối tổng hợp',
      desc: 'Ghép chuẩn IEEE, tầng OSI – PDU, kích thước header, tiện ích lệnh, Port dịch vụ và thiết bị mạng.'
    },
    {
      id: '1',
      short: 'Chương 1',
      title: 'Tổng quan về Mạng máy tính',
      desc: 'OSI, TCP/IP, thiết bị mạng, miền đụng độ/quảng bá, cáp mạng, Ethernet/MAC/Wi-Fi, TCP/UDP/ICMP, ARP và đường đi gói tin.'
    },
    {
      id: '2',
      short: 'Chương 2',
      title: 'Địa chỉ IP (IPv4, Subnetting, VLSM, IPv6)',
      desc: 'Đổi cơ số nhị phân/hex, phân lớp IP, Private/Public, NAT, chia subnet FLSM/VLSM, CIDR và IPv6.'
    },
    {
      id: '3',
      short: 'Chương 3',
      title: 'Các kỹ thuật phổ biến trên hạ tầng mạng',
      desc: 'Cơ chế Switch (Learn/Filter/Forward/Flood), Định tuyến (Static, RIP, IGRP, OSPF), VLAN/Trunk/VTP và STP.'
    },
    {
      id: '4',
      short: 'Chương 4',
      title: 'Dịch vụ mạng (DHCP, DNS, WEB, FTP, Email)',
      desc: 'Port TCP/UDP, DHCP DORA & Relay Agent, bản ghi DNS (A, PTR, MX, NS), HTTP/HTTPS, FTP Active/Passive và SMTP/POP3/IMAP.'
    },
    {
      id: '5',
      short: 'Chương 5',
      title: 'Các mô hình quản trị hệ thống mạng',
      desc: 'Workgroup, Domain, Active Directory (AD DS), User/Roaming Profile, quyền Share & NTFS, quy tắc Copy/Move.',
      hasHeavyWarnings: true
    },
    {
      id: '6',
      short: 'Chương 6',
      title: 'An ninh mạng',
      desc: 'Mô hình CIA, kiến trúc AAA, tấn công chủ động/bị động, DoS, bảo mật nhiều lớp, Firewall, IDS, SNMP và Port Security.'
    }
  ];

  // --- Persistent State ---
  let settings = loadJson(STORAGE_SETTINGS_KEY, {
    mode: 'practice',     // 'practice' | 'exam'
    keyMode: 'tech',      // 'tech' | 'moodle'
    shuffleQ: false,
    shuffleOpt: false,
    hideDup: false,
    mockCount: 50,        // 40 | 50 | 60 | 0 (all)
    mockMinutes: 60       // 45 | 60 | 90 | 0 (unlimited)
  });

  // mastery: { [qid]: { status: 'correct' | 'wrong', attempts: number } }
  let mastery = loadJson(STORAGE_PROGRESS_KEY, {});
  let examHistory = loadArrayJson(STORAGE_HISTORY_KEY);
  let activeSession = null;
  let timerInterval = null;
  let paletteFilter = 'all';

  // --- DOM Helpers ---
  const $ = (id) => document.getElementById(id);

  function loadArrayJson(key) {
    try {
      const raw = localStorage.getItem(key);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function saveHistory() {
    localStorage.setItem(STORAGE_HISTORY_KEY, JSON.stringify(examHistory.slice(0, 30)));
  }

  function loadJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? { ...fallback, ...JSON.parse(raw) } : fallback;
    } catch {
      return fallback;
    }
  }

  function saveSettings() {
    localStorage.setItem(STORAGE_SETTINGS_KEY, JSON.stringify(settings));
  }

  function saveMastery() {
    localStorage.setItem(STORAGE_PROGRESS_KEY, JSON.stringify(mastery));
  }

  function saveSession() {
    if (activeSession && !activeSession.submitted) {
      localStorage.setItem(STORAGE_SESSION_KEY, JSON.stringify(activeSession));
    }
  }

  function clearSavedSession() {
    localStorage.removeItem(STORAGE_SESSION_KEY);
  }

  function escHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatInlineMd(str) {
    let html = escHtml(str);
    html = html.replace(/`([^`]+)`/g, '<code>$1</code>');
    html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    html = html.replace(/\*([^*]+)\*/g, '<em>$1</em>');
    return html;
  }

  function shuffleArray(arr) {
    const copy = arr.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  function formatDuration(sec) {
    const s = Math.max(0, Math.floor(sec || 0));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const r = s % 60;
    const pad = (n) => String(n).padStart(2, '0');
    return h > 0 ? `${pad(h)}:${pad(m)}:${pad(r)}` : `${pad(m)}:${pad(r)}`;
  }

  function getQuestionById(qid) {
    return ALL_QUESTIONS.find((q) => q.id === qid);
  }

  function getCorrectKeys(q, keyMode) {
    if (q.type === 'matching') return null;
    if (keyMode === 'tech' && Array.isArray(q.techCorrectKeys) && q.techCorrectKeys.length) {
      return q.techCorrectKeys;
    }
    return q.moodleCorrectKeys || [];
  }

  function isQuestionAnswered(q, ans) {
    if (ans == null) return false;
    if (q.type === 'matching') {
      return q.pairs.every((_, idx) => Boolean(ans[idx]));
    }
    return Array.isArray(ans) && ans.length > 0;
  }

  function evaluateQuestion(q, ans, keyMode) {
    if (!isQuestionAnswered(q, ans)) return false;
    if (q.type === 'matching') {
      return q.pairs.every((p, idx) => (ans[idx] || '').trim() === p.right.trim());
    }
    const correct = getCorrectKeys(q, keyMode);
    if (!Array.isArray(ans) || ans.length !== correct.length) return false;
    const setA = new Set(ans);
    return correct.every((k) => setA.has(k));
  }

  function recordMastery(qid, isCorrect) {
    const prev = mastery[qid] || { status: null, attempts: 0 };
    mastery[qid] = {
      status: isCorrect ? 'correct' : 'wrong',
      attempts: (prev.attempts || 0) + 1
    };
    saveMastery();
  }

  // --- Theme ---
  function initTheme() {
    const saved = localStorage.getItem(STORAGE_THEME_KEY);
    const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    const theme = saved || (prefersDark ? 'dark' : 'light');
    applyTheme(theme);
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    $('themeToggleBtn').textContent = theme === 'dark' ? '☀️' : '🌙';
    localStorage.setItem(STORAGE_THEME_KEY, theme);
  }

  // --- View Switching ---
  function showView(viewName) {
    $('homeView').classList.toggle('hidden', viewName !== 'home');
    $('quizView').classList.toggle('hidden', viewName !== 'quiz');
    $('resultView').classList.toggle('hidden', viewName !== 'result');
    $('backHomeBtn').classList.toggle('hidden', viewName === 'home');
    if (viewName !== 'quiz') stopTimer();
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  // --- Home View Rendering ---
  function getPool(filterFn) {
    return ALL_QUESTIONS.filter((q) => {
      if (settings.hideDup && q.duplicateOf != null) return false;
      return filterFn(q);
    });
  }

  function renderHome() {
    showView('home');

    // Hero stats
    const poolAll = getPool(() => true);
    const uniqueCount = ALL_QUESTIONS.filter((q) => q.duplicateOf == null).length;
    $('uniqueCountLabel').textContent = uniqueCount;
    $('statTotal').textContent = poolAll.length;

    let doneCorrect = 0;
    let doneWrong = 0;
    for (const q of poolAll) {
      const m = mastery[q.id];
      if (m?.status === 'correct') doneCorrect++;
      else if (m?.status === 'wrong') doneWrong++;
    }
    $('statDone').textContent = doneCorrect;
    $('statWrong').textContent = doneWrong;

    // Sync settings UI
    document.querySelectorAll('#modeSegmented button').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.mode === settings.mode);
    });
    document.querySelectorAll('#keyModeSegmented button').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.keymode === settings.keyMode);
    });
    $('optShuffleQ').checked = Boolean(settings.shuffleQ);
    $('optShuffleOpt').checked = Boolean(settings.shuffleOpt);
    $('optHideDup').checked = Boolean(settings.hideDup);

    // Sync Mock Exam Room controls
    document.querySelectorAll('#mockCountSelector button').forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.count) === Number(settings.mockCount));
    });
    document.querySelectorAll('#mockTimeSelector button').forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.minutes) === Number(settings.mockMinutes));
    });
    const mockEffectiveCount = settings.mockCount === 0 ? uniqueCount : Math.min(settings.mockCount, uniqueCount);
    const mockTimeLabel = settings.mockMinutes > 0 ? `⏱ Đếm ngược ${settings.mockMinutes} phút` : '∞ Không giới hạn thời gian';
    $('mockSummaryPills').innerHTML = `
      <span class="pill">📝 ${mockEffectiveCount} câu không trùng</span>
      <span class="pill">${mockTimeLabel}</span>
      <span class="pill">⚖️ Phân bổ đều 7 phần</span>
      <span class="pill">🔀 Tự động trộn câu &amp; đáp án</span>
    `;

    // Render Exam History
    renderHistory();

    // Saved session banner
    const savedRaw = localStorage.getItem(STORAGE_SESSION_KEY);
    if (savedRaw) {
      try {
        const s = JSON.parse(savedRaw);
        if (s && !s.submitted && Array.isArray(s.items) && s.items.length > 0) {
          const answeredCount = s.items.filter((it) => {
            const q = getQuestionById(it.qid);
            return q && isQuestionAnswered(q, s.answers[it.qid]);
          }).length;
          $('resumeQuizTitle').textContent = s.title;
          $('resumeProgress').textContent = `${answeredCount}/${s.items.length} câu • ${formatDuration(s.elapsedSec)}`;
          $('resumeBanner').classList.remove('hidden');
        } else {
          $('resumeBanner').classList.add('hidden');
        }
      } catch {
        $('resumeBanner').classList.add('hidden');
      }
    } else {
      $('resumeBanner').classList.add('hidden');
    }

    // Comprehensive card meta
    const imgCountAll = poolAll.filter((q) => q.images && q.images.length).length;
    const warnCountAll = poolAll.filter((q) => q.warningNote).length;
    $('allQuizMeta').innerHTML = `
      <span class="pill">📝 ${poolAll.length} câu hỏi</span>
      <span class="pill">🖼️ ${imgCountAll} câu có sơ đồ</span>
      <span class="pill warn">⚠️ ${warnCountAll} câu có ghi chú đáp án</span>
      <span class="pill success">✓ Đã nắm vững ${doneCorrect}/${poolAll.length}</span>
    `;

    // Chapter cards
    const grid = $('chapterGrid');
    grid.innerHTML = '';
    for (const ch of CHAPTER_DEFS) {
      const chQs = getPool((q) => q.chapter === ch.id);
      const chCorrect = chQs.filter((q) => mastery[q.id]?.status === 'correct').length;
      const chWarns = chQs.filter((q) => q.warningNote).length;
      const chImgs = chQs.filter((q) => q.images && q.images.length).length;
      const pct = chQs.length ? Math.round((chCorrect / chQs.length) * 100) : 0;

      const card = document.createElement('div');
      card.className = 'chapter-card';
      card.innerHTML = `
        <div>
          <div class="chapter-card-top">
            <span class="chapter-tag">${escHtml(ch.short)}</span>
            ${chWarns > 0 ? `<span class="chapter-tag warn-tag" title="Có ${chWarns} câu có cảnh báo lỗi đáp án Moodle">⚠️ ${chWarns} lưu ý</span>` : ''}
          </div>
          <h3>${escHtml(ch.title)}</h3>
          <p class="chapter-desc">${escHtml(ch.desc)}</p>
        </div>
        <div class="chapter-progress-wrap">
          <div style="display:flex; gap:6px; flex-wrap:wrap; margin-bottom:4px;">
            <span class="pill">📝 ${chQs.length} câu</span>
            ${chImgs > 0 ? `<span class="pill">🖼️ ${chImgs} hình</span>` : ''}
          </div>
          <div class="progress-row">
            <span>Tiến độ đúng: ${chCorrect}/${chQs.length}</span>
            <strong>${pct}%</strong>
          </div>
          <div class="progress-bar">
            <div class="progress-fill" style="width:${pct}%"></div>
          </div>
          <button class="btn btn-primary" style="width:100%; margin-top:8px;" data-start-chapter="${ch.id}">
            Làm bài ${escHtml(ch.short)} →
          </button>
        </div>
      `;
      grid.appendChild(card);
    }

    grid.querySelectorAll('[data-start-chapter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const chId = btn.dataset.startChapter;
        const chDef = CHAPTER_DEFS.find((c) => c.id === chId);
        const qs = getPool((q) => q.chapter === chId);
        startNewQuiz(`${chDef.short}: ${chDef.title}`, `chapter_${chId}`, qs);
      });
    });

    // Quick review decks
    const wrongPool = ALL_QUESTIONS.filter((q) => mastery[q.id]?.status === 'wrong');
    const warnPool = getPool((q) => Boolean(q.warningNote));
    const imgPool = getPool((q) => q.images && q.images.length > 0);
    const multiPool = getPool((q) => q.type === 'multi');

    const decks = [
      {
        id: 'wrong',
        title: '❌ Các câu từng làm sai',
        sub: wrongPool.length ? `${wrongPool.length} câu cần ôn lại` : 'Chưa có câu sai nào',
        qs: wrongPool,
        disabled: wrongPool.length === 0
      },
      {
        id: 'warnings',
        title: '⚠️ Các câu bẫy / lỗi Moodle',
        sub: `${warnPool.length} câu có lưu ý đối chiếu đáp án`,
        qs: warnPool,
        disabled: warnPool.length === 0
      },
      {
        id: 'diagrams',
        title: '🖼️ Toàn bộ câu hỏi có sơ đồ',
        sub: `${imgPool.length} câu đọc mô hình mạng & cáp`,
        qs: imgPool,
        disabled: imgPool.length === 0
      },
      {
        id: 'multi',
        title: '☑️ Câu chọn nhiều đáp án',
        sub: `${multiPool.length} câu hỏi nhiều lựa chọn`,
        qs: multiPool,
        disabled: multiPool.length === 0
      }
    ];

    const deckWrap = $('quickDecks');
    deckWrap.innerHTML = '';
    for (const dk of decks) {
      const el = document.createElement('div');
      el.className = 'quick-deck-card';
      el.innerHTML = `
        <div>
          <div style="font-weight:700; font-size:14.5px;">${escHtml(dk.title)}</div>
          <div style="font-size:12.5px; color:var(--text-soft);">${escHtml(dk.sub)}</div>
        </div>
        <button class="btn btn-sm ${dk.disabled ? '' : 'btn-primary'}" ${dk.disabled ? 'disabled' : ''}>Làm →</button>
      `;
      const b = el.querySelector('button');
      if (!dk.disabled) {
        b.addEventListener('click', () => startNewQuiz(dk.title, `deck_${dk.id}`, dk.qs));
      }
      deckWrap.appendChild(el);
    }
  }

  function renderHistory() {
    const sec = $('historySection');
    const list = $('historyList');
    if (!examHistory.length) {
      sec.classList.add('hidden');
      return;
    }
    sec.classList.remove('hidden');
    list.innerHTML = examHistory.slice(0, 10).map((h) => {
      const cls = h.pct >= 80 ? 'success' : (h.pct >= 50 ? 'warn' : 'danger');
      const d = new Date(h.ts);
      const dateStr = isNaN(d.getTime()) ? '' : d.toLocaleString('vi-VN', { hour12: false });
      return `
        <div class="history-row">
          <div>
            <div class="history-title">${escHtml(h.title)}</div>
            <div class="history-date">${escHtml(dateStr)}${h.autoSubmitted ? ' • Hết giờ tự nộp' : ''}</div>
          </div>
          <div class="history-badges">
            <span class="pill ${cls}">${escHtml(h.score10)} / 10</span>
            <span class="pill">✓ ${h.correct}/${h.total} (${h.pct}%)</span>
            <span class="pill">⏱ ${formatDuration(h.elapsedSec)}</span>
          </div>
        </div>
      `;
    }).join('');
  }

  function buildStratifiedMockQuestions(targetCount) {
    // Prefer unique questions (no verbatim duplicates)
    const uniquePool = ALL_QUESTIONS.filter((q) => q.duplicateOf == null);
    if (!targetCount || targetCount >= uniquePool.length) {
      return shuffleArray(uniquePool);
    }
    const groups = {};
    for (const q of uniquePool) {
      if (!groups[q.chapter]) groups[q.chapter] = [];
      groups[q.chapter].push(q);
    }
    const chIds = Object.keys(groups);
    const totalAvail = uniquePool.length;
    const picked = [];
    const leftovers = [];

    // Proportional allocation per chapter (at least 1 per chapter)
    let allocated = 0;
    const quotas = {};
    for (const cid of chIds) {
      const exact = (groups[cid].length / totalAvail) * targetCount;
      const base = Math.max(1, Math.min(groups[cid].length, Math.floor(exact)));
      quotas[cid] = { base, frac: exact - Math.floor(exact) };
      allocated += base;
    }
    // Distribute remaining slots by largest fractional remainder
    const sortedByFrac = chIds.slice().sort((a, b) => quotas[b].frac - quotas[a].frac);
    let rem = targetCount - allocated;
    let idx = 0;
    while (rem > 0 && idx < sortedByFrac.length * 2) {
      const cid = sortedByFrac[idx % sortedByFrac.length];
      if (quotas[cid].base < groups[cid].length) {
        quotas[cid].base += 1;
        rem -= 1;
      }
      idx += 1;
    }
    // Trim if over-allocated (tiny targetCount)
    while (rem < 0) {
      const largest = chIds.slice().sort((a, b) => quotas[b].base - quotas[a].base)[0];
      if (quotas[largest].base > 1) {
        quotas[largest].base -= 1;
        rem += 1;
      } else break;
    }

    for (const cid of chIds) {
      const shuffled = shuffleArray(groups[cid]);
      const take = quotas[cid].base;
      picked.push(...shuffled.slice(0, take));
      leftovers.push(...shuffled.slice(take));
    }
    while (picked.length < targetCount && leftovers.length) {
      picked.push(leftovers.pop());
    }
    return shuffleArray(picked);
  }

  // --- Quiz Session Lifecycle ---
  function startNewQuiz(title, quizId, questionsList, opts = {}) {
    if (!questionsList || questionsList.length === 0) return;

    const doShuffleQ = opts.shuffleQ != null ? opts.shuffleQ : settings.shuffleQ;
    const doShuffleOpt = opts.shuffleOpt != null ? opts.shuffleOpt : settings.shuffleOpt;
    const runMode = opts.mode || settings.mode;
    const timeLimitSec = Number(opts.timeLimitSec || 0);

    const ordered = doShuffleQ ? shuffleArray(questionsList) : questionsList.slice();
    const items = ordered.map((q) => {
      if (q.type === 'matching') {
        const rightChoices = shuffleArray([...new Set(q.pairs.map((p) => p.right))]);
        return { qid: q.id, rightChoices };
      }
      const optKeys = q.options.map((o) => o.key);
      return {
        qid: q.id,
        optOrder: doShuffleOpt ? shuffleArray(optKeys) : optKeys
      };
    });

    activeSession = {
      quizId,
      title,
      mode: runMode,
      keyMode: settings.keyMode,
      timeLimitSec,     // 0 = unlimited; >0 = countdown seconds
      items,
      currentIndex: 0,
      answers: {},      // qid -> ['a'] | ['a','c'] | { 0: 'rightVal', ... }
      checked: {},      // qid -> true (in practice mode once checked)
      flags: {},        // qid -> true
      elapsedSec: 0,
      autoSubmitted: false,
      submitted: false,
      reviewMode: false
    };

    paletteFilter = 'all';
    saveSession();
    openQuizView();
  }

  function resumeSavedSession() {
    try {
      const s = JSON.parse(localStorage.getItem(STORAGE_SESSION_KEY));
      if (!s || !Array.isArray(s.items) || !s.items.length) return;
      activeSession = s;
      paletteFilter = 'all';
      openQuizView();
    } catch {
      clearSavedSession();
      renderHome();
    }
  }

  function openQuizView() {
    showView('quiz');
    $('sidebarQuizName').textContent = activeSession.title;
    $('sidebarModeLabel').textContent = activeSession.reviewMode
      ? 'Chế độ xem lại'
      : (activeSession.mode === 'practice' ? 'Luyện tập' : 'Thi thử');

    $('submitQuizBtn').textContent = activeSession.reviewMode
      ? '← Quay về bảng kết quả'
      : '✓ Nộp bài & Xem kết quả';

    if (!activeSession.reviewMode) {
      startTimer();
    } else {
      updateTimerUI();
    }

    renderCurrentQuestion();
    renderPalette();
  }

  function updateTimerUI() {
    const box = $('sidebarTimerBox');
    const sub = $('sidebarTimerSub');
    const disp = $('timerDisplay');
    box.classList.remove('timer-warn', 'timer-danger');

    const limit = Number(activeSession?.timeLimitSec || 0);
    if (limit > 0 && !activeSession.reviewMode) {
      const rem = Math.max(0, limit - (activeSession.elapsedSec || 0));
      disp.textContent = formatDuration(rem);
      sub.textContent = `⏱ Đếm ngược (${Math.round(limit / 60)} phút)`;
      if (rem <= 60) box.classList.add('timer-danger');
      else if (rem <= 300) box.classList.add('timer-warn');
    } else {
      disp.textContent = formatDuration(activeSession?.elapsedSec || 0);
      sub.textContent = activeSession?.reviewMode
        ? 'Thời gian đã hoàn thành'
        : '∞ Không giới hạn thời gian';
    }
  }

  function startTimer() {
    stopTimer();
    updateTimerUI();
    timerInterval = setInterval(() => {
      if (!activeSession || activeSession.submitted || activeSession.reviewMode) return;
      activeSession.elapsedSec += 1;
      updateTimerUI();

      const limit = Number(activeSession.timeLimitSec || 0);
      if (limit > 0 && activeSession.elapsedSec >= limit) {
        stopTimer();
        activeSession.autoSubmitted = true;
        alert('⏰ Đã hết thời gian làm bài! Hệ thống sẽ tự động nộp bài và chấm điểm ngay.');
        submitQuiz(true);
        return;
      }
      if (activeSession.elapsedSec % 10 === 0) saveSession();
    }, 1000);
  }

  function stopTimer() {
    if (timerInterval) {
      clearInterval(timerInterval);
      timerInterval = null;
    }
  }

  // --- Render Active Question ---
  function renderCurrentQuestion() {
    const item = activeSession.items[activeSession.currentIndex];
    const q = getQuestionById(item.qid);
    const total = activeSession.items.length;
    const isRevealed = activeSession.reviewMode || (activeSession.mode === 'practice' && Boolean(activeSession.checked[q.id]));
    const userAns = activeSession.answers[q.id];
    const correctKeys = getCorrectKeys(q, activeSession.keyMode);

    $('qCounter').textContent = `Câu ${activeSession.currentIndex + 1} / ${total}`;
    $('qOrigBadge').textContent = `Gốc: Câu ${q.id}`;
    $('qTypeBadge').textContent =
      q.type === 'matching' ? 'Ghép nối' : (q.type === 'multi' ? 'Chọn nhiều đáp án' : 'Chọn 1 đáp án');

    const secBadge = $('qSectionBadge');
    if (q.section) {
      secBadge.textContent = q.section;
      secBadge.classList.remove('hidden');
    } else {
      secBadge.textContent = q.chapterTitle || '';
      secBadge.classList.toggle('hidden', !q.chapterTitle);
    }

    // Flag button
    const isFlagged = Boolean(activeSession.flags[q.id]);
    const flagBtn = $('flagBtn');
    flagBtn.textContent = isFlagged ? '★ Đã đánh dấu' : '☆ Đánh dấu';
    flagBtn.classList.toggle('btn-primary', isFlagged);

    // Prompt
    $('qPrompt').textContent = q.prompt;

    // Images
    const imgBox = $('qImages');
    if (q.images && q.images.length) {
      imgBox.classList.remove('hidden');
      imgBox.innerHTML = q.images.map((src) => `
        <div class="q-img-wrap" data-zoom-src="${escHtml(src)}">
          <img src="${escHtml(src)}" alt="Sơ đồ Câu ${q.id}" loading="eager" />
          <div class="q-img-hint">🔍 Nhấn vào hình để phóng to</div>
        </div>
      `).join('');
      imgBox.querySelectorAll('[data-zoom-src]').forEach((wrap) => {
        wrap.addEventListener('click', () => openLightbox(wrap.dataset.zoomSrc));
      });
    } else {
      imgBox.classList.add('hidden');
      imgBox.innerHTML = '';
    }

    // Options / Matching
    const container = $('qOptionsContainer');
    const actionRow = $('qActionRow');
    container.innerHTML = '';
    actionRow.classList.add('hidden');

    if (q.type === 'matching') {
      const list = document.createElement('div');
      list.className = 'matching-list';
      const currentMap = userAns || {};

      q.pairs.forEach((pair, idx) => {
        const chosen = currentMap[idx] || '';
        const row = document.createElement('div');
        row.className = 'matching-row';
        let rowOk = false;
        if (isRevealed) {
          rowOk = chosen.trim() === pair.right.trim();
          row.classList.add(rowOk ? 'correct' : 'wrong');
        }

        const optionsHtml = [
          `<option value="">— Chọn đáp án phù hợp —</option>`,
          ...item.rightChoices.map((rc) =>
            `<option value="${escHtml(rc)}" ${rc === chosen ? 'selected' : ''}>${escHtml(rc)}</option>`
          )
        ].join('');

        row.innerHTML = `
          <div class="matching-left">${escHtml(pair.left)}</div>
          <div class="matching-arrow">→</div>
          <div>
            <select class="matching-select" data-pair-idx="${idx}" ${isRevealed ? 'disabled' : ''}>
              ${optionsHtml}
            </select>
          </div>
          ${isRevealed && !rowOk ? `<div class="matching-correction">✓ Đáp án đúng: ${escHtml(pair.right)}</div>` : ''}
        `;
        list.appendChild(row);
      });

      list.querySelectorAll('.matching-select').forEach((sel) => {
        sel.addEventListener('change', () => {
          if (isRevealed) return;
          const idx = Number(sel.dataset.pairIdx);
          if (!activeSession.answers[q.id]) activeSession.answers[q.id] = {};
          activeSession.answers[q.id][idx] = sel.value;
          saveSession();
          renderPalette();
        });
      });

      container.appendChild(list);

      if (activeSession.mode === 'practice' && !isRevealed) {
        actionRow.classList.remove('hidden');
      }
    } else {
      const list = document.createElement('div');
      list.className = 'options-list';
      const selectedArr = Array.isArray(userAns) ? userAns : [];
      const displayLabels = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];

      item.optOrder.forEach((origKey, displayIdx) => {
        const opt = q.options.find((o) => o.key === origKey);
        if (!opt) return;
        const isSelected = selectedArr.includes(origKey);
        const isCorrectOpt = correctKeys.includes(origKey);

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'option-btn';
        btn.dataset.origKey = origKey;

        let statusBadge = '';
        if (isRevealed) {
          btn.classList.add('locked');
          if (isSelected && isCorrectOpt) {
            btn.classList.add('correct');
            statusBadge = '✓ Đúng';
          } else if (isSelected && !isCorrectOpt) {
            btn.classList.add('wrong');
            statusBadge = '✕ Sai';
          } else if (!isSelected && isCorrectOpt) {
            btn.classList.add('missed');
            statusBadge = '✓ Đáp án đúng';
          }
        } else if (isSelected) {
          btn.classList.add('selected');
        }

        btn.innerHTML = `
          <span class="option-key">${displayLabels[displayIdx] || origKey.toUpperCase()}</span>
          <span class="option-text">${escHtml(opt.text)}</span>
          ${statusBadge ? `<span class="option-status">${statusBadge}</span>` : ''}
        `;

        btn.addEventListener('click', () => handleOptionClick(q, origKey));
        list.appendChild(btn);
      });

      container.appendChild(list);

      if (q.type === 'multi' && activeSession.mode === 'practice' && !isRevealed) {
        actionRow.classList.remove('hidden');
      }
    }

    // Feedback & Warning
    const fb = $('qFeedback');
    const wb = $('qWarning');
    if (isRevealed) {
      const answered = isQuestionAnswered(q, userAns);
      const ok = evaluateQuestion(q, userAns, activeSession.keyMode);
      fb.classList.remove('hidden', 'correct', 'wrong');
      fb.classList.add(ok ? 'correct' : 'wrong');

      if (ok) {
        fb.innerHTML = `<div class="feedback-title">✓ Chính xác!</div>`;
      } else {
        let rightSummary = '';
        if (q.type === 'matching') {
          rightSummary = 'Xem đáp án chuẩn từng dòng màu xanh ở trên.';
        } else {
          const rightTexts = correctKeys
            .map((k) => q.options.find((o) => o.key === k)?.text)
            .filter(Boolean);
          rightSummary = `Đáp án đúng (${activeSession.keyMode === 'tech' ? 'Chuẩn kỹ thuật' : 'Key Moodle'}): <strong>${rightTexts.map(escHtml).join(' ; ')}</strong>`;
        }
        fb.innerHTML = `
          <div class="feedback-title">${answered ? '✕ Chưa chính xác' : '○ Chưa trả lời'}</div>
          <div>${rightSummary}</div>
        `;
      }

      if (q.warningNote) {
        wb.classList.remove('hidden');
        wb.innerHTML = `<strong>⚠️ Lưu ý đối chiếu đáp án Moodle / Kỹ thuật:</strong><br/>${formatInlineMd(q.warningNote)}`;
      } else {
        wb.classList.add('hidden');
      }
    } else {
      fb.classList.add('hidden');
      wb.classList.add('hidden');
    }

    // Footer buttons
    $('prevBtn').disabled = activeSession.currentIndex === 0;
    $('nextBtn').textContent =
      activeSession.currentIndex === total - 1
        ? (activeSession.reviewMode ? 'Về kết quả' : 'Nộp bài ✓')
        : 'Câu tiếp →';
  }

  function handleOptionClick(q, origKey) {
    if (!activeSession) return;
    const isRevealed = activeSession.reviewMode || (activeSession.mode === 'practice' && Boolean(activeSession.checked[q.id]));
    if (isRevealed) return;

    if (q.type === 'single') {
      activeSession.answers[q.id] = [origKey];
      if (activeSession.mode === 'practice') {
        activeSession.checked[q.id] = true;
        const ok = evaluateQuestion(q, activeSession.answers[q.id], activeSession.keyMode);
        recordMastery(q.id, ok);
      }
    } else if (q.type === 'multi') {
      const cur = Array.isArray(activeSession.answers[q.id]) ? activeSession.answers[q.id].slice() : [];
      const idx = cur.indexOf(origKey);
      if (idx >= 0) cur.splice(idx, 1);
      else cur.push(origKey);
      activeSession.answers[q.id] = cur;
    }

    saveSession();
    renderCurrentQuestion();
    renderPalette();
  }

  function handleCheckPracticeAnswer() {
    const item = activeSession.items[activeSession.currentIndex];
    const q = getQuestionById(item.qid);
    const ans = activeSession.answers[q.id];
    if (!isQuestionAnswered(q, ans)) {
      alert(q.type === 'matching' ? 'Bạn hãy chọn đủ tất cả các cặp ghép nối trước khi kiểm tra nhé!' : 'Bạn hãy chọn ít nhất 1 đáp án trước khi kiểm tra nhé!');
      return;
    }
    activeSession.checked[q.id] = true;
    const ok = evaluateQuestion(q, ans, activeSession.keyMode);
    recordMastery(q.id, ok);
    saveSession();
    renderCurrentQuestion();
    renderPalette();
  }

  // --- Palette ---
  function renderPalette() {
    if (!activeSession) return;
    const grid = $('paletteGrid');
    grid.innerHTML = '';

    let answeredCount = 0;
    activeSession.items.forEach((item, idx) => {
      const q = getQuestionById(item.qid);
      const ans = activeSession.answers[q.id];
      const answered = isQuestionAnswered(q, ans);
      if (answered) answeredCount++;

      const isFlagged = Boolean(activeSession.flags[q.id]);
      const isRevealed = activeSession.reviewMode || (activeSession.mode === 'practice' && Boolean(activeSession.checked[q.id]));
      const ok = isRevealed ? evaluateQuestion(q, ans, activeSession.keyMode) : null;

      // Filter check
      if (paletteFilter === 'unanswered' && answered) return;
      if (paletteFilter === 'flagged' && !isFlagged) return;
      if (paletteFilter === 'wrong' && !(isRevealed && !ok)) return;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pal-btn';
      btn.textContent = idx + 1;
      if (idx === activeSession.currentIndex) btn.classList.add('current');
      if (isFlagged) btn.classList.add('flagged');

      if (isRevealed) {
        btn.classList.add(ok ? 'correct' : 'wrong');
      } else if (answered) {
        btn.classList.add('answered');
      }

      btn.addEventListener('click', () => {
        activeSession.currentIndex = idx;
        saveSession();
        renderCurrentQuestion();
        renderPalette();
      });
      grid.appendChild(btn);
    });

    const total = activeSession.items.length;
    const pct = total ? Math.round((answeredCount / total) * 100) : 0;
    $('sidebarProgressText').textContent = `Đã làm: ${answeredCount} / ${total}`;
    $('sidebarProgressFill').style.width = `${pct}%`;

    document.querySelectorAll('#paletteFilters button').forEach((b) => {
      b.classList.toggle('active', b.dataset.filter === paletteFilter);
    });
  }

  // --- Submit & Result View ---
  function submitQuiz(forceAuto = false) {
    if (!activeSession) return;
    if (activeSession.reviewMode) {
      showResultView();
      return;
    }

    const total = activeSession.items.length;
    const unanswered = activeSession.items.filter((it) => {
      const q = getQuestionById(it.qid);
      return !isQuestionAnswered(q, activeSession.answers[q.id]);
    }).length;

    if (!forceAuto && unanswered > 0) {
      const ok = confirm(`Bạn còn ${unanswered}/${total} câu chưa trả lời. Bạn có chắc chắn muốn nộp bài ngay không?`);
      if (!ok) return;
    }

    stopTimer();
    activeSession.submitted = true;
    activeSession.reviewMode = true;

    let correctCount = 0;
    // Record mastery for every answered question
    activeSession.items.forEach((it) => {
      const q = getQuestionById(it.qid);
      const ans = activeSession.answers[q.id];
      const ok = evaluateQuestion(q, ans, activeSession.keyMode);
      if (ok) correctCount += 1;
      if (isQuestionAnswered(q, ans)) {
        recordMastery(q.id, ok);
      }
    });

    // Save to exam history
    const pct = total ? Math.round((correctCount / total) * 100) : 0;
    const score10 = total ? ((correctCount / total) * 10).toFixed(2) : '0.00';
    examHistory.unshift({
      ts: Date.now(),
      title: activeSession.title,
      correct: correctCount,
      total,
      pct,
      score10,
      elapsedSec: activeSession.elapsedSec,
      autoSubmitted: Boolean(activeSession.autoSubmitted)
    });
    saveHistory();

    clearSavedSession();
    showResultView();
  }

  function showResultView() {
    showView('result');
    const items = activeSession.items;
    const total = items.length;
    let correct = 0;
    let wrong = 0;
    let unanswered = 0;
    const wrongQs = [];
    const byChapter = {};

    items.forEach((it) => {
      const q = getQuestionById(it.qid);
      const ans = activeSession.answers[q.id];
      const hasAns = isQuestionAnswered(q, ans);
      const ok = evaluateQuestion(q, ans, activeSession.keyMode);

      if (!byChapter[q.chapter]) {
        const def = CHAPTER_DEFS.find((c) => c.id === q.chapter);
        byChapter[q.chapter] = {
          id: q.chapter,
          label: def ? `${def.short}: ${def.title}` : `Chương ${q.chapter}`,
          total: 0,
          correct: 0
        };
      }
      byChapter[q.chapter].total += 1;

      if (ok) {
        correct += 1;
        byChapter[q.chapter].correct += 1;
      } else {
        wrongQs.push(q);
        if (hasAns) wrong += 1;
        else unanswered += 1;
      }
    });

    const pct = total ? Math.round((correct / total) * 100) : 0;
    const score10 = total ? ((correct / total) * 10).toFixed(2) : '0.00';

    $('resultScore10').textContent = score10;
    const ringColor = pct >= 80 ? '#10b981' : (pct >= 50 ? '#f59e0b' : '#ef4444');
    $('scoreRing').style.background = `conic-gradient(${ringColor} ${pct * 3.6}deg, var(--border) 0deg)`;

    $('resultTitle').textContent = activeSession.title;
    $('resultSubtitle').textContent =
      pct >= 85 ? 'Xuất sắc! Bạn đã nắm rất chắc kiến thức phần này.'
      : pct >= 65 ? 'Khá tốt! Hãy xem lại các câu sai để đạt điểm tối đa.'
      : 'Cần ôn thêm! Hãy bấm "Làm lại các câu sai" để củng cố ngay nhé.';

    $('resultMetrics').innerHTML = `
      <span class="pill success">✓ Đúng: ${correct}/${total} (${pct}%)</span>
      <span class="pill danger">✕ Sai: ${wrong}</span>
      <span class="pill">○ Bỏ trống: ${unanswered}</span>
      <span class="pill">⏱ Thời gian làm: ${formatDuration(activeSession.elapsedSec)}</span>
      <span class="pill">🔑 Chấm theo: ${activeSession.keyMode === 'tech' ? 'Chuẩn kỹ thuật' : 'Key Moodle'}</span>
    `;

    const retryWrongBtn = $('retryWrongBtn');
    if (wrongQs.length > 0) {
      retryWrongBtn.classList.remove('hidden');
      retryWrongBtn.textContent = `Làm lại ${wrongQs.length} câu chưa đúng`;
      retryWrongBtn.onclick = () => {
        startNewQuiz(`Ôn lại câu sai — ${activeSession.title}`, `${activeSession.quizId}_retry_wrong`, wrongQs);
      };
    } else {
      retryWrongBtn.classList.add('hidden');
    }

    $('retrySameBtn').onclick = () => {
      const sameQs = activeSession.items.map((it) => getQuestionById(it.qid)).filter(Boolean);
      startNewQuiz(activeSession.title, activeSession.quizId, sameQs, {
        mode: activeSession.mode,
        timeLimitSec: activeSession.timeLimitSec || 0
      });
    };

    // Per-chapter breakdown (when quiz spans > 1 chapter)
    const chList = Object.values(byChapter).sort((a, b) => Number(a.id) - Number(b.id));
    const bdWrap = $('breakdownWrap');
    if (chList.length > 1) {
      bdWrap.classList.remove('hidden');
      $('breakdownList').innerHTML = chList.map((c) => {
        const cp = c.total ? Math.round((c.correct / c.total) * 100) : 0;
        return `
          <div class="breakdown-item">
            <div class="breakdown-head">
              <span>${escHtml(c.label)}</span>
              <span>${c.correct}/${c.total} (${cp}%)</span>
            </div>
            <div class="progress-bar">
              <div class="progress-fill" style="width:${cp}%"></div>
            </div>
          </div>
        `;
      }).join('');
    } else {
      bdWrap.classList.add('hidden');
    }
  }

  // --- Lightbox ---
  function openLightbox(src) {
    $('lightboxImg').src = src;
    $('lightbox').classList.remove('hidden');
  }

  function closeLightbox() {
    $('lightbox').classList.add('hidden');
    $('lightboxImg').src = '';
  }

  // --- Event Listeners ---
  function bindEvents() {
    $('themeToggleBtn').addEventListener('click', () => {
      const cur = document.documentElement.getAttribute('data-theme');
      applyTheme(cur === 'dark' ? 'light' : 'dark');
    });

    const goHome = () => {
      if (activeSession && !activeSession.submitted) saveSession();
      stopTimer();
      renderHome();
    };
    $('brandHomeBtn').addEventListener('click', goHome);
    $('backHomeBtn').addEventListener('click', goHome);
    $('saveExitBtn').addEventListener('click', goHome);
    $('resultHomeBtn').addEventListener('click', () => {
      activeSession = null;
      renderHome();
    });

    // Settings controls
    document.querySelectorAll('#modeSegmented button').forEach((btn) => {
      btn.addEventListener('click', () => {
        settings.mode = btn.dataset.mode;
        saveSettings();
        renderHome();
      });
    });

    document.querySelectorAll('#keyModeSegmented button').forEach((btn) => {
      btn.addEventListener('click', () => {
        settings.keyMode = btn.dataset.keymode;
        saveSettings();
        renderHome();
      });
    });

    $('optShuffleQ').addEventListener('change', (e) => {
      settings.shuffleQ = e.target.checked;
      saveSettings();
    });
    $('optShuffleOpt').addEventListener('change', (e) => {
      settings.shuffleOpt = e.target.checked;
      saveSettings();
    });
    $('optHideDup').addEventListener('change', (e) => {
      settings.hideDup = e.target.checked;
      saveSettings();
      renderHome();
    });

    $('resetProgressBtn').addEventListener('click', () => {
      if (!confirm('Xóa toàn bộ lịch sử tiến độ và bài làm dở trên trình duyệt này?')) return;
      mastery = {};
      localStorage.removeItem(STORAGE_PROGRESS_KEY);
      clearSavedSession();
      renderHome();
    });

    $('resumeContinueBtn').addEventListener('click', resumeSavedSession);
    $('resumeDiscardBtn').addEventListener('click', () => {
      clearSavedSession();
      renderHome();
    });

    $('startAllBtn').addEventListener('click', () => {
      const qs = getPool(() => true);
      startNewQuiz('Bài kiểm tra Tổng hợp Tất cả', 'all', qs);
    });

    // Mock Exam Room selectors & start
    document.querySelectorAll('#mockCountSelector button').forEach((btn) => {
      btn.addEventListener('click', () => {
        settings.mockCount = Number(btn.dataset.count);
        saveSettings();
        renderHome();
      });
    });
    document.querySelectorAll('#mockTimeSelector button').forEach((btn) => {
      btn.addEventListener('click', () => {
        settings.mockMinutes = Number(btn.dataset.minutes);
        saveSettings();
        renderHome();
      });
    });
    $('startMockExamBtn').addEventListener('click', () => {
      const qs = buildStratifiedMockQuestions(Number(settings.mockCount));
      const code = Math.floor(1000 + Math.random() * 9000);
      const timeTag = settings.mockMinutes > 0 ? `${settings.mockMinutes} phút` : 'Không giới hạn';
      startNewQuiz(
        `Thi thử Đề #${code} (${qs.length} câu • ${timeTag})`,
        `mock_${code}`,
        qs,
        {
          mode: 'exam',
          timeLimitSec: Number(settings.mockMinutes) * 60,
          shuffleQ: true,
          shuffleOpt: true
        }
      );
    });
    $('clearHistoryBtn').addEventListener('click', () => {
      if (!confirm('Xóa toàn bộ lịch sử các lần thi thử?')) return;
      examHistory = [];
      localStorage.removeItem(STORAGE_HISTORY_KEY);
      renderHome();
    });

    // Quiz controls
    $('flagBtn').addEventListener('click', () => {
      if (!activeSession) return;
      const qid = activeSession.items[activeSession.currentIndex].qid;
      activeSession.flags[qid] = !activeSession.flags[qid];
      saveSession();
      renderCurrentQuestion();
      renderPalette();
    });

    $('checkAnswerBtn').addEventListener('click', handleCheckPracticeAnswer);

    $('prevBtn').addEventListener('click', () => {
      if (!activeSession || activeSession.currentIndex === 0) return;
      activeSession.currentIndex -= 1;
      saveSession();
      renderCurrentQuestion();
      renderPalette();
    });

    $('nextBtn').addEventListener('click', () => {
      if (!activeSession) return;
      if (activeSession.currentIndex < activeSession.items.length - 1) {
        activeSession.currentIndex += 1;
        saveSession();
        renderCurrentQuestion();
        renderPalette();
      } else {
        submitQuiz(false);
      }
    });

    $('submitQuizBtn').addEventListener('click', () => submitQuiz(false));

    $('reviewAllBtn').addEventListener('click', () => {
      if (!activeSession) return;
      activeSession.reviewMode = true;
      activeSession.currentIndex = 0;
      paletteFilter = 'all';
      openQuizView();
    });

    document.querySelectorAll('#paletteFilters button').forEach((btn) => {
      btn.addEventListener('click', () => {
        paletteFilter = btn.dataset.filter;
        renderPalette();
      });
    });

    $('lightbox').addEventListener('click', closeLightbox);

    // Keyboard shortcuts
    document.addEventListener('keydown', (e) => {
      if (!$('lightbox').classList.contains('hidden')) {
        if (e.key === 'Escape') closeLightbox();
        return;
      }
      if ($('quizView').classList.contains('hidden') || !activeSession) return;
      const tag = (document.activeElement?.tagName || '').toLowerCase();
      if (tag === 'select' || tag === 'input' || tag === 'textarea') return;

      if (e.key === 'ArrowRight') {
        e.preventDefault();
        $('nextBtn').click();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        $('prevBtn').click();
      } else if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        $('flagBtn').click();
      } else if (e.key === 'Enter') {
        if (!$('qActionRow').classList.contains('hidden')) {
          e.preventDefault();
          $('checkAnswerBtn').click();
        }
      } else {
        const item = activeSession.items[activeSession.currentIndex];
        const q = getQuestionById(item.qid);
        if (q && q.type !== 'matching') {
          let idx = -1;
          if (/^[1-8]$/.test(e.key)) idx = Number(e.key) - 1;
          else if (/^[a-hA-H]$/.test(e.key)) idx = e.key.toLowerCase().charCodeAt(0) - 97;
          if (idx >= 0 && idx < item.optOrder.length) {
            e.preventDefault();
            handleOptionClick(q, item.optOrder[idx]);
          }
        }
      }
    });
  }

  // --- Boot ---
  initTheme();
  bindEvents();
  renderHome();
})();
