// ============================================================
// UI — 알림/모달/입장 화면
// ============================================================
const NOTICE_COLORS = { success: '#22c55e', info: '#38bdf8', warning: '#f97316', error: '#ef4444' };

function showNotice(message, type = 'info', durationMs = 2500) {
    const toast = document.getElementById('toast');
    const textEl = document.getElementById('toast-text');
    if (!toast || !textEl) return;
    textEl.textContent = message;
    toast.style.borderWidth = '2px';
    toast.style.borderStyle = 'solid';
    toast.style.borderColor = NOTICE_COLORS[type] || NOTICE_COLORS.info;
    toast.classList.remove('opacity-0');
    clearTimeout(showNotice._t);
    showNotice._t = setTimeout(() => toast.classList.add('opacity-0'), durationMs || 2200);
}
function showToast(msg, durationMs, type = 'info') { showNotice(msg, type, durationMs); }

// ---------- 입장 화면(의상 선택) ----------
function initOutfitPicker() {
    const picker = document.getElementById('outfit-picker');
    if (!picker) return;
    picker.innerHTML = '';
    OUTFITS.forEach(o => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.dataset.outfit = o.id;
        btn.title = o.label;
        btn.className = 'outfit-btn rounded-lg border-4 p-1 transition-all flex flex-col gap-1 bg-[#3d6328] border-[#2b471b] hover:border-yellow-400 active:scale-95 aspect-square';
        btn.innerHTML =
            `<span class="w-full flex-1 rounded-sm shadow-inner" style="background-color:${o.shirt};"></span>` +
            `<span class="w-full flex-1 rounded-sm shadow-inner" style="background-color:${o.pants};"></span>`;
        btn.addEventListener('click', () => selectOutfit(o.id));
        picker.appendChild(btn);
    });
    refreshOutfitPicker();
}
function selectOutfit(id) {
    selectedOutfitId = outfitById(id).id;
    try { localStorage.setItem('ksms1study-outfit', selectedOutfitId); } catch (e) {}
    refreshOutfitPicker();
}
function refreshOutfitPicker() {
    document.querySelectorAll('#outfit-picker .outfit-btn').forEach(b => {
        if (b.dataset.outfit === selectedOutfitId) {
            b.classList.remove('border-[#2b471b]');
            b.classList.add('border-yellow-400', 'scale-110', 'shadow-[0_0_12px_rgba(250,204,21,0.8)]');
        } else {
            b.classList.add('border-[#2b471b]');
            b.classList.remove('border-yellow-400', 'scale-110', 'shadow-[0_0_12px_rgba(250,204,21,0.8)]');
        }
    });
}

// ---------- 게임 시작 ----------
let gameStarted = false;

async function launchGame() {
    // 앱이 launch에 앞서 기본 맵(maps/default.블록세상 우선, 없으면 내장 맵)을 준비
    if (!isEngineInitialized) {
        await loadDefaultMap(); // 실패 시 빈 세계(초록 평면+격자)로 시작 — 원본 기본 상태
    }
    document.getElementById('setup-modal').classList.add('hidden');
    document.getElementById('game-container').classList.remove('hidden');
    if (!isEngineInitialized) {
        initEngine();
        setupEventListeners();
        setupTouchControls();
    }
    if (!animate.running) { animate.running = true; animate(); }
    setTimeout(onWindowResize, 100);
    setTimeout(onWindowResize, 300);
}

async function tryStart() {
    const usernameInput = document.getElementById('username-input');
    const errorMsg = document.getElementById('error-msg');
    const inputName = usernameInput.value.trim();
    if (!inputName || !/^[가-힣ㄱ-ㅎㅏ-ㅣa-zA-Z0-9]+$/.test(inputName)) {
        usernameInput.classList.add('border-rose-500'); errorMsg.classList.remove('hidden'); usernameInput.focus(); return;
    }
    if (gameStarted) return;
    gameStarted = true;

    localPlayerName = inputName;
    sfx.init();
    await launchGame();
    showToast(`${inputName}님, 환영합니다!`, 0, 'success');
}

// 이름 입력 유효성 실시간 표시
function setupNameValidation() {
    const usernameInput = document.getElementById('username-input');
    const errorMsg = document.getElementById('error-msg');
    if (!usernameInput || !errorMsg) return;
    usernameInput.addEventListener('input', () => {
        const v = usernameInput.value.trim();
        if (/^[가-힣ㄱ-ㅎㅏ-ㅣa-zA-Z0-9]+$/.test(v)) { errorMsg.classList.add('hidden'); usernameInput.classList.remove('border-rose-500'); }
    });
    usernameInput.addEventListener('keydown', e => { if (e.key === 'Enter') tryStart(); });
}
