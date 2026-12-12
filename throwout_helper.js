/**
 * Run on ally members or members_troops. Read-only: never removes members.
 * Farming values are daily records, not today's totals; record dates may differ.
 */
(function () {
    'use strict';

    const units = {
        spear: 'Pikinier', sword: 'Miecznik', axe: 'Topornik', archer: 'Łucznik',
        spy: 'Zwiadowca', light: 'LK', marcher: 'ŁK', heavy: 'CK', ram: 'Taran',
        catapult: 'Katapulta', knight: 'Rycerz', snob: 'Szlachcic', militia: 'Milicja'
    };
    const buildings = {
        main: 'Ratusz', barracks: 'Koszary', stable: 'Stajnia', garage: 'Warsztat',
        church: 'Kościół', church_f: 'Pierwszy kościół', watchtower: 'Wieża',
        snob: 'Pałac', smith: 'Kuźnia', place: 'Plac', statue: 'Piedestał',
        market: 'Rynek', wood: 'Tartak', stone: 'Cegielnia', iron: 'Huta',
        farm: 'Zagroda', storage: 'Spichlerz', hide: 'Schowek', wall: 'Mur'
    };
    const text = element => element?.textContent.trim() || '';
    const iconName = image => (image?.getAttribute('src') || '').split('/').pop()
        .split(/[?#]/)[0].replace(/\.(?:png|webp)$/i, '');
    const activityDescriptions = {
        yellow: 'Żółta kropka — nieaktywny od 2+ dni',
        red: 'Czerwona kropka — nieaktywny od 7+ dni',
        vacation: 'Zastępstwo',
        banned: 'Zablokowany'
    };
    const number = value => {
        const normalized = String(value).trim().replace(/[.\s]/g, '');
        return /^\d+$/.test(normalized) ? Number(normalized) : null;
    };
    const bbText = value => String(value).replace(/\[/g, '(').replace(/\]/g, ')');
    const display = value => value === null || value === undefined ? 'brak danych' : String(value);
    const troopText = values => Object.entries(values).map(([key, value]) =>
        `${units[key] || key}: ${display(value)}`).join(', ') || 'brak danych';
    const totalTroops = player => {
        if (!player.villages.length || player.villages.length !== player.villageCount || player.villages.some(v =>
            !Object.keys(v.units).length || Object.values(v.units).some(n => n === null))) return null;
        return player.villages.reduce((sum, v) =>
            sum + Object.values(v.units).reduce((a, b) => a + b, 0), 0);
    };
    const recordText = record => record
        ? `${record.value} (${record.date || 'data nieznana'})` : 'brak danych';
    const recordBBCode = record => record
        ? `[b]${record.value}[/b]\n${bbText(record.date || 'data nieznana')}` : 'brak danych';
    const troopBBCode = values => {
        const entries = Object.entries(values);
        if (!entries.length) return 'brak danych';
        const rows = entries.filter(([, value]) => value !== 0).map(([key, value]) =>
            `[*][unit]${bbText(key)}[/unit][|]${value === null ? '?' : value}[/*]`);
        return rows.length ? `[table]\n${rows.join('\n')}\n[/table]` : '0';
    };

    function parseMembers(doc) {
        const result = new Map();
        for (const row of doc.querySelectorAll('#content_value tr')) {
            const link = row.cells[0]?.querySelector('a[href*="screen=info_player"]');
            if (!link) continue;
            const id = new URL(link.getAttribute('href'), 'https://example.invalid').searchParams.get('id');
            if (!id || !/^\d+$/.test(id)) continue;
            result.set(id, {
                id, name: text(link), points: number(text(row.cells[2])),
                villageCount: number(text(row.cells[4])), villages: [],
                loot: null, farmed: null, warnings: [],
                description: activityDescriptions[iconName(row.cells[0].querySelector('img[src*="/stat/"]'))] || ''
            });
        }
        return [...result.values()];
    }

    function parseVillages(doc, mode) {
        const table = [...doc.querySelectorAll('#ally_content table')].find(t =>
            [...t.rows].some(r => /\(\d{3}\|\d{3}\)/.test(text(r.cells[0]))));
        if (!table) return [];
        const columns = new Map();
        for (const row of table.rows) {
            if (/\(\d{3}\|\d{3}\)/.test(text(row.cells[0]))) break;
            [...row.cells].forEach((cell, index) => {
                const image = cell.querySelector('img');
                let icon = iconName(image).replace(/^unit_/, '');
                if (mode === 'members_buildings' && icon === 'church' &&
                    image?.getAttribute('title') === buildings.church_f) icon = 'church_f';
                const names = mode === 'members_troops' ? units : buildings;
                if (Object.hasOwn(names, icon)) columns.set(icon, index);
            });
        }
        if (!columns.size) throw new Error(`Nie rozpoznano kolumn: ${mode}.`);
        return [...table.rows].flatMap(row => {
            const coords = text(row.cells[0]).match(/\((\d{3}\|\d{3})\)/)?.[1];
            if (!coords) return [];
            const values = Object.fromEntries([...columns].map(([key, index]) =>
                [key, number(text(row.cells[index]))]));
            return [{
                coords, name: text(row.cells[0]), points: number(text(row.cells[1])),
                units: mode === 'members_troops' ? values : {},
                buildings: mode === 'members_buildings' ? values : {}
            }];
        });
    }

    function mergeVillages(player, villages, mode) {
        for (const village of villages) {
            let target = player.villages.find(v => v.coords === village.coords);
            if (!target) {
                target = { ...village, units: {}, buildings: {} };
                player.villages.push(target);
            }
            const key = mode === 'members_troops' ? 'units' : 'buildings';
            target[key] = village[key];
            if (mode === 'members_buildings') target.points = village.points;
        }
    }

    function parseRanking(doc) {
        const table = doc.querySelector('#in_a_day_ranking_table');
        if (!table) throw new Error('Nie znaleziono tabeli rekordów farmienia.');
        return [...table.rows].flatMap(row => {
            const cells = row.querySelectorAll('td');
            if (cells.length < 5) return [];
            const link = cells[1].querySelector('a[href*="info_player"]');
            if (!link) return [];
            const url = new URL(link.getAttribute('href'), 'https://example.invalid');
            const value = number(text(cells[3]));
            if (value === null) throw new Error(`Nieprawidłowy rekord: ${text(link)}.`);
            return [{
                id: url.searchParams.get('id'), name: text(link).replace(/\u00a0/g, ' '),
                value, date: text(cells[4])
            }];
        });
    }

    function makeBBCode(players) {
        const lines = [
            '[b]Wyrzuceni[/b]',
            'Farma i farmione wioski: rekordy dzienne; data pod wynikiem.',
            'Eko: tartak/cegielnia/huta. Wojska: pominięto zera; ? = brak danych.',
            '[table]',
            '[**]Gracz[||]Koordy[||]Wojska[||]Farma[||]Farmione\nwioski[||]Mur[||]Eko[||]Opis[/**]'
        ];
        for (const player of players) {
            const villages = player.villages.length ? player.villages : [null];
            for (const village of villages) {
                const cells = [
                    `[player]${bbText(player.name)}[/player]`,
                    village ? village.coords : 'brak danych',
                    village ? troopBBCode(village.units) : 'brak danych',
                    recordBBCode(player.loot), recordBBCode(player.farmed),
                    display(village?.buildings.wall),
                    ['wood', 'stone', 'iron'].map(key => display(village?.buildings[key])).join('/'),
                    bbText(player.description)
                ];
                lines.push(`[*]${cells.join('[|]')}[/*]`);
            }
        }
        lines.push('[/table]');
        return lines.join('\n');
    }

    // Expose pure parsers to Node's test runner without starting the game UI.
    if (typeof module !== 'undefined' && module.exports) {
        module.exports = { number, parseMembers, parseVillages, mergeVillages, parseRanking, makeBBCode, totalTroops };
        return;
    }

    const current = new URL(location.href);
    if (current.searchParams.get('screen') !== 'ally' ||
        !['members', 'members_troops'].includes(current.searchParams.get('mode'))) {
        UI.ErrorMessage('Uruchom skrypt na Plemię → Członkowie lub Wojska.');
        return;
    }
    const namespace = 'throwout-helper';
    globalThis.throwoutHelperController?.abort();
    const controller = new AbortController();
    globalThis.throwoutHelperController = controller;
    document.getElementById(namespace)?.remove();
    const root = document.createElement('div');
    root.id = namespace;
    root.innerHTML = `
        <style>
            #throwout-helper {position:fixed;inset:0;z-index:999999;background:#000b;display:flex;align-items:center;justify-content:center;color:#172033;font:13px Arial}
            #throwout-helper .panel {background:#fff;width:95vw;max-width:1400px;max-height:92vh;padding:16px;border-radius:10px;display:flex;flex-direction:column;gap:10px}
            #throwout-helper .scroll {overflow:auto;min-height:80px}
            #throwout-helper table {width:100%;border-collapse:collapse}
            #throwout-helper th,#throwout-helper td {padding:6px;border:1px solid #ccc;text-align:left;vertical-align:top}
            #throwout-helper th {background:#edf2ff}
            #throwout-helper input,#throwout-helper textarea {box-sizing:border-box;color:#172033;background:white;border:1px solid #aaa;padding:4px}
            #throwout-helper .tools {display:flex;gap:8px;flex-wrap:wrap;align-items:center}
            #throwout-helper textarea {width:100%;min-width:150px}
            #throwout-helper button {padding:6px 10px;cursor:pointer}
            #throwout-helper .output {width:100%;min-height:150px}
        </style>
        <section class="panel" role="dialog" aria-modal="true" aria-label="Wyrzuceni — pomocnik">
            <div class="tools"><h2>Wyrzuceni — pomocnik</h2><button data-action="close">Zamknij / anuluj</button></div>
            <div>Skrypt tylko zbiera dane. Nie wyrzuca graczy. Farma = rekord surowców; farmione wioski = rekord liczby wiosek w jednym dniu. Eko = tartak/cegielnia/huta. Opis możesz dowolnie edytować; status nieaktywności jest wpisywany automatycznie.</div>
            <div data-role="status" role="status">Gotowy do pobrania danych wszystkich członków.</div>
            <div class="tools"><button data-action="collect">Pobierz wszystkie dane</button>
                <button data-action="retry" disabled>Ponów brakujące dane</button></div>
            <div class="tools">
                <label>Szukaj <input data-role="search" type="search"></label>
                <label>Wojska maks. <input data-role="maxTroops" type="number" min="0" placeholder="bez limitu"></label>
                <label>Farma maks. <input data-role="maxLoot" type="number" min="0" placeholder="bez limitu"></label>
                <button data-action="select" disabled>Zaznacz widocznych</button>
                <button data-action="clear" disabled>Odznacz wszystkich</button>
                <span data-role="count">Wybrano: 0</span>
            </div>
            <div class="scroll"><table><thead><tr><th>Wybór</th><th>Gracz / punkty</th><th>Wojska</th><th>Farma</th><th>Farmione wioski</th><th>Wioski / budynki</th><th>Dodatkowy opis</th><th>Uwagi pobierania (nie w BBCode)</th></tr></thead><tbody></tbody></table></div>
            <div class="tools"><button data-action="generate" disabled>Generuj BBCode</button><button data-action="copy" disabled>Kopiuj BBCode</button></div>
            <textarea class="output" data-role="output" aria-label="BBCode" readonly hidden></textarea>
        </section>`;
    document.body.append(root);
    const control = role => root.querySelector(`[data-role="${role}"]`);
    const button = action => root.querySelector(`[data-action="${action}"]`);
    const selected = new Set();
    let players = [];
    let busy = false;
    let lastRequest = 0;
    let rankingComplete = false;
    const status = message => { control('status').textContent = message; };
    const report = error => { console.error('[throwout-helper]', error); };
    const urlFor = params => {
        const url = new URL('/game.php', location.origin);
        if (current.searchParams.has('village')) url.searchParams.set('village', current.searchParams.get('village'));
        for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
        return url;
    };
    async function request(url) {
        for (let attempt = 0; attempt < 3; attempt++) {
            await new Promise(resolve => setTimeout(resolve, Math.max(0, lastRequest + 250 - Date.now())));
            controller.signal.throwIfAborted();
            lastRequest = Date.now();
            const response = await fetch(url, { signal: controller.signal });
            if (response.status === 429 && attempt < 2) {
                await new Promise(resolve => setTimeout(resolve, 1500 * (attempt + 1)));
                continue;
            }
            if (!response.ok) throw new Error(`HTTP ${response.status}: ${url.searchParams.get('mode')}`);
            const final = new URL(response.url);
            for (const key of ['screen', 'mode', 'player_id']) {
                if (url.searchParams.has(key) && final.searchParams.get(key) !== url.searchParams.get(key)) {
                    throw new Error('Przekierowanie — sprawdź sesję i dostęp do danych.');
                }
            }
            const doc = new DOMParser().parseFromString(await response.text(), 'text/html');
            if (!doc.querySelector('#content_value')) throw new Error('Brak strony gry — sprawdź sesję.');
            return doc;
        }
    }
    async function paged(params, parse, consume) {
        const queue = [urlFor(params)];
        const visited = new Set();
        while (queue.length) {
            const url = queue.shift();
            if (visited.has(url.href)) continue;
            if (visited.size >= 200) throw new Error('Przekroczono limit stron (200); dane niepełne.');
            visited.add(url.href);
            const doc = await request(url);
            consume(parse(doc));
            for (const link of doc.querySelectorAll('#content_value a[href]')) {
                const next = new URL(link.getAttribute('href'), location.origin);
                if (next.origin !== location.origin || !next.searchParams.has('page')) continue;
                if (['screen', 'mode', 'player_id'].some(key =>
                    next.searchParams.get(key) !== url.searchParams.get(key))) continue;
                if (!visited.has(next.href)) queue.push(next);
            }
        }
    }
    async function collectRanking() {
        for (const [type, key] of [['loot_res', 'loot'], ['loot_vil', 'farmed']]) {
            let ended = false;
            for (let pageIndex = 0; pageIndex < 200; pageIndex++) {
                status(`Rekordy ${type}: strona ${pageIndex + 1}/200`);
                const rows = parseRanking(await request(urlFor({
                    screen: 'ranking', mode: 'in_a_day', type, offset: pageIndex * 25
                })));
                for (const record of rows) {
                    const player = record.id ? players.find(p => p.id === record.id) :
                        players.find(p => p.name.replace(/\u00a0/g, ' ') === record.name);
                    if (player) player[key] = { value: record.value, date: record.date };
                }
                if (!rows.length || players.every(p => p[key] !== null)) {
                    ended = true;
                    break;
                }
            }
            if (!ended) status(`Limit 5000 rekordów ${type}; brakujące wartości pozostają nieznane.`);
        }
        rankingComplete = true;
    }
    function invalidateOutput() {
        control('output').value = '';
        control('output').hidden = true;
        button('copy').disabled = true;
        control('count').textContent = `Wybrano: ${selected.size}`;
    }
    function render() {
        const body = root.querySelector('tbody');
        body.replaceChildren();
        for (const player of players) {
            const row = body.insertRow();
            row.dataset.playerId = player.id;
            const checkbox = document.createElement('input');
            checkbox.type = 'checkbox';
            checkbox.checked = selected.has(player.id);
            checkbox.setAttribute('aria-label', `Wybierz ${player.name}`);
            checkbox.onchange = () => {
                if (checkbox.checked) selected.add(player.id); else selected.delete(player.id);
                invalidateOutput();
            };
            row.insertCell().append(checkbox);
            row.insertCell().textContent = `${player.name} (${display(player.points)} P.)`;
            row.insertCell().textContent = display(totalTroops(player));
            row.insertCell().textContent = recordText(player.loot);
            row.insertCell().textContent = recordText(player.farmed);
            const detail = document.createElement('details');
            const summary = document.createElement('summary');
            summary.textContent = `${player.villages.length}/${display(player.villageCount)} wiosek — szczegóły`;
            detail.append(summary);
            for (const village of player.villages) {
                const info = document.createElement('p');
                info.textContent = `${village.name}: ${troopText(village.units)}; ` +
                    (Object.entries(village.buildings).map(([key, value]) =>
                        `${buildings[key] || key}: ${display(value)}`).join(', ') || 'budynki: brak danych');
                detail.append(info);
            }
            row.insertCell().append(detail);
            const description = document.createElement('textarea');
            description.value = player.description;
            description.placeholder = 'Wpisz własne uwagi o graczu';
            description.setAttribute('aria-label', `Opis: ${player.name}`);
            description.oninput = () => { player.description = description.value; invalidateOutput(); };
            const warning = document.createElement('div');
            warning.textContent = player.warnings.join('; ');
            row.insertCell().append(description);
            row.insertCell().append(warning);
        }
        filter();
    }
    function filter() {
        const search = control('search').value.toLocaleLowerCase();
        const limits = [['maxTroops', totalTroops], ['maxLoot', p => p.loot?.value ?? null]];
        for (const row of root.querySelectorAll('tbody tr')) {
            const player = players.find(p => p.id === row.dataset.playerId);
            row.hidden = !player.name.toLocaleLowerCase().includes(search) ||
                limits.some(([role, getValue]) => {
                    const input = control(role);
                    if (!input.value) return false;
                    const value = getValue(player);
                    return !input.validity.valid || value === null || value > Number(input.value);
                });
        }
    }
    async function collect(retry) {
        if (busy) return;
        busy = true;
        for (const action of ['collect', 'retry', 'select', 'clear', 'generate']) button(action).disabled = true;
        invalidateOutput();
        try {
            if (!retry || !players.length) {
                const members = new Map();
                status('Pobieranie listy członków...');
                await paged({ screen: 'ally', mode: 'members' }, parseMembers,
                    rows => rows.forEach(p => members.set(p.id, p)));
                players = [...members.values()];
                selected.clear();
                rankingComplete = false;
                if (!players.length) throw new Error('Nie znaleziono członków plemienia.');
            }
            for (const [index, player] of players.entries()) {
                player.warnings = [];
                for (const mode of ['members_troops', 'members_buildings']) {
                    const key = mode === 'members_troops' ? 'units' : 'buildings';
                    if (player.villageCount === 0) continue;
                    if (retry && player.villages.length === player.villageCount &&
                        player.villages.every(v => Object.keys(v[key]).length)) continue;
                    status(`${index + 1}/${players.length}: ${player.name} — ${mode}`);
                    try {
                        await paged({ screen: 'ally', mode, player_id: player.id },
                            doc => parseVillages(doc, mode), rows => mergeVillages(player, rows, mode));
                        const count = player.villages.filter(v => Object.keys(v[key]).length).length;
                        if (!count || count !== player.villageCount) {
                            throw new Error(`${key === 'units' ? 'Wojska' : 'Budynki'}: niepełne dane (${count}/${display(player.villageCount)}), możliwy brak udostępniania.`);
                        }
                    } catch (error) {
                        if (controller.signal.aborted) throw error;
                        report(error);
                        player.warnings.push(`${mode}: ${error.message}`);
                    }
                }
            }
            if (!rankingComplete) {
                try {
                    await collectRanking();
                } catch (error) {
                    if (controller.signal.aborted) throw error;
                    report(error);
                    players.forEach(p => p.warnings.push(`Rekordy farmienia: ${error.message}`));
                }
            }
            render();
            const incomplete = players.filter(p => p.warnings.length || !p.loot || !p.farmed).length;
            status(`Pobrano ${players.length} graczy. Niepełne dane: ${incomplete}. Brak rekordu oznacza brak danych (przeszukano maks. 5000 wpisów), nie zero. Wybierz graczy.`);
        } catch (error) {
            if (!controller.signal.aborted) {
                report(error);
                status(`Błąd: ${error.message}`);
            }
        } finally {
            busy = false;
            button('collect').disabled = false;
            for (const action of ['retry', 'select', 'clear', 'generate']) button(action).disabled = !players.length;
            control('count').textContent = `Wybrano: ${selected.size}`;
        }
    }
    button('close').onclick = () => { controller.abort(); root.remove(); };
    button('collect').onclick = () => collect(false);
    button('retry').onclick = () => collect(true);
    for (const role of ['search', 'maxTroops', 'maxLoot']) control(role).oninput = filter;
    button('select').onclick = () => {
        for (const row of root.querySelectorAll('tbody tr')) {
            if (!row.hidden) {
                selected.add(row.dataset.playerId);
                row.querySelector('input').checked = true;
            }
        }
        invalidateOutput();
    };
    button('clear').onclick = () => {
        selected.clear();
        root.querySelectorAll('tbody input').forEach(input => { input.checked = false; });
        invalidateOutput();
    };
    button('generate').onclick = () => {
        if (!selected.size) { status('Najpierw zaznacz graczy.'); return; }
        control('output').value = makeBBCode(players.filter(p => selected.has(p.id)));
        control('output').hidden = false;
        button('copy').disabled = false;
    };
    button('copy').onclick = async () => {
        try {
            await navigator.clipboard.writeText(control('output').value);
            status('Skopiowano BBCode.');
        } catch (error) {
            report(error);
            control('output').focus();
            control('output').select();
            status('Nie można użyć schowka. Zaznaczono BBCode — skopiuj Ctrl+C.');
        }
    };
})();
