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

    function renderBar(label, quota) {
        if (!quota) return '';
        const pctRaw = typeof quota.percentUsed === 'number' ? quota.percentUsed * 100 : 0;
        const pctClamped = Math.min(100, Math.max(0, pctRaw));
        const used = quota.used != null ? formatTokens(quota.used) : '-';
        const limit = quota.limit != null ? formatTokens(quota.limit) : '-';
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

        const url = settings.nanoMode === 'management'
            ? 'https://api.nano-gpt.com/api/management/v1/subscription/usage'
            : 'https://api.nano-gpt.com/api/subscription/v1/usage';

        try {
            const res = await fetch(url, {
                method: 'GET',
                headers: {
                    'Authorization': `Bearer ${settings.nanoKey}`, 'x-api-key': settings.nanoKey, }, }); if (!res.ok) throw new Error(`HTTP ${res.status}`);

            const data = await res.json();
            const limits = data.limits || {};
            const stateLabel = data.state || (data.active ? 'active' : 'inactive');

            let html = `<div class="uf-row"><span>구독 상태</span><strong>${stateLabel}</strong></div>`;
            if (limits.dailyInputTokens) html += renderBar('일간 입력 토큰', limits.dailyInputTokens);
            if (limits.weeklyInputTokens) html += renderBar('주간 입력 토큰', limits.weeklyInputTokens);
            if (limits.dailyImages) html += renderBar('일간 이미지', limits.dailyImages);
            if (limits.tokens) html += renderBar('전체 토큰 한도', limits.tokens);

            if (!limits.dailyInputTokens && !limits.weeklyInputTokens && !limits.dailyImages && !limits.tokens) {
                html += `<div class="uf-muted">표시할 구독 한도 정보가 없어.</div>`;
            }
            container.innerHTML = html;
        } catch (err) {
            container.innerHTML = `<div class="uf-muted" style="color:#ff8a8a;">조회 실패: ${err.message}</div>`;
        }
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
                    fab.style.left = `${left}px`; fab.style.top = `${top}px`;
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
                    <div class="uf-section" style="margin-bottom:0
