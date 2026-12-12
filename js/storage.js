// ============================================================
// 기본 맵 로딩
//  1) ./maps/default.블록세상 이 있으면 그 파일을 불러옵니다 (선생님이 폴더에 떨어뜨린 맵)
//  2) 없거나 fetch가 막히면(file://, 네트워크) 앱에 내장된 js/default-map.js로 폴백
// ※ 앱에 맵 저장/불러오기/이어하기 기능은 없습니다.
// ============================================================

// 맵 객체를 월드에 적용. 성공 시 true (유효 블록 1개 이상)
// 구 형식 { "0":4, ... }과 신 형식 { blocks:{...}, media:{...}, teleport:{...} } 모두 지원
// 🌟 텔레포트 쌍 (14번) — 서버 없는 안전모드라 클라이언트 전역에서 관리
const teleportPairs = {}; // 블록 인덱스 → 짝 텔레포트 블록 인덱스
function insertBlockMap(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
    const wrapped = Object.prototype.hasOwnProperty.call(raw, 'blocks') && raw.blocks && typeof raw.blocks === 'object';
    const blocksRaw = wrapped ? raw.blocks : raw;
    const fresh = new Uint8Array(MAP_SIZE);
    const freshMedia = {};
    for (const idx in blocksRaw) {
        const n = Number(idx);
        if (!Number.isInteger(n) || n < 0 || n >= MAP_SIZE) continue;
        const v = blocksRaw[idx];
        let cid = null, media = null;
        if (v && typeof v === 'object') {
            cid = Number(v.c); // 구버전/플레이어 저장 미디어블록 포함 맵
            media = cleanMediaInfo({ url: v.url, kind: v.kind, text: v.text, size: v.size, face: v.face, file: v.file, bg: v.bg });
        } else {
            cid = Number(v);
        }
        if (!Number.isInteger(cid) || cid < 1 || cid > 14) continue; // 13 공 · 14 텔레포트도 허용
        fresh[n] = cid;
        if (cid === 12 && media) freshMedia[n] = media;
    }
    // 신 형식은 별도 media 맵이 최신 정보 — 같은 칸이면 이쪽을 우선
    if (wrapped && raw.media && typeof raw.media === 'object') {
        for (const k of Object.keys(raw.media)) {
            const n = Number(k);
            if (!Number.isInteger(n) || n < 0 || n >= MAP_SIZE || fresh[n] !== 12) continue;
            const m = cleanMediaInfo(raw.media[k]);
            if (m) freshMedia[n] = m;
        }
    }
    let valid = 0;
    for (let i = 0; i < MAP_SIZE; i++) { if (fresh[i] > 0) valid++; }
    if (valid === 0) return false;
    // 🌟 텔레포트 쌍 파싱 (신 형식 teleport 맵) — 양쪽 칸 모두 14번일 때만 유효
    const freshTeleport = {};
    if (wrapped && raw.teleport && typeof raw.teleport === 'object') {
        for (const k of Object.keys(raw.teleport)) {
            const a = Number(k), b = Number(raw.teleport[k]);
            if (!Number.isInteger(a) || !Number.isInteger(b)) continue;
            if (a < 0 || a >= MAP_SIZE || b < 0 || b >= MAP_SIZE || a === b) continue;
            if (fresh[a] !== 14 || fresh[b] !== 14) continue;
            freshTeleport[a] = b;
        }
    }
    worldData.set(fresh);
    mediaInfo = freshMedia;
    for (const k of Object.keys(teleportPairs)) delete teleportPairs[k]; // 이전 맵 쌍 제거
    Object.assign(teleportPairs, freshTeleport);
    if (typeof refreshAllMediaPanels === 'function') refreshAllMediaPanels(); // 🌟 이미지 패널 재생성
    return true;
}

// maps/default.블록세상 를 fetch (없으면 null)
async function fetchDefaultMap() {
    try {
        const res = await fetch('./maps/default.블록세상', { cache: 'no-cache' });
        if (!res.ok) return null;
        const raw = await res.json();
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
        return raw;
    } catch (e) {
        // file:// 로 열었거나 maps/default.블록세상 이 없거나 fetch 불가 → null
        return null;
    }
}

// 기본 맵 적용 — maps/default.블록세상 우선, 없으면 내장 맵
async function loadDefaultMap() {
    const raw = await fetchDefaultMap();
    const ok = raw ? insertBlockMap(raw) : insertBlockMap(DEFAULT_MAP);
    if (!ok) console.error('기본 맵을 불러오지 못했습니다');
    return ok;
}
