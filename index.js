(() => {
    const STORAGE_KEY = 'uf_settings_v1';
    const POS_KEY = 'uf_fab_pos_v1';
    const JEV_STATS_KEY = 'uf_jev_stats_v1';

    function loadSettings() {
        try {
            return JSON.parse(localStorage.getItem(STORAGE_KEY)) || {
                nanoKey: '',
                nanoMode: 'management', // 'management' (Usage only 토큰 추천) | 'inference' (일반 API 키)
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
        localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
    }

    function loadJevStats() {
        try {
            return JSON.parse(localStorage.getItem(JEV_STATS_KEY)) || {
                calls: 0,
                inputTokens: 0,
                outputTokens: 0,
                estimatedCost: 0,
                lastReset: Date.now(),
            };
        } catch {
            return {
                calls: 0,
                inputTokens: 0,
                outputTokens: 0,
                estimatedCost: 0,
                lastReset: Date.now(),
            };
        }
    }

    function saveJevStats(stats) {
        localStorage.setItem(JEV_STATS_KEY, JSON.stringify(stats));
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

    function updateJevUI() {
        const el = document.getElementById('uf-jev-auto-stats');
        if (!el) return;
        const st = loadJevStats();
        el.innerHTML = `
            <div class="uf-row"><span>감지된 호출 수</span><strong>${st.calls}회</strong></div>
            <div class="uf-row"><span>누적 입력 토큰</span><strong>${formatTokens(st.inputTokens)}</strong></div>
            <div class="uf-row"><span>예상 비용 (입력 기준)</span><strong>$${st.estimatedCost.toFixed(5)}</strong></div>
        `;
    }

    // 모든 확장의 TypeSafe(Jev) fetch 호출 자동 감지
    function installJevInterceptor() {
        if (window.__ufJevIntercepted) return;
        window.__ufJevIntercepted = true;
        const origFetch = window.fetch.bind(window);

        window.fetch = async function (...args) {
            const url = typeof args[0] === 'string' ? args[0] : (args[0]?.url || '');
            const isJev = url.includes('typesafe.ai') || url.includes('systemone');
            const reqBody = typeof args[1]?.body === 'string' ? args[1].body : '';

            const res = await origFetch(...args);

            if (isJev && res.ok) {
                try {
                    const cloned = res.clone();
                    const data = await cloned.json().catch(() => null);
                    const stats = loadJevStats();
                    stats.calls += 1;

                    // 응답에 공식 usage 필드가 있으면 그 값을 우선 사용, 없으면 글자 수로 추정 (약 4자 = 1토큰)
                    const inTok = data?.usage?.prompt_tokens ?? data?.usage?.input_tokens ?? Math.ceil(reqBody.length / 4);
                    const outTok = data?.usage?.completion_tokens ?? data?.usage?.output_tokens ?? 0;

                    stats.inputTokens += inTok;
                    stats.outputTokens += outTok;
                    // TypeSafe(Jev) 단가: $0.042 / 1M 입력 토큰 기준
                    stats.estimatedCost += (inTok / 1_000_000) * 0.042;
                    saveJevStats(stats);
                    updateJevUI();
                } catch {}
            }
            return res;
        };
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

        const targetUrl = settings.nanoMode === 'management'
            ? 'https://nano-gpt.com/api/management/v1/subscription/usage'
            : 'https://nano-gpt.com/api/subscription/v1/usage';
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
            if (data
