// ============================================================
// 월드 데이터·인스턴스 렌더링 (증분 갱신)
// ============================================================
const worldData = new Uint8Array(MAP_SIZE);
// 블록 변경 시 자동저장 트리거용 플래그
let worldDirty = false;
function markWorldDirty() { worldDirty = true; }

const instancedMeshes = [];
const blockSlot = new Int32Array(MAP_SIZE).fill(-1);
const colorSlotIndex = [];
const colorCounts = new Array(12).fill(0);
const dirtyColorSlots = [];
const cubeBlockMeshMap = new Map();   // 구버전 맵 호환 렌더 전용
const mediaBlockMeshMap = new Map();  // 구버전 맵 호환 렌더 전용

// 🌟 업로드 이미지 패널: 선택한 옆면 앞에 3×3 블록면 크기의 가상 평면을 상시 표시
//    경로가 상대경로라 file:// 더블클릭 실행에서도 이미지가 로드됩니다.
const mediaImageGroup = new THREE.Group();
const mediaPanelMeshes = new Map();
const MEDIA_FACE_ROT = [
    { x: 0, y: Math.PI / 2 }, { x: 0, y: -Math.PI / 2 }, { x: -Math.PI / 2, y: 0 },
    { x: Math.PI / 2, y: 0 }, { x: 0, y: 0 }, { x: 0, y: Math.PI }
];
function clearMediaPanel(idx) {
    idx = Number(idx); // 🌟 문자열 키 → 숫자 키
    const e = mediaPanelMeshes.get(idx);
    if (!e) return;
    mediaImageGroup.remove(e.group);
    if (e.mesh) e.mesh.geometry.dispose();
    if (e.material) e.material.dispose();
    if (e.texture) e.texture.dispose();
    mediaPanelMeshes.delete(idx);
}
function makeTextCanvasTexture(text, S, dark) {
    const canvas = document.createElement('canvas'); canvas.width = S; canvas.height = S;
    const ctx = canvas.getContext('2d');
    const pad = Math.round(S * 0.06), maxW = S - pad * 2, maxH = S - pad * 2;
    const raw = String(text || '');
    function wrap(fs) {
        ctx.font = `900 ${fs}px 'Noto Sans KR', sans-serif`;
        const lines = [];
        for (const para of raw.split('\n')) {
            let line = '';
            for (const ch of (para || ' ')) {
                const test = line + ch;
                if (line && ctx.measureText(test).width > maxW) { lines.push(line); line = ch; } else line = test;
            }
            lines.push(line);
        }
        return lines;
    }
    let fs = Math.floor(S * 0.22), lines;
    if (S <= 256) {
        lines = wrap(fs);
        while (fs > 4 && lines.length * fs * 1.12 > maxH) { fs -= 2; lines = wrap(fs); }
    } else {
        // 🌟 3X3(2글자 이상): 입력한 줄바꿈(\n)을 그대로 지키고, 한 줄이 25자(공백 포함)를 넘으면 25자마다 강제 줄바꿈 — 한 줄은 한 줄로 표현
        lines = [];
        for (const paragraph of raw.split('\n')) {
            const chars = Array.from(paragraph || ' ');
            if (chars.length <= 25) lines.push(chars.join(''));
            else for (let i = 0; i < chars.length; i += 25) lines.push(chars.slice(i, i + 25).join(''));
        }
        // 한 줄 유지로 넘치지 않도록 폭·높이에 맞춰 글자 크기 자동 조절 (최대 112px)
        ctx.font = `900 100px 'Noto Sans KR', sans-serif`;
        let widest100 = 0;
        for (const l of lines) widest100 = Math.max(widest100, ctx.measureText(l).width);
        if (widest100 > 0) fs = Math.min(fs, Math.floor(maxW / widest100 * 100));
        fs = Math.min(fs, Math.floor(maxH / (lines.length * 1.12)));
        while (fs > 4) { // 실측 보정: 폭을 넘는 줄이 남아 있으면 1px씩 줄여 맞춤
            ctx.font = `900 ${fs}px 'Noto Sans KR', sans-serif`;
            let over = false;
            for (const l of lines) if (ctx.measureText(l).width > maxW) { over = true; break; }
            if (!over) break;
            fs--;
        }
        if (fs < 4) fs = 4;
    }
    // 🌟 글씨가작아 보이지 않도록 확대 — 1X1(S≤256): 가장 긴 줄이 가로 90% 미만일 때만 꽉 채우기(4자 한글 91.6%는 그대로) / 3X3(S≥512): 공백·줄바꿈 제거 후 1글자일 때만 세로 한계까지 대형
    if (S <= 256) {
        ctx.font = `900 ${fs}px 'Noto Sans KR', sans-serif`;
        let widest = 0;
        for (const l of lines) widest = Math.max(widest, ctx.measureText(l).width);
        if (widest < maxW * 0.9) { // 90% 이상 차는 줄이 이미 있으면 확대하지 않음 (기존 화면 변화 방지)
            const baseCount = lines.length;
            const cap = Math.floor(maxH / (1.12 * baseCount)); // 세로 한계
            let best = fs;
            for (let cand = fs + 1; cand <= cap; cand++) {
                const lw = wrap(cand);
                if (lw.length > baseCount) break; // 확대 후 줄바꿈이 늘면 중단 (넘침 방지)
                let w = 0;
                for (const l of lw) w = Math.max(w, ctx.measureText(l).width);
                if (w > maxW) break; // 가로 초과 시 중단
                best = cand;
                if (w >= maxW * 0.995) break; // 충분히 꽉 차면 종료
            }
            if (best > fs) { fs = best; lines = wrap(fs); }
        }
    } else {
        const compact = raw.replace(/\s+/g, '');
        if (compact.length === 1) { // 3X3 1글자만 아주 크게 (세로 한계 = maxH/1.12)
            ctx.font = `900 100px 'Noto Sans KR', sans-serif`;
            const w100 = ctx.measureText(compact).width;
            let one = Math.floor(maxH / 1.12);
            if (w100 > 0) one = Math.min(one, Math.floor(maxW / w100 * 100)); // 가로 한계
            if (one > fs) { fs = one; lines = [compact]; }
        }
    }
    ctx.fillStyle = dark ? '#000000' : '#FFFFFF'; ctx.fillRect(0, 0, S, S);
    ctx.fillStyle = dark ? '#FFFFFF' : '#000000';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `900 ${fs}px 'Noto Sans KR', sans-serif`;
    const lineH = fs * 1.12, startY = (S - lines.length * lineH) / 2 + lineH / 2;
    for (let i = 0; i < lines.length; i++) ctx.fillText(lines[i], S / 2, startY + i * lineH);
    const tex = new THREE.CanvasTexture(canvas);
    tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter;
    return tex;
}
function makePosterFallbackTexture(label) {
    const c = document.createElement('canvas'); c.width = 512; c.height = 512;
    const x = c.getContext('2d');
    x.fillStyle = '#000000'; x.fillRect(0, 0, 512, 512);
    x.fillStyle = '#FFFFFF'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.font = "900 72px 'Noto Sans KR', sans-serif";
    x.fillText(label || '동영상', 256, 256);
    const t = new THREE.CanvasTexture(c);
    t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
    return t;
}
function attachMediaPanel(idx, face, tex) {
    clearMediaPanel(idx);
    if (!scene || worldData[idx] !== 12) { tex.dispose(); return; }
    const mat = new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(3, 3), mat);
    mesh.position.z = 0.515;
    mesh.userData = { posterIdx: idx };
    const grp = new THREE.Group(), pos = getPosFromIndex(idx);
    grp.position.set(pos.x, pos.y, pos.z);
    const r = MEDIA_FACE_ROT[face] || MEDIA_FACE_ROT[4];
    grp.rotation.set(r.x, r.y, 0);
    grp.add(mesh);
    mediaImageGroup.add(grp);
    if (!mediaImageGroup.parent) scene.add(mediaImageGroup);
    mediaPanelMeshes.set(idx, { group: grp, mesh, texture: tex, material: mat });
}
function setMediaPanel(idx, info) {
    idx = Number(idx);
    clearMediaPanel(idx);
    if (!scene || !info || worldData[idx] !== 12) return;
    if (info.kind === 'text' && info.size === '3x3' && Number.isInteger(info.face)) {
        attachMediaPanel(idx, info.face, makeTextCanvasTexture(info.text, 512, info.bg === 'dark')); return;
    }
    if ((info.kind === 'youtube' || info.kind === 'video' || info.kind === 'web') && Number.isInteger(info.face)) {
        const face = info.face;
        const isWeb = info.kind === 'web';
        const posterFile = isWeb ? 'web.jpg' : 'movie.jpg';
        const kinds = isWeb ? ['web'] : ['youtube', 'video'];
        new THREE.TextureLoader().load('./maps/img/' + posterFile, (tex) => {
            const cur = mediaInfo[idx];
            if (!cur || !kinds.includes(cur.kind) || worldData[idx] !== 12) { tex.dispose(); return; }
            attachMediaPanel(idx, face, tex);
        }, undefined, () => {
            if (worldData[idx] === 12) attachMediaPanel(idx, face, makePosterFallbackTexture(isWeb ? '웹페이지' : '동영상'));
        });
        return;
    }
    if (info.kind !== 'image' || !info.file || !MEDIA_IMG_NAME_RE.test(info.file)) return;
    new THREE.TextureLoader().load('./maps/img/' + info.file, (tex) => {
        const cur = mediaInfo[idx];
        if (!cur || cur.kind !== 'image' || cur.file !== info.file || worldData[idx] !== 12) { tex.dispose(); return; }
        attachMediaPanel(idx, Number.isInteger(cur.face) ? cur.face : 4, tex);
    }, undefined, () => {});
}
function mediaPanelKindActive(info) {
    return !!info && ((info.kind === 'image')
        || (info.kind === 'text' && info.size === '3x3')
        || ((info.kind === 'youtube' || info.kind === 'video' || info.kind === 'web') && Number.isInteger(info.face)));
}
function refreshAllMediaPanels() {
    if (!scene) return;
    for (const k of Object.keys(mediaInfo)) setMediaPanel(k, mediaInfo[k]);
    for (const idx of Array.from(mediaPanelMeshes.keys())) {
        if (!mediaPanelKindActive(mediaInfo[idx])) clearMediaPanel(idx);
    }
}
const textFaceBlocks = new Map();
function clearTextOnBlock(idx) {
    idx = Number(idx); // 🌟 문자열 키 → 숫자 키
    const e = textFaceBlocks.get(idx);
    if (!e) return;
    if (e.mesh) e.mesh.material = e.original;
    if (e.material) e.material.dispose();
    if (e.texture) e.texture.dispose();
    textFaceBlocks.delete(idx);
}
function clearAllTextFaces() { for (const idx of Array.from(textFaceBlocks.keys())) clearTextOnBlock(idx); }
function setTextOnBlock(idx, info) {
    idx = Number(idx);
    clearTextOnBlock(idx);
    if (!info || info.kind !== 'text' || info.size !== '1x1' || worldData[idx] !== 12) return;
    const mesh = mediaBlockMeshMap && mediaBlockMeshMap.get(idx);
    if (!mesh || !mediaFaceMaterials) return;
    const tex = makeTextCanvasTexture(info.text, 256, true);
    const mat = new THREE.MeshBasicMaterial({ map: tex });
    mesh.material = [mat, mat, mediaFaceMaterials[2], mediaFaceMaterials[3], mat, mat];
    textFaceBlocks.set(idx, { mesh, original: mediaFaceMaterials, material: mat, texture: tex });
}
function refreshAllTextFaces() {
    for (const k of Object.keys(mediaInfo)) setTextOnBlock(k, mediaInfo[k]);
    for (const idx of Array.from(textFaceBlocks.keys())) {
        const info = mediaInfo[idx];
        if (!info || info.kind !== 'text' || info.size !== '1x1') clearTextOnBlock(idx);
    }
}
let cubeBlockGroup = null, cubeBlockGeo = null, rubikFaceMaterials = null;
let mediaBlockGroup = null, mediaFaceMaterials = null;
let incTempObject = null, incSwapMatrix = null;
for (let c = 1; c <= 10; c++) {
    colorSlotIndex[c] = new Int32Array(INITIAL_INSTANCES_PER_COLOR).fill(-1);
    dirtyColorSlots[c] = [];
}
dirtyColorSlots[11] = [];

function getIndex(x, y, z) {
    const xIdx = Math.floor(x + HALF_WIDTH);
    const yIdx = Math.floor(y);
    const zIdx = Math.floor(z + HALF_DEPTH);
    if (xIdx < 0 || xIdx >= WIDTH || yIdx < 0 || yIdx >= HEIGHT || zIdx < 0 || zIdx >= DEPTH) return -1;
    return xIdx + zIdx * WIDTH + yIdx * WIDTH * DEPTH;
}
function getPosFromIndex(idx) {
    const y = Math.floor(idx / (WIDTH * DEPTH));
    const rem = idx % (WIDTH * DEPTH);
    const z = Math.floor(rem / WIDTH);
    const x = rem % WIDTH;
    return { x: x - HALF_WIDTH + 0.5, y: y + 0.5, z: z - HALF_DEPTH + 0.5 };
}

// 색상별 InstancedMesh 용량 확장 (필요 개수만큼 함께 키움)
function ensureColorCapacity(c, need) {
    const old = instancedMeshes[c];
    if (!old) return false;
    const meshCap = old.userData.capacity || old.instanceMatrix.count || 0;
    const slotCap = colorSlotIndex[c] ? colorSlotIndex[c].length : 0;
    if (need <= meshCap && need <= slotCap) return true;
    let newCap = Math.max(meshCap, slotCap, INITIAL_INSTANCES_PER_COLOR);
    while (newCap < need) newCap = Math.ceil(newCap * 1.5);
    if (newCap > meshCap) {
        const grown = new THREE.InstancedMesh(old.geometry, old.material, newCap);
        grown.castShadow = old.castShadow;
        grown.receiveShadow = old.receiveShadow;
        grown.count = Math.min(old.count, newCap);
        if (old.count > 0) grown.instanceMatrix.array.set(old.instanceMatrix.array.subarray(0, old.count * 16));
        grown.instanceMatrix.needsUpdate = true;
        grown.userData = Object.assign({}, old.userData, { capacity: newCap });
        scene.remove(old);
        old.dispose();
        scene.add(grown);
        instancedMeshes[c] = grown;
    }
    if (newCap > slotCap) {
        const slots = new Int32Array(newCap).fill(-1);
        const src = colorSlotIndex[c];
        if (src) slots.set(src.subarray(0, Math.min(src.length, newCap)));
        colorSlotIndex[c] = slots;
    }
    return true;
}

function markDirtySlot(c, slot) { dirtyColorSlots[c].push(slot); }

function addInstancedBlock(c, idx) {
    let imesh = instancedMeshes[c];
    if (!imesh) return;
    const slot = colorCounts[c];
    if (slot >= (colorSlotIndex[c] ? colorSlotIndex[c].length : 0)) {
        ensureColorCapacity(c, slot + 1);
        if (slot >= (colorSlotIndex[c] ? colorSlotIndex[c].length : 0)) return;
        imesh = instancedMeshes[c];
        if (!imesh) return;
    }
    if (!incTempObject) incTempObject = new THREE.Object3D();
    const pos = getPosFromIndex(idx);
    incTempObject.position.set(pos.x, pos.y, pos.z);
    incTempObject.updateMatrix();
    imesh.setMatrixAt(slot, incTempObject.matrix);
    colorSlotIndex[c][slot] = idx;
    blockSlot[idx] = slot;
    colorCounts[c] = slot + 1;
    imesh.count = colorCounts[c];
    markDirtySlot(c, slot);
}

function removeInstancedBlock(c, idx) {
    const imesh = instancedMeshes[c];
    if (!imesh) return;
    const slot = blockSlot[idx];
    if (slot < 0) return;
    const last = colorCounts[c] - 1;
    if (slot !== last) {
        const lastIdx = colorSlotIndex[c][last];
        if (!incSwapMatrix) incSwapMatrix = new THREE.Matrix4();
        imesh.getMatrixAt(last, incSwapMatrix);
        imesh.setMatrixAt(slot, incSwapMatrix);
        colorSlotIndex[c][slot] = lastIdx;
        blockSlot[lastIdx] = slot;
        colorSlotIndex[c][last] = -1;
        markDirtySlot(c, slot);
    }
    colorCounts[c] = last;
    imesh.count = last;
    blockSlot[idx] = -1;
}

function flushDirtyBlocks() {
    if (!isEngineInitialized) return;
    for (let c = 1; c <= 10; c++) {
        const list = dirtyColorSlots[c];
        if (!list || !list.length) continue;
        const n = list.length;
        const first = list[0];
        let minS = Infinity, maxS = -Infinity;
        for (let i = 0; i < n; i++) { const s = list[i]; if (s < minS) minS = s; if (s > maxS) maxS = s; }
        list.length = 0;
        const imesh = instancedMeshes[c];
        if (!imesh) continue;
        if (n === 1) {
            imesh.instanceMatrix.updateRange.offset = first * 16;
            imesh.instanceMatrix.updateRange.count = 16;
        } else {
            const span = maxS - minS + 1;
            if (span <= 1024) {
                imesh.instanceMatrix.updateRange.offset = minS * 16;
                imesh.instanceMatrix.updateRange.count = span * 16;
            } else {
                imesh.instanceMatrix.updateRange.offset = 0;
                imesh.instanceMatrix.updateRange.count = -1;
            }
        }
        imesh.instanceMatrix.needsUpdate = true;
    }
}

// 전체 재동기화 (맵 로드/초기화 후 호출)
function updateInstancedMeshes() {
    if (!isEngineInitialized) return;
    const colorLists = Array.from({ length: 15 }, () => []); // 0~14 (14=텔레포트)
    for (let i = 0; i < MAP_SIZE; i++) {
        const val = worldData[i];
        if (val > 0 && val <= 14) colorLists[val].push(i);
    }
    const tempObject = new THREE.Object3D();
    for (let c = 1; c <= 14; c++) {
        let imesh = instancedMeshes[c];
        if (!imesh) continue;
        const indices = colorLists[c];
        if (indices.length > 0) {
            ensureColorCapacity(c, indices.length);
            imesh = instancedMeshes[c];
            if (!imesh) continue;
        }
        const count = indices.length;
        imesh.count = count;
        for (let i = 0; i < count; i++) {
            const pos = getPosFromIndex(indices[i]);
            tempObject.position.set(pos.x, pos.y, pos.z);
            tempObject.updateMatrix();
            imesh.setMatrixAt(i, tempObject.matrix);
        }
        imesh.instanceMatrix.needsUpdate = true;
    }
    // 구버전 맵 호환: 큐브(11)·미디어(12) 개별 메시 재구성
    if (cubeBlockGroup && cubeBlockGeo && rubikFaceMaterials) {
        while (cubeBlockGroup.children.length > 0) cubeBlockGroup.remove(cubeBlockGroup.children[0]);
        cubeBlockMeshMap.clear();
        for (const i of colorLists[11]) {
            const pos = getPosFromIndex(i);
            const block = new THREE.Mesh(cubeBlockGeo, rubikFaceMaterials);
            block.position.set(pos.x, pos.y, pos.z);
            block.castShadow = true; block.receiveShadow = true;
            cubeBlockGroup.add(block);
            cubeBlockMeshMap.set(i, block);
        }
    }
    if (mediaBlockGroup && cubeBlockGeo && mediaFaceMaterials) {
        while (mediaBlockGroup.children.length > 0) mediaBlockGroup.remove(mediaBlockGroup.children[0]);
        mediaBlockMeshMap.clear();
        for (const i of colorLists[12]) {
            const pos = getPosFromIndex(i);
            const block = new THREE.Mesh(cubeBlockGeo, mediaFaceMaterials);
            block.position.set(pos.x, pos.y, pos.z);
            block.userData = { colorId: 12, worldIdx: i };
            block.castShadow = true; block.receiveShadow = true;
            mediaBlockGroup.add(block);
            mediaBlockMeshMap.set(i, block);
        }
    }
    if (typeof clearAllTextFaces === 'function') clearAllTextFaces();
    if (typeof refreshAllMediaPanels === 'function') refreshAllMediaPanels(); // 🌟 이미지·3X3 텍스트 패널 재부착
    if (typeof refreshAllTextFaces === 'function') refreshAllTextFaces(); // 🌟 1X1 텍스트 재부착
    // 증분 구조 재동기화
    blockSlot.fill(-1);
    for (let c = 1; c <= 10; c++) {
        const live = colorLists[c];
        if (live.length > 0) ensureColorCapacity(c, live.length);
        const n = live.length;
        colorCounts[c] = n;
        colorSlotIndex[c].fill(-1);
        for (let s = 0; s < n; s++) {
            blockSlot[live[s]] = s;
            colorSlotIndex[c][s] = live[s];
        }
        dirtyColorSlots[c].length = 0;
        if (instancedMeshes[c]) instancedMeshes[c].instanceMatrix.updateRange.count = -1;
    }
    dirtyColorSlots[11].length = 0;
}

// 블록 1개 적용 (설치/삭제) — 멀티플레이와 동일한 증분 규칙
function applyBlockChange(data) {
    const idx = data.index;
    if (!Number.isInteger(idx) || idx < 0 || idx >= MAP_SIZE) return;
    const isErase = data.type === 'eraser';
    const oldVal = worldData[idx];
    const newVal = isErase ? 0 : data.colorId;
    if (oldVal === newVal) return;

    if (oldVal === 11 && cubeBlockGroup) {
        const mesh = cubeBlockMeshMap.get(idx);
        if (mesh) { cubeBlockGroup.remove(mesh); cubeBlockMeshMap.delete(idx); }
    } else if (oldVal === 12 && mediaBlockGroup) {
        const mesh = mediaBlockMeshMap.get(idx);
        if (mesh) { mediaBlockGroup.remove(mesh); mediaBlockMeshMap.delete(idx); }
        if (typeof clearMediaPanel === 'function') clearMediaPanel(idx);
        if (typeof clearTextOnBlock === 'function') clearTextOnBlock(idx);
    } else if (oldVal >= 1 && oldVal <= 10) {
        removeInstancedBlock(oldVal, idx);
    }
    if (newVal === 11 && cubeBlockGroup && cubeBlockGeo && rubikFaceMaterials) {
        const pos = getPosFromIndex(idx);
        const block = new THREE.Mesh(cubeBlockGeo, rubikFaceMaterials);
        block.position.set(pos.x, pos.y, pos.z);
        block.castShadow = true; block.receiveShadow = true;
        cubeBlockGroup.add(block);
        cubeBlockMeshMap.set(idx, block);
    } else if (newVal === 12 && mediaBlockGroup && cubeBlockGeo && mediaFaceMaterials) {
        const pos = getPosFromIndex(idx);
        const block = new THREE.Mesh(cubeBlockGeo, mediaFaceMaterials);
        block.position.set(pos.x, pos.y, pos.z);
        block.userData = { colorId: 12, worldIdx: idx };
        block.castShadow = true; block.receiveShadow = true;
        mediaBlockGroup.add(block);
        mediaBlockMeshMap.set(idx, block);
        if (typeof setMediaPanel === 'function') setMediaPanel(idx, mediaInfo[idx]);
        if (typeof setTextOnBlock === 'function') setTextOnBlock(idx, mediaInfo[idx]);
    } else if (newVal >= 1 && newVal <= 10) {
        addInstancedBlock(newVal, idx);
    }
    worldData[idx] = newVal;
    markWorldDirty();
}
