(() => {
    const STORAGE_KEY = 'uf_settings_v1';
    const POS_KEY = 'uf_fab_pos_v2';

    function loadSettings() {
        try {
            return JSON.parse(localStorage.getItem(STORAGE_KEY)) || {
                nanoKey: '',
                nanoMode: 'management',
                jevBalanceNote: '',
                jevConsoleUrl: 'https://console.typesafe.ai',
            };
        } catch {
            return {
                nanoKey: '',
                nanoMode: 'management',
                jevBalanceNote: '',
                jevConsoleUrl: 'https://console.typesafe.ai',
            };
        }
    }

    function saveSettings(s) {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
        } catch {}
    }

    function formatTokens(n) {
        if (n == null || isNaN(n)) return '-';
        if (n >= 1_000_000) return (n / 1_000_000).toFixed(2) + 'M';
        if (n >= 1_000) return (n / 1_000).toFixed(1) + 'K';
        return String(n);
    }

    function formatResetTime(ms) {
        if (!ms) return '';
        const diff = ms - Date.now();
        if (diff <= 0) return '곧 초기화';
        const hours = Math.floor(diff / 3600000);
        const mins = Math.floor((diff % 3600000) / 60000);
        return hours >= 24
            ? `${Math.floor(hours / 24)}일 ${hours % 24}시간 후 초기화`
            : `${hours}시간 ${mins}분 후 초기화`;
    }

    function renderBar(label, quota, limitOverride) {
        if (!quota) return '';
        const pctRaw = typeof quota.percentUsed === 'number' ? quota.percentUsed * 100 : 0;
        const pctClamped = Math.min(100, Math.max(0, pctRaw));
        const used = quota.used != null ? formatTokens(quota.used) : '-';
        const limitVal = quota.limit != null ? quota.limit : limitOverride;
        const limit = limitVal != null ? formatTokens(limitVal) : '-';
        const warnClass = pctRaw >= 80 ? 'uf-warn' : '';
        return `
            <div class="uf-row">
                <span>${label}</span>
                <span>${used} / ${limit} (${pctRaw.toFixed(1)}%)</span>
            </div>
            <div class="uf-bar-bg">
                <div class="uf-bar-fill ${warnClass}" style="width: ${pctClamped}%;"></div>
            </div>
            <div class="uf-muted" style="margin-top:-4px;margin-bottom:6px;">${formatResetTime(quota.resetAt)}</div>
        `;
    }

    async function fetchNanoGptUsage(settings) {
        const container = document.getElementById('uf-nano-body');
        if (!container) return;
        if (!settings.nanoKey) {
            container.innerHTML = `<div class="uf-muted">⚙️ 설정에서 NanoGPT 키(Usage only 토큰 권장)를 입력해줘.</div>`;
            return;
        }
        container.innerHTML = `<div class="uf-muted">불러오는 중...</div>`;

        const targetUrl = 'https://nano-gpt.com/api/management/v1/subscription/usage';

        // 실리태번 내장 CORS 프록시(/proxy/) 경유
        const url = `/proxy/${targetUrl}`;
        try {
            const res = await fetch(url, {
                method: 'GET',
                headers: {
                    'Authorization': `Bearer ${settings.nanoKey}`,
                    'x-api-key': settings.nanoKey,
                },
            });

            if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`HTTP ${res.status}: ${errText}`);
}

const data = await res.json();
            const limits = data.limits || {};
            const stateLabel = data.state || (data.active ? 'active' : 'inactive');

            let html = `<div class="uf-row"><span>구독 상태</span><strong>${stateLabel}</strong></div>`;
            if (data.dailyInputTokens) {
                html += renderBar('일간 입력 토큰', data.dailyInputTokens, limits.dailyInputTokens);
            }
            if (data.weeklyInputTokens) {
                html += renderBar('주간 입력 토큰', data.weeklyInputTokens, limits.weeklyInputTokens);
            }
            if (data.dailyImages) {
                html += renderBar('일간 이미지', data.dailyImages, limits.dailyImages);
            }
            if (data.tokens) {
                html += renderBar('전체 토큰 한도', data.tokens, limits.tokens);
            }

            if (!data.dailyInputTokens && !data.weeklyInputTokens && !data.dailyImages && !data.tokens) {
                html += `<div class="uf-muted">표시할 구독 한도 정보가 없어. 응답 구조를 확인해줘.</div>`;
            }
            container.innerHTML = html;
        } catch (err) {
            container.innerHTML = `<div class="uf-muted" style="color:#ff8a8a;">조회 실패: ${err.message}</div>`;
        }
    }

    // 아이콘 옆(또는 바로 아래/위)에 패널 배치 + 화면 밖 이탈 방지
    function positionPanelNearFab(fab, panel) {
        try {
            const margin = 10;
            const gap = 8;
            const fabRect = fab.getBoundingClientRect();
            const panelWidth = panel.offsetWidth || Math.min(300, window.innerWidth - margin * 2);
            const panelHeight = panel.offsetHeight || 260;

            let left;
            let top;

            // 1) 오른쪽에 공간이 있으면 오른쪽 옆
            if (fabRect.right + gap + panelWidth <= window.innerWidth - margin) {
                left = fabRect.right + gap;
                top = fabRect.top;
            }
            // 2) 왼쪽에 공간이 있으면 왼쪽 옆
            else if (fabRect.left - gap - panelWidth >= margin) {
                left = fabRect.left - gap - panelWidth;
                top = fabRect.top;
            }
            // 3) 모바일처럼 좌우가 좁으면 아이콘 바로 아래(또는 위)
            else {
                left = Math.min(window.innerWidth - panelWidth - margin, Math.max(margin, fabRect.left));
                if (fabRect.bottom + gap + panelHeight <= window.innerHeight - margin) {
                    top = fabRect.bottom + gap;
                } else {
                    top = fabRect.top - gap - panelHeight;
                }
            }

            left = Math.min(window.innerWidth - panelWidth - margin, Math.max(margin, left));
            top = Math.min(window.innerHeight - panelHeight - margin, Math.max(margin, top));

            panel.style.left = `${Math.round(left)}px`;
            panel.style.top = `${Math.round(top)}px`;
        } catch {}
    }

    function buildUI() {
        try {
            if (!document.body || document.getElementById('uf-fab')) return;

            try { localStorage.removeItem('uf_fab_pos_v1'); } catch {}

            const fab = document.createElement('div');
            fab.id = 'uf-fab';
            fab.title = '사용량 보기';
            fab.textContent = '📊';

            try {
                const pos = JSON.parse(localStorage.getItem(POS_KEY) || 'null');
                if (pos && typeof pos.left === 'number' && typeof pos.top === 'number') {
                    const left = Math.min(window.innerWidth - 52, Math.max(8, pos.left));
                    const top = Math.min(window.innerHeight - 52, Math.max(8, pos.top));
                    fab.style.right = 'auto';
                    fab.style.bottom = 'auto';
                    fab.style.left = `${left}px`;
                    fab.style.top = `${top}px`;
                }
            } catch {}

            document.body.appendChild(fab);

            const panel = document.createElement('div');
            panel.id = 'uf-panel';
            panel.innerHTML = `
                <div class="uf-header">
                    <span>사용량 대시보드</span>
                    <div class="uf-header-btns">
                        <button class="uf-icon-btn" id="uf-btn-refresh" title="새로고침">🔄</button>
                        <button class="uf-icon-btn" id="uf-btn-settings" title="설정">⚙️</button>
                        <button class="uf-icon-btn" id="uf-btn-close" title="닫기">✕</button>
                    </div>
                </div>
                <div id="uf-view-main">
                    <div class="uf-section">
                        <div class="uf-section-title"><span>NanoGPT (구독)</span></div>
                        <div id="uf-nano-body"><div class="uf-muted">새로고침을 눌러 조회해줘.</div></div>
                    </div>
                    <div class="uf-section" style="margin-bottom:0;">
                        <div class="uf-section-title"><span>Jev (TypeSafe 공식)</span></div>
                        <div class="uf-row"><span>메모 잔액</span><span id="uf-jev-note">-</span></div>
                        <a class="uf-link-btn" id="uf-jev-link" href="https://console.typesafe.ai" target="_blank" rel="noopener">공식 콘솔에서 확인하기 ↗</a>
                    </div>
                </div>
                <div id="uf-view-settings" style="display:none;">
                    <div class="uf-section" style="margin-bottom:0;">
                        <div class="uf-muted">NanoGPT 키 (Usage only 토큰 권장)</div>
                        <input class="uf-input" id="uf-in-nanokey" type="password" placeholder="API 키 또는 Management 토큰" />
                        <select class="uf-input" id="uf-in-nanomode">
                            <option value="management">Management 토큰 (Usage only)</option>
                            <option value="inference">일반 Inference API 키</option>
                        </select>
                        <div class="uf-muted" style="margin-top:10px;">Jev 잔액 메모 (선택)</div>
                        <input class="uf-input" id="uf-in-jevnote" type="text" placeholder="예: $4.20" />
                        <div class="uf-muted" style="margin-top:10px;">Jev 콘솔 URL</div>
                        <input class="uf-input" id="uf-in-jevurl" type="text" placeholder="https://console.typesafe.ai" />
                        <button class="uf-btn" id="uf-btn-save">저장하고 조회</button>
                    </div>
                </div>
            `;
            document.body.appendChild(panel);

            let dragging = false;
            let moved = false;
            let startX = 0, startY = 0, origLeft = 0, origTop = 0;

            fab.addEventListener('pointerdown', (e) => {
                dragging = true;
                moved = false;
                const rect = fab.getBoundingClientRect();
                startX = e.clientX;
                startY = e.clientY;
                origLeft = rect.left;
                origTop = rect.top;
                try { fab.setPointerCapture(e.pointerId); } catch {}
            });

            fab.addEventListener('pointermove', (e) => {
                if (!dragging) return;
                const dx = e.clientX - startX;
                const dy = e.clientY - startY;
                if (Math.abs(dx) > 5 || Math.abs(dy) > 5) moved = true;
                const newLeft = Math.min(window.innerWidth - 52, Math.max(8, origLeft + dx));
                const newTop = Math.min(window.innerHeight - 52, Math.max(8, origTop + dy));
                fab.style.right = 'auto';
                fab.style.bottom = 'auto';
                fab.style.left = `${newLeft}px`;
                fab.style.top = `${newTop}px`;
                if (panel.classList.contains('uf-open')) {
                    positionPanelNearFab(fab, panel);
                }
            });

            fab.addEventListener('pointerup', () => {
                if (!dragging) return;
                dragging = false;
                const rect = fab.getBoundingClientRect();
                try { localStorage.setItem(POS_KEY, JSON.stringify({ left: rect.left, top: rect.top })); } catch {}
                if (!moved) {
                    const isOpen = panel.classList.toggle('uf-open');
                    if (isOpen) {
                        positionPanelNearFab(fab, panel);
                        const s = loadSettings();
                        document.getElementById('uf-jev-note').textContent = s.jevBalanceNote || '-';
                        document.getElementById('uf-jev-link').href = s.jevConsoleUrl || 'https://console.typesafe.ai';
                        fetchNanoGptUsage(s);
                    }
                }
            });

            window.addEventListener('resize', () => {
                if (panel.classList.contains('uf-open')) {
                    positionPanelNearFab(fab, panel);
                }
            });

            document.getElementById('uf-btn-close').addEventListener('click', () => panel.classList.remove('uf-open'));
            document.getElementById('uf-btn-refresh').addEventListener('click', () => fetchNanoGptUsage(loadSettings()));
            document.getElementById('uf-btn-settings').addEventListener('click', () => {
                const mainView = document.getElementById('uf-view-main');
                const setView = document.getElementById('uf-view-settings');
                const showSettings = setView.style.display === 'none';
                if (showSettings) {
                    const s = loadSettings();
                    document.getElementById('uf-in-nanokey').value = s.nanoKey || '';
                    document.getElementById('uf-in-nanomode').value = s.nanoMode || 'management';
                    document.getElementById('uf-in-jevnote').value = s.jevBalanceNote || '';
                    document.getElementById('uf-in-jevurl').value = s.jevConsoleUrl || 'https://console.typesafe.ai';
                }
                mainView.style.display = showSettings ? 'none' : 'block';
                setView.style.display = showSettings ? 'block' : 'none';
                if (panel.classList.contains('uf-open')) {
                    positionPanelNearFab(fab, panel);
                }
            });
            document.getElementById('uf-btn-save').addEventListener('click', () => {
                const s = {
                    nanoKey: document.getElementById('uf-in-nanokey').value.trim(),
                    nanoMode: document.getElementById('uf-in-nanomode').value,
                    jevBalanceNote: document.getElementById('uf-in-jevnote').value.trim(),
                    jevConsoleUrl: document.getElementById('uf-in-jevurl').value.trim() || 'https://console.typesafe.ai',
                };
                saveSettings(s);
                document.getElementById('uf-jev-note').textContent = s.jevBalanceNote || '-';
                document.getElementById('uf-jev-link').href = s.jevConsoleUrl;
                document.getElementById('uf-view-settings').style.display = 'none';
                document.getElementById('uf-view-main').style.display = 'block';
                fetchNanoGptUsage(s);
                if (panel.classList.contains('uf-open')) {
                    positionPanelNearFab(fab, panel);
                }
            });
        } catch (err) {
            console.error('[usage-float] buildUI error:', err);
        }
    }

    const start = () => setTimeout(buildUI, 500);
    if (typeof window.jQuery === 'function') {
        window.jQuery(start);
    } else if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', start);
    } else {
        start();
    }
})();
