const { test } = require('node:test');
const assert = require('node:assert/strict');
const { parseVillages, parseMembers, makeBBCode } = require('./throwout_helper.js');

const image = (src, title = '') => ({
    getAttribute: name => ({ src, title })[name] || null
});
const cell = (textContent, img = null) => ({
    textContent,
    querySelector: selector => selector === 'img' ? img : null
});
const villageDoc = (extension, mode) => {
    const keys = mode === 'members_troops' ? ['spear', 'axe'] :
        ['wood', 'stone', 'iron', 'wall', 'church', 'church'];
    const header = {
        cells: [
            cell('Wioska'), cell('P.'),
            ...keys.map((key, index) => cell('', image(
                `/graphic/${mode === 'members_troops' ? `unit/unit_${key}` : `buildings/${key}`}.${extension}?v=1`,
                index === 5 ? 'Pierwszy kościół' : ''
            )))
        ]
    };
    const row = {
        cells: [cell('Wioska (422|453) K44'), cell('2.040'),
            ...(mode === 'members_troops' ? ['20', '?'] : ['21', '20', '19', '15', '0', '1']).map(value => cell(value))]
    };
    return { querySelectorAll: () => [{ rows: [header, row] }] };
};

test('PNG and WebP building icons read wall, economy and separate church columns', () => {
    for (const extension of ['png', 'webp']) {
        const [village] = parseVillages(villageDoc(extension, 'members_buildings'), 'members_buildings');
        assert.equal(village.coords, '422|453');
        assert.equal(village.points, 2040);
        assert.deepEqual(village.buildings, {
            wood: 21, stone: 20, iron: 19, wall: 15, church: 0, church_f: 1
        });
    }
});

test('WebP troop icons preserve unknown troop counts instead of ignoring columns', () => {
    const [village] = parseVillages(villageDoc('webp', 'members_troops'), 'members_troops');
    assert.deepEqual(village.units, { spear: 20, axe: null });
});

test('activity status prefills editable descriptions and ignores permission dots', () => {
    for (const [color, expected] of [
        ['yellow', 'Żółta kropka — nieaktywny od 2+ dni'],
        ['red', 'Czerwona kropka — nieaktywny od 7+ dni'],
        ['green', ''], ['vacation', 'Zastępstwo'], ['banned', 'Zablokowany'], ['', '']
    ]) {
        const link = {
            textContent: 'Gracz',
            getAttribute: () => '/game.php?screen=info_player&id=123'
        };
        const firstCell = {
            querySelector: selector => selector.startsWith('a[') ? link :
                color ? image(`/graphic/stat/${color}.webp`) : null
        };
        const doc = { querySelectorAll: () => [{
            cells: [firstCell, cell('1'), cell('100'), cell('1'), cell('1')]
        }] };
        const [player] = parseMembers(doc);
        assert.equal(player.description, expected);
    }
});

test('forum description contains manual text only, never collection errors', () => {
    const player = {
        name: 'Gracz', description: 'Własna uwaga [test]',
        warnings: ['members_buildings: HTTP 403'], villages: [],
        loot: null, farmed: null
    };
    const output = makeBBCode([player]);
    assert.match(output, /Własna uwaga \(test\)/);
    assert.doesNotMatch(output, /HTTP 403|members_buildings/);
    player.description = '';
    assert.match(makeBBCode([player]), /\[\|\]\[\/\*\]/);
});

test('compact forum rows use unit icons without zero counts or expanded village names', () => {
    const player = {
        name: 'Elomordo123', description: 'Własny opis', warnings: [],
        loot: { value: 11200, date: '07.12.2026' },
        farmed: { value: 12, date: '05.12.2026' },
        villages: [{
            name: 'Wioska Elomordo123 (414|485) K44', coords: '414|485',
            units: { spear: 9, sword: 0, axe: 0, spy: null, light: 0 },
            buildings: { wall: 0, wood: 19, stone: 19, iron: 20 }
        }]
    };
    const output = makeBBCode([player]);
    assert.match(output, /\[table\]\n\[\*\]\[unit\]spear\[\/unit\]\[\|\]9\[\/\*\]\n\[\*\]\[unit\]spy\[\/unit\]\[\|\]\?\[\/\*\]\n\[\/table\]/);
    assert.doesNotMatch(output, /\[unit\]sword|Pikinier|Miecznik|Wioska Elomordo|\[coord\]/);
    assert.match(output, /\[\|\]414\|485\[\|\]/);
    assert.match(output, /\[b\]11200\[\/b\]\n07\.12\.2026/);
    assert.match(output, /\[b\]12\[\/b\]\n05\.12\.2026/);
    assert.match(output, /\[\|\]0\[\|\]19\/19\/20\[\|\]Własny opis/);
    const outerRow = output.slice(output.indexOf('[*]'), output.lastIndexOf('[/*]'))
        .replace(/\[table\][\s\S]*?\[\/table\]/g, 'troop subtable');
    assert.equal(outerRow.split('[|]').length, 8);

    player.villages[0].units = { spear: 0, sword: 0 };
    assert.match(makeBBCode([player]), /\[\|\]414\|485\[\|\]0\[\|\]/);
    player.villages[0].units = {};
    assert.match(makeBBCode([player]), /\[\|\]414\|485\[\|\]brak danych\[\|\]/);
});
