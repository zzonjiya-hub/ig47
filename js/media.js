// ============================================================
// 미디어블록 열람 — 안전모드(설치·삭제 불가) 탐방용
// 미디어블록을 클릭하면 등록된 내용(영상·이미지·웹페이지·텍스트)을 봅니다
// ============================================================
let mediaInfo = {}; // 블록 인덱스 → {url, kind} 또는 {kind:'text', text}
let currentMediaIdx = -1;

const MEDIA_BORDER_COLORS = { youtube: '#e53935', video: '#e53935', image: '#1e88e5', web: '#fdd835', text: '#00e676' };

const MEDIA_IMG_NAME_RE = /^(?:[0-9a-f]{16}|\d{6}-\d{6}(?:-\d+)?)\.jpg$/;
function isSafeMediaInfo(info) {
    if (!info || typeof info !== 'object') return false;
    if (info.kind === 'text') {
        if (typeof info.text !== 'string' || info.text.length === 0 || info.text.length > 500) return false;
        if (info.bg !== undefined && info.bg !== 'light' && info.bg !== 'dark') return false; // 🌟 3X3 배경색 화이트리스트
        if (info.size === undefined) return true;
        if (info.size !== '1x1' && info.size !== '3x3') return false;
        return info.size !== '3x3' || (Number.isInteger(info.face) && info.face >= 0 && info.face <= 5);
    }
    // 🌟 업로드 이미지: 멀티플레이와 같은 해시 파일명 + 표시할 면
    if (info.kind === 'image') {
        return Number.isInteger(info.face) && info.face >= 0 && info.face <= 5
            && typeof info.file === 'string' && MEDIA_IMG_NAME_RE.test(info.file);
    }
    if (!((info.kind === 'youtube' || info.kind === 'video' || info.kind === 'web')
        && typeof info.url === 'string' && /^https?:\/\//i.test(info.url) && info.url.length <= 2000)) return false;
    return info.face === undefined || (Number.isInteger(info.face) && info.face >= 0 && info.face <= 5);
}
function cleanMediaInfo(info) {
    if (!info || typeof info !== 'object') return null;
    if (info.kind === 'text') {
        if (!isSafeMediaInfo(info)) return null;
        const out = { kind: 'text', text: info.text };
        if (info.size) { out.size = info.size; if (info.size === '3x3') out.face = Number(info.face); }
        if (info.bg === 'light' || info.bg === 'dark') out.bg = info.bg; // 🌟 3X3 배경색 보존
        return out;
    }
    if (info.kind === 'image') {
        if (!isSafeMediaInfo(info)) return null;
        return { kind: 'image', face: Number(info.face), file: info.file };
    }
    if ((info.kind === 'youtube' || info.kind === 'video' || info.kind === 'web')
        && typeof info.url === 'string' && /^https?:\/\//i.test(info.url) && info.url.length <= 2000) {
        const out = { url: info.url, kind: info.kind };
        if ((info.kind === 'youtube' || info.kind === 'video' || info.kind === 'web') && Number.isInteger(info.face)) out.face = info.face;
        return out;
    }
    return null;
}
function setMediaBorder(kind) {
    const shell = document.getElementById('media-shell');
    if (!shell) return;
    shell.style.borderColor = MEDIA_BORDER_COLORS[kind] || '#466d2e';
}
function setMediaContent(info) {
    const box = document.getElementById('media-content');
    if (!box) return;
    box.innerHTML = '';
    if (!isSafeMediaInfo(info)) {
        const p = document.createElement('p');
        p.className = 'text-white/80 text-sm font-bold text-center py-8';
        p.textContent = '등록된 내용이 없습니다.';
        box.appendChild(p);
        setMediaBorder('text');
        return;
    }
    setMediaBorder(info.kind);
    const maxBoxW = () => window.innerWidth * 0.9 - 80;
    const maxBoxH = () => window.innerHeight * 0.9 - 80;
    if (info.kind === 'text') {
        const div = document.createElement('div');
        div.textContent = info.text; // XSS 방지: textContent만 사용
        div.style.cssText = 'width:60vw;height:60vh;overflow-y:auto;white-space:pre-wrap;word-break:break-word;color:#fff;font-weight:800;line-height:1.5;border-radius:8px;background:#22331c;padding:24px;margin:0 auto;font-size:100px;';
        box.appendChild(div);
        let fs = 100, guard = 0;
        while (div.scrollHeight > div.clientHeight && fs > 14 && guard++ < 50) {
            fs -= 2;
            div.style.fontSize = fs + 'px';
        }
        return;
    }
    if (info.kind === 'image') {
        // 🌟 업로드 이미지는 블록 면에 상시 표시되므로 팝업은 안내만 보여줌
        const p = document.createElement('p');
        p.className = 'text-white/80 text-sm font-bold text-center py-8';
        p.textContent = '이미지는 미디어블록의 선택한 면에 3×3 크기로 표시됩니다.';
        box.appendChild(p);
    } else if (info.kind === 'youtube' || /drive\.google\.com/i.test(info.url)) {
        const fr = document.createElement('iframe');
        fr.src = info.url;
        fr.title = '미디어블록 영상';
        fr.allowFullscreen = true;
        fr.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-presentation');
        fr.setAttribute('allow', 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture');
        fr.style.cssText = 'aspect-ratio:16/9;border:0;border-radius:8px;background:#000;display:block;';
        fr.style.width = Math.floor(Math.min(maxBoxW(), maxBoxH() * 16 / 9)) + 'px';
        box.appendChild(fr);
    } else if (info.kind === 'web') {
        const fr = document.createElement('iframe');
        fr.src = info.url;
        fr.title = '미디어블록 웹 페이지';
        fr.allowFullscreen = true;
        fr.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-presentation');
        fr.setAttribute('allow', 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture');
        fr.style.cssText = 'border:0;border-radius:8px;background:#000;display:block;';
        fr.style.width = Math.floor(maxBoxW()) + 'px';
        fr.style.height = Math.floor(maxBoxH()) + 'px';
        box.appendChild(fr);
    } else { // video (직접 동영상 파일)
        const v = document.createElement('video');
        v.src = info.url;
        v.controls = true;
        v.playsInline = true;
        v.preload = 'metadata';
        v.style.cssText = 'object-fit:contain;border-radius:8px;background:#000;display:block;margin:0 auto;';
        v.onloadedmetadata = () => {
            const w = Math.min(maxBoxW(), maxBoxH() * 16 / 9);
            v.style.width = Math.floor(w) + 'px';
            v.style.height = Math.floor(w * 9 / 16) + 'px';
        };
        box.appendChild(v);
    }
}
function openMediaViewer(idx) {
    const mi = mediaInfo[idx];
    if (mi && (mi.kind === 'image' || (mi.kind === 'text' && mi.size))) return; // 월드에 상시 표시되는 종류는 팝업 없음
    currentMediaIdx = idx;
    setMediaContent(mediaInfo[idx]);
    const modal = document.getElementById('media-modal');
    modal.classList.remove('hidden');
    modal.classList.add('flex');
}
function isMediaModalOpen() {
    const modal = document.getElementById('media-modal');
    return !!modal && !modal.classList.contains('hidden');
}
function closeMediaModal() {
    if (!isMediaModalOpen()) return;
    const modal = document.getElementById('media-modal');
    modal.classList.add('hidden');
    modal.classList.remove('flex');
    const box = document.getElementById('media-content');
    if (box) box.innerHTML = ''; // iframe 제거 → 영상 재생 중단
    currentMediaIdx = -1;
}
// Esc 키로 미디어 팝업 닫기
window.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeMediaModal(); });
// 미디어 팝업 바깥(배경) 클릭으로 닫기
window.addEventListener('DOMContentLoaded', () => {
    const modal = document.getElementById('media-modal');
    const closeBtn = document.getElementById('media-close-btn');
    if (modal) modal.addEventListener('click', (e) => { if (e.target && e.target.id === 'media-modal') closeMediaModal(); });
    if (closeBtn) closeBtn.addEventListener('click', (e) => { e.stopPropagation(); closeMediaModal(); });
});
