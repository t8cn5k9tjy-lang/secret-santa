/**
 * Тайный Санта v2: Telegram-бот + мини-приложение. Сервер на Google Apps Script, данные в Google Таблице.
 * Secret Santa v2: Telegram bot + Mini App. Server on Google Apps Script, data in Google Sheets.
 *
 * Настройки скрипта (Project Settings > Script properties):
 *   BOT_TOKEN    — токен от @BotFather (обязательно)
 *   ADMIN_ID     — Telegram ID организатора (узнать: написать боту /myid)
 *   WEBAPP_URL   — адрес этого скрипта после «Развернуть» (оканчивается на /exec)
 *   MINIAPP_URL  — адрес страницы мини-приложения на GitHub Pages (https://…github.io/…/)
 *   DEFAULT_PLACE — место по умолчанию для новой игры (необязательно)
 *   VND_PER_USD, RUB_PER_10000_VND — курсы (необязательно, по умолчанию ниже)
 *
 * После вставки кода: Развернуть > Новое развёртывание > Веб-приложение, доступ «Все»,
 * затем запустить функцию setup().
 */

// ===== Настройки по умолчанию / Defaults =====
var TZ_OFFSET = '+07:00';                 // время Вьетнама
var DEFAULT_GAME = {
  date: '2027-01-01T00:00',               // 1 января 2027, 00:00 по Вьетнаму
  place: '',                              // место задаётся свойством DEFAULT_PLACE
  budget: 500000                          // донги
};
var DEFAULT_RATES = { VND_PER_USD: 26200, RUB_PER_10000_VND: 32.22 }; // 15 и 11 декабря 2026
// Круглые суммы для подписи бюджета, выбранные организатором (курс не пересчитывается).
// Для другой суммы в донгах подпись считается по курсам выше.
var FIXED_EQUIV = { 500000: { usd: 20, rub: 2000 } };
var MIN_PLAYERS = 3;
var MAX_NAME = 60;
var MAX_TEXT = 1000;
var MAX_TITLE = 80;
var CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
var AUTH_MAX_AGE = 7 * 24 * 3600;         // сколько секунд действует вход из мини-приложения

// ===== Листы таблицы / Sheets =====
var SH = {
  games:   { name: 'Игры', head: ['Код', 'Название', 'Дата вручения', 'Место', 'Бюджет (VND)', 'Описание', 'Статус', 'Исключения включены', 'Создана'] },
  players: { name: 'Участники', head: ['Код игры', 'Telegram ID', 'Имя в игре', 'Username', 'Имя в Telegram', 'Что подарить', 'Что не дарить', 'Подарок получен', 'Просит раскрыть Санту', 'Дата вступления'] },
  pairs:   { name: 'Пары', head: ['Код игры', 'Санта (ID)', 'Санта', 'Подопечный (ID)', 'Подопечный', 'Санта раскрыт'] },
  excl:    { name: 'Исключения', head: ['Код игры', 'Telegram ID 1', 'Telegram ID 2'] },
  msgs:    { name: 'Сообщения', head: ['Код игры', 'От (ID)', 'Кому (ID)', 'Кто пишет', 'Тип', 'Текст', 'Время'] },
  users:   { name: 'Пользователи', head: ['Telegram ID', 'Язык', 'Шаг', 'Данные'] }
};

// ===== Тексты бота / Bot texts =====
var TEXTS = {
  ru: {
    hello: '🎅 Привет! Это бот Тайного Санты. Игры, анкета и переписка — в приложении, кнопка ниже.',
    helloGame: '🎅 Тебя позвали в игру «{title}».\n\n<b>Когда:</b> {date}\n<b>Где:</b> {place}\n<b>Бюджет:</b> {budget}\n\nОткрой приложение и заполни анкету.',
    noGame: 'Игру с таким кодом не нашёл. Проверь ссылку у организатора.',
    openApp: '🎁 Открыть приложение',
    openGame: '🎁 Открыть игру',
    myId: 'Твой Telegram ID: <code>{id}</code>',
    chooseLang: 'Выбери язык / Choose your language',
    langSet: 'Язык: русский.',
    hint: 'Всё самое важное — в приложении. Чтобы отправить фото тому, кому ты даришь, или тому, кто тебе дарит, нажми «Ответить» под сообщением или выбери это в приложении.',
    notConfigured: 'Приложение ещё не настроено: организатор не указал MINIAPP_URL.',
    newPlayer: '👤 В игру «{title}» вступил(а) {name}. Всего: {count}.',
    lateJoin: '⚠️ {name} вступил(а) в игру «{title}» после жеребьёвки. Чтобы он(а) тоже дарил(а) и получил(а) подарок, перемешай пары заново.',
    playerLeft: '👋 {name} вышел(вышла) из игры «{title}».',
    afterDrawChange: '⚠️ Состав игры «{title}» изменился после жеребьёвки. Перемешай пары заново в приложении.',
    drawPrefix: '🎁 Жеребьёвка в игре «{title}» прошла! Это секрет, никому не говори.\n\n',
    redrawPrefix: '🔄 Организатор перемешал пары в игре «{title}». Прошлая пара больше не действует, вот новая.\n\n',
    target: 'Ты даришь подарок: <b>{name}</b>\nTelegram: {tg}\n\n<b>Что подарить:</b> {wish}\n<b>Что не дарить:</b> {nogift}\n\n<b>Бюджет:</b> {budget}\n<b>Когда:</b> {date}\n<b>Где:</b> {place}',
    wishUpdated: '✏️ Тот, кому ты даришь в игре «{title}», обновил анкету.\n\n',
    fromSanta: '✉️ Сообщение от того, кто тебе дарит (игра «{title}»):',
    fromRecipient: '✉️ Сообщение от того, кому ты даришь: {name} (игра «{title}»):',
    replyBtn: '↩️ Ответить',
    askToRecipient: 'Напиши сообщение или пришли фото для того, кому ты даришь, я передам анонимно. Отменить: /cancel',
    askToSanta: 'Напиши сообщение или пришли фото для того, кто тебе дарит. Отменить: /cancel',
    relayed: '✅ Передал.',
    moreBtn: '✍️ Написать ещё',
    relayFailed: 'Не получилось доставить: человек, возможно, остановил бота.',
    textOrPhoto: 'Можно отправить только текст или фото.',
    cancelled: 'Отменено.',
    cancelBtn: 'Отмена',
    noPair: 'Пары для этой игры сейчас нет. Возможно, организатор перемешивает их заново.',
    broadcast: '📣 Сообщение от организатора (игра «{title}»):\n\n{text}',
    giftReceived: '🎉 Тот, кому ты даришь в игре «{title}», отметил, что получил подарок. Спасибо!',
    giftMissingSanta: '❗ Тот, кому ты даришь в игре «{title}», пишет, что не получил подарок. Проверь, пожалуйста, и напиши ему через бота.',
    giftMissingAdmin: '❗ {name} в игре «{title}» не получил(а) подарок. Если вопрос не решится, можно в приложении сообщить, кто ему(ей) дарит.',
    revealed: '🎁 Организатор сообщил, кто тебе дарит в игре «{title}»: <b>{name}</b>\nTelegram: {tg}',
    revealedSanta: 'Организатор сообщил тому, кому ты даришь в игре «{title}», что подарок от тебя.',
    removed: 'Организатор убрал тебя из игры «{title}».',
    help: 'Команды:\n/start — открыть приложение\n/lang — сменить язык\n/myid — узнать свой Telegram ID\n/cancel — отменить ввод'
  },
  en: {
    hello: '🎅 Hi! This is the Secret Santa bot. Games, your profile and messages are in the app, button below.',
    helloGame: '🎅 You are invited to the game "{title}".\n\n<b>When:</b> {date}\n<b>Where:</b> {place}\n<b>Budget:</b> {budget}\n\nOpen the app and fill in your profile.',
    noGame: "I couldn't find a game with this code. Check the link with the organizer.",
    openApp: '🎁 Open the app',
    openGame: '🎁 Open the game',
    myId: 'Your Telegram ID: <code>{id}</code>',
    chooseLang: 'Выбери язык / Choose your language',
    langSet: 'Language: English.',
    hint: 'Everything important is in the app. To send a photo to the person you give to, or to the person giving to you, press «Reply» under a message or choose it in the app.',
    notConfigured: "The app isn't set up yet: the organizer hasn't set MINIAPP_URL.",
    newPlayer: '👤 {name} joined "{title}". Total: {count}.',
    lateJoin: '⚠️ {name} joined «{title}» after the draw. Run the draw again so they can give and get a gift too.',
    playerLeft: '👋 {name} left "{title}".',
    afterDrawChange: '⚠️ The players in "{title}" changed after the draw. Run the draw again in the app.',
    drawPrefix: '🎁 The draw for "{title}" is done! Keep it secret.\n\n',
    redrawPrefix: '🔄 The organizer reshuffled the pairs in «{title}». Your previous pair no longer applies, here is the new one.\n\n',
    target: "You are giving a gift to: <b>{name}</b>\nTelegram: {tg}\n\n<b>Gift ideas:</b> {wish}\n<b>Please don't give:</b> {nogift}\n\n<b>Budget:</b> {budget}\n<b>When:</b> {date}\n<b>Where:</b> {place}",
    wishUpdated: '✏️ The person you give to in «{title}» updated their profile.\n\n',
    fromSanta: '✉️ Message from the person giving to you («{title}»):',
    fromRecipient: '✉️ Message from the person you give to: {name} («{title}»):',
    replyBtn: '↩️ Reply',
    askToRecipient: "Write a message or send a photo for the person you give to, I'll pass it on anonymously. Cancel: /cancel",
    askToSanta: 'Write a message or send a photo for the person giving to you. Cancel: /cancel',
    relayed: '✅ Sent.',
    moreBtn: '✍️ Write more',
    relayFailed: "Couldn't deliver it: the person may have stopped the bot.",
    textOrPhoto: 'Only text or photos can be sent.',
    cancelled: 'Cancelled.',
    cancelBtn: 'Cancel',
    noPair: "There's no pair for this game right now. The organizer may be reshuffling.",
    broadcast: '📣 Message from the organizer ("{title}"):\n\n{text}',
    giftReceived: '🎉 The person you give to in «{title}» marked the gift as received. Thank you!',
    giftMissingSanta: '❗ The person you give to in «{title}» says they did not get a gift. Please check and message them through the bot.',
    giftMissingAdmin: '❗ {name} in «{title}» did not get a gift. If it is not sorted out, you can tell them in the app who is giving to them.',
    revealed: '🎁 The organizer told you who is giving to you in «{title}»: <b>{name}</b>\nTelegram: {tg}',
    revealedSanta: 'The organizer told the person you give to in «{title}» that the gift is from you.',
    removed: 'The organizer removed you from "{title}".',
    help: 'Commands:\n/start — open the app\n/lang — change language\n/myid — show your Telegram ID\n/cancel — cancel input'
  }
};

function t_(lang, key, vars) {
  var dict = TEXTS[lang] || TEXTS.ru;
  var s = dict[key];
  if (s === undefined) s = TEXTS.ru[key] || key;
  vars = vars || {};
  return s.replace(/\{(\w+)\}/g, function (m, k) { return vars[k] !== undefined ? String(vars[k]) : m; });
}

function esc_(s) {
  return String(s === undefined || s === null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// ===== Чистая логика (проверяется тестами) / Pure logic =====

/**
 * Жеребьёвка: один круг, каждый дарит следующему. Никто не дарит себе, при 3+ людях нет взаимных пар.
 * forbidden — объект {"a|b": true}: эти двое не дарят друг другу (в обе стороны).
 * Возвращает [{santa, recipient}] или null, если с такими исключениями пары не складываются.
 */
function makePairs_(ids, forbidden, rand, tries) {
  rand = rand || Math.random;
  forbidden = forbidden || {};
  tries = tries || 3000;
  var n = ids.length;
  if (n < 2) return null;
  for (var t = 0; t < tries; t++) {
    var a = ids.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(rand() * (i + 1));
      var tmp = a[i]; a[i] = a[j]; a[j] = tmp;
    }
    var ok = true;
    for (var k = 0; k < n && ok; k++) {
      var x = String(a[k]), y = String(a[(k + 1) % n]);
      if (forbidden[x + '|' + y] || forbidden[y + '|' + x]) ok = false;
    }
    if (!ok) continue;
    var pairs = [];
    for (var m = 0; m < n; m++) pairs.push({ santa: String(a[m]), recipient: String(a[(m + 1) % n]) });
    return pairs;
  }
  return null;
}

function forbiddenMap_(exclusions) {
  var f = {};
  exclusions.forEach(function (e) { f[e.a + '|' + e.b] = true; f[e.b + '|' + e.a] = true; });
  return f;
}

/** Бюджет: «500 000 ₫ ≈ $20 ≈ 2 000 ₽». */
function formatBudget_(vnd, rates) {
  vnd = Number(vnd) || 0;
  var fixed = FIXED_EQUIV[vnd];
  if (fixed) return groupNum_(vnd) + ' ₫ ≈ $' + groupNum_(fixed.usd) + ' ≈ ' + groupNum_(fixed.rub) + ' ₽';
  rates = rates || rates_();
  var usd = Math.round(vnd / rates.VND_PER_USD);
  var rub = Math.round(vnd / 10000 * rates.RUB_PER_10000_VND / 100) * 100;
  return groupNum_(vnd) + ' ₫ ≈ $' + groupNum_(usd) + ' ≈ ' + groupNum_(rub) + ' ₽';
}

function groupNum_(n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' '); }

/** '2027-01-01T00:00' → '01.01.2027 00:00' (время Вьетнама). */
function formatDate_(s) {
  var m = String(s).match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  return m ? m[3] + '.' + m[2] + '.' + m[1] + ' ' + m[4] + ':' + m[5] : String(s);
}

function eventTime_(s) { return Date.parse(String(s).slice(0, 16) + ':00' + TZ_OFFSET); }

/** Ссылка на профиль: @username или имя с переходом по ID. */
function tgLink_(p) {
  if (p.username) return '<a href="https://t.me/' + esc_(p.username) + '">@' + esc_(p.username) + '</a>';
  return '<a href="tg://user?id=' + esc_(p.id) + '">' + esc_(p.tgName || p.name) + '</a>';
}

function parseQuery_(s) {
  var out = {};
  String(s || '').split('&').forEach(function (part) {
    if (!part) return;
    var i = part.indexOf('=');
    var k = i < 0 ? part : part.slice(0, i);
    var v = i < 0 ? '' : part.slice(i + 1);
    out[decodeURIComponent(k)] = decodeURIComponent(v.replace(/\+/g, '%20'));
  });
  return out;
}

function toHex_(bytes) {
  return bytes.map(function (b) { return ('0' + ((b + 256) % 256).toString(16)).slice(-2); }).join('');
}

function bytes_(s) { return Utilities.newBlob(String(s)).getBytes(); }

/** Проверка подписи initData от Telegram. Возвращает пользователя или null. */
function verifyInitData_(initData, token, nowSec) {
  if (!initData || !token) return null;
  var q = parseQuery_(initData);
  var hash = q.hash;
  if (!hash) return null;
  var keys = Object.keys(q).filter(function (k) { return k !== 'hash'; }).sort();
  var dcs = keys.map(function (k) { return k + '=' + q[k]; }).join('\n');
  var secret = Utilities.computeHmacSha256Signature(bytes_(token), bytes_('WebAppData'));
  var check = toHex_(Utilities.computeHmacSha256Signature(bytes_(dcs), secret));
  if (check !== String(hash).toLowerCase()) return null;
  var age = (nowSec || Math.floor(Date.now() / 1000)) - Number(q.auth_date || 0);
  if (!(age >= -300 && age <= AUTH_MAX_AGE)) return null;
  var user;
  try { user = JSON.parse(q.user); } catch (e) { return null; }
  if (!user || !user.id) return null;
  user.start_param = q.start_param || '';
  return user;
}

function newCode_(existing, rand) {
  rand = rand || Math.random;
  for (;;) {
    var c = '';
    for (var i = 0; i < 6; i++) c += CODE_CHARS.charAt(Math.floor(rand() * CODE_CHARS.length));
    if (!existing[c]) return c;
  }
}

function parseCommand_(text) {
  var m = String(text).trim().match(/^\/([A-Za-z_]+)(?:@\w+)?(?:\s+([\s\S]*))?$/);
  if (!m) return null;
  return { cmd: m[1].toLowerCase(), arg: (m[2] || '').trim() };
}

function clip_(s, max) { return String(s === undefined || s === null ? '' : s).trim().slice(0, max); }

// ===== Таблица / Spreadsheet =====

function ss_() { return SpreadsheetApp.getActiveSpreadsheet(); }

function sheet_(def) {
  var s = ss_().getSheetByName(def.name);
  if (!s) {
    s = ss_().insertSheet(def.name);
    s.getRange(1, 1, 1, def.head.length).setValues([def.head]);
    s.setFrozenRows(1);
  }
  return s;
}

function readRows_(def) {
  var s = sheet_(def);
  var last = s.getLastRow();
  if (last < 2) return [];
  return s.getRange(2, 1, last - 1, def.head.length).getValues()
    .filter(function (r) { return String(r[0]) !== ''; });
}

/** Новый лист вмещает 1000 строк: добавить место, если его не хватает. */
function ensureRows_(s, need) {
  var max = s.getMaxRows();
  if (need > max) s.insertRowsAfter(max, need - max + 500);
}

function writeRows_(def, rows) {
  var s = sheet_(def);
  ensureRows_(s, rows.length + 1);
  var last = s.getLastRow();
  if (last >= 2) s.getRange(2, 1, last - 1, def.head.length).clearContent();
  if (rows.length) s.getRange(2, 1, rows.length, def.head.length).setValues(rows);
}

function appendRow_(def, row) {
  var s = sheet_(def);
  ensureRows_(s, s.getLastRow() + 1);
  s.getRange(s.getLastRow() + 1, 1, 1, def.head.length).setValues([row]);
}

/** Текст всегда сохраняется как текст (без формул и авто-дат). */
function txt_(v) { return "'" + String(v === undefined || v === null ? '' : v); }
function bool_(v) { return v === true || String(v).toUpperCase() === 'TRUE' || String(v) === '1'; }

function getGames_() {
  return readRows_(SH.games).map(function (r) {
    return { code: String(r[0]), title: String(r[1]), date: String(r[2]), place: String(r[3]),
             budget: Number(r[4]) || 0, description: String(r[5]), status: String(r[6]) || 'open',
             exclusionsOn: bool_(r[7]), created: r[8] };
  });
}
function saveGames_(games) {
  writeRows_(SH.games, games.map(function (g) {
    return [txt_(g.code), txt_(g.title), txt_(g.date), txt_(g.place), Number(g.budget) || 0,
            txt_(g.description), txt_(g.status), g.exclusionsOn ? 'TRUE' : 'FALSE', g.created || new Date()];
  }));
}
function findGame_(code) {
  code = String(code || '').toUpperCase().trim();
  var games = getGames_();
  for (var i = 0; i < games.length; i++) if (games[i].code === code) return games[i];
  return null;
}
function updateGame_(game) {
  var games = getGames_().map(function (g) { return g.code === game.code ? game : g; });
  saveGames_(games);
}

function getPlayersAll_() {
  return readRows_(SH.players).map(function (r) {
    return { game: String(r[0]), id: String(r[1]), name: String(r[2]), username: String(r[3]),
             tgName: String(r[4]), wish: String(r[5]), nogift: String(r[6]),
             received: bool_(r[7]), wantsReveal: bool_(r[8]), joined: r[9] };
  });
}
function savePlayersAll_(players) {
  writeRows_(SH.players, players.map(function (p) {
    return [txt_(p.game), txt_(p.id), txt_(p.name), txt_(p.username), txt_(p.tgName), txt_(p.wish),
            txt_(p.nogift), p.received ? 'TRUE' : 'FALSE', p.wantsReveal ? 'TRUE' : 'FALSE', p.joined || new Date()];
  }));
}
function playersOf_(code) { return getPlayersAll_().filter(function (p) { return p.game === code; }); }
function findPlayer_(code, id) {
  var ps = playersOf_(code);
  for (var i = 0; i < ps.length; i++) if (ps[i].id === String(id)) return ps[i];
  return null;
}
/** Изменить одного участника и сохранить. */
function patchPlayer_(code, id, fn) {
  var all = getPlayersAll_();
  all.forEach(function (p) { if (p.game === code && p.id === String(id)) fn(p); });
  savePlayersAll_(all);
}

function getPairsAll_() {
  return readRows_(SH.pairs).map(function (r) {
    return { game: String(r[0]), santa: String(r[1]), santaName: String(r[2]),
             recipient: String(r[3]), recipientName: String(r[4]), revealed: bool_(r[5]) };
  });
}
function pairsOf_(code) { return getPairsAll_().filter(function (p) { return p.game === code; }); }
function savePairsOf_(code, pairs) {
  var rest = getPairsAll_().filter(function (p) { return p.game !== code; });
  writeRows_(SH.pairs, rest.concat(pairs).map(function (p) {
    return [txt_(p.game), txt_(p.santa), txt_(p.santaName), txt_(p.recipient), txt_(p.recipientName),
            p.revealed ? 'TRUE' : 'FALSE'];
  }));
}

function exclusionsOf_(code) {
  return readRows_(SH.excl).filter(function (r) { return String(r[0]) === code; })
    .map(function (r) { return { a: String(r[1]), b: String(r[2]) }; });
}
function saveExclusionsOf_(code, list) {
  var rest = readRows_(SH.excl).filter(function (r) { return String(r[0]) !== code; })
    .map(function (r) { return [txt_(r[0]), txt_(r[1]), txt_(r[2])]; });
  writeRows_(SH.excl, rest.concat(list.map(function (e) { return [txt_(code), txt_(e.a), txt_(e.b)]; })));
}

function messagesOf_(code) {
  return readRows_(SH.msgs).filter(function (r) { return String(r[0]) === code; })
    .map(function (r) { return { from: String(r[1]), to: String(r[2]), role: String(r[3]), type: String(r[4]),
                                 text: String(r[5]), at: r[6] }; });
}
function logMessage_(code, from, to, role, type, text) {
  appendRow_(SH.msgs, [txt_(code), txt_(from), txt_(to), txt_(role), txt_(type), txt_(text), new Date()]);
}

function getUser_(id) {
  id = String(id);
  var rows = readRows_(SH.users);
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i][0]) === id) {
      var data = {};
      try { data = rows[i][3] ? JSON.parse(rows[i][3]) : {}; } catch (e) { data = {}; }
      return { id: id, lang: String(rows[i][1]) || '', state: String(rows[i][2]) || '', data: data };
    }
  }
  return { id: id, lang: '', state: '', data: {} };
}
function saveUser_(u) {
  var rows = readRows_(SH.users).map(function (r) { return r.map(function (v) { return txt_(v); }); });
  var row = [txt_(u.id), txt_(u.lang || ''), txt_(u.state || ''), txt_(JSON.stringify(u.data || {}))];
  var found = false;
  for (var i = 0; i < rows.length; i++) {
    if (rows[i][0] === txt_(u.id)) { rows[i] = row; found = true; }
  }
  if (!found) rows.push(row);
  writeRows_(SH.users, rows);
}
function langOf_(id) { return getUser_(id).lang || 'ru'; }

// ===== Telegram =====

function prop_(key) { return PropertiesService.getScriptProperties().getProperty(key); }

function rates_() {
  return {
    VND_PER_USD: Number(prop_('VND_PER_USD')) || DEFAULT_RATES.VND_PER_USD,
    RUB_PER_10000_VND: Number(String(prop_('RUB_PER_10000_VND') || '').replace(',', '.')) || DEFAULT_RATES.RUB_PER_10000_VND
  };
}

function tg_(method, payload) {
  var token = prop_('BOT_TOKEN');
  if (!token) throw new Error('BOT_TOKEN не задан в настройках скрипта');
  var res = UrlFetchApp.fetch('https://api.telegram.org/bot' + token + '/' + method, {
    method: 'post', contentType: 'application/json', payload: JSON.stringify(payload), muteHttpExceptions: true
  });
  var body = {};
  try { body = JSON.parse(res.getContentText()); } catch (e) { body = { ok: false }; }
  if (!body.ok) console.warn(method + ' failed: ' + res.getContentText());
  return body;
}

function send_(chatId, text, buttons) {
  var payload = { chat_id: String(chatId), text: text, parse_mode: 'HTML', disable_web_page_preview: true };
  if (buttons) payload.reply_markup = { inline_keyboard: buttons };
  return tg_('sendMessage', payload).ok === true;
}

function adminId_() { return String(prop_('ADMIN_ID') || '').trim(); }
function isAdmin_(id) { return !!adminId_() && adminId_() === String(id); }
function notifyAdmin_(key, vars) {
  var admin = adminId_();
  if (admin) send_(admin, t_(langOf_(admin), key, vars));
}

/** Адрес мини-приложения. В него добавляется адрес сервера (api), чтобы страницу не нужно было править. */
function appUrl_(code) {
  var url = String(prop_('MINIAPP_URL') || '').trim();
  if (!url) return '';
  var api = String(prop_('WEBAPP_URL') || '').trim();
  var params = [];
  if (api) params.push('api=' + encodeURIComponent(api));
  if (code) params.push('game=' + encodeURIComponent(code));
  return params.length ? url + (url.indexOf('?') < 0 ? '?' : '&') + params.join('&') : url;
}

function defaults_() {
  return { date: DEFAULT_GAME.date, place: String(prop_('DEFAULT_PLACE') || DEFAULT_GAME.place), budget: DEFAULT_GAME.budget };
}
function appButton_(lang, code) {
  var url = appUrl_(code);
  if (!url) return null;
  return [[{ text: t_(lang, code ? 'openGame' : 'openApp'), web_app: { url: url } }]];
}

function inviteLink_(code) {
  var bot = String(prop_('BOT_USERNAME') || '').replace(/^@/, '');
  return bot ? 'https://t.me/' + bot + '?start=' + code : '';
}

/** Текст «кому ты даришь» для Санты. */
function targetText_(lang, game, p) {
  var dash = lang === 'en' ? '—' : '—';
  return t_(lang, 'target', {
    name: esc_(p.name), tg: tgLink_(p), wish: esc_(p.wish || dash), nogift: esc_(p.nogift || dash),
    budget: formatBudget_(game.budget), date: formatDate_(game.date), place: esc_(game.place)
  });
}

// ===== Вход / Entry =====

function doPost(e) {
  var out = { ok: true };
  try {
    var body = JSON.parse(e.postData.contents);
    if (body.update_id !== undefined) {
      var cache = CacheService.getScriptCache();
      var key = 'upd_' + body.update_id;
      if (cache.get(key)) return hook_();
      withLock_(function () {
        if (cache.get(key)) return;
        cache.put(key, '1', 21600);
        handleUpdate_(body);
      });
      return hook_();
    }
    out = withLock_(function () { return handleApi_(body); });
  } catch (err) {
    console.error(err && err.stack ? err.stack : err);
    out = { ok: false, error: 'server' };
  }
  return json_(out);
}

function doGet() { return text_('Secret Santa v2 is running'); }

function withLock_(fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try { return fn(); } finally { lock.releaseLock(); }
}
/** Ответ для Telegram: HtmlService отдаёт 200, а ContentService — редирект 302, из-за которого Telegram повторяет сообщения. */
function hook_() { return HtmlService.createHtmlOutput('ok'); }
function text_(s) { return ContentService.createTextOutput(s); }
function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

// ===== API мини-приложения / Mini App API =====

function ApiError(code) { this.code = code; }
function fail_(code) { throw new ApiError(code); }

function handleApi_(body) {
  var user = verifyInitData_(body.initData, prop_('BOT_TOKEN'));
  if (!user) return { ok: false, error: 'auth' };
  var fn = Object.prototype.hasOwnProperty.call(API, body.action) ? API[body.action] : null;
  if (!fn) return { ok: false, error: 'action' };
  try {
    return { ok: true, data: fn(user, body) };
  } catch (e) {
    if (e instanceof ApiError) return { ok: false, error: e.code };
    throw e;
  }
}

function needAdmin_(user) { if (!isAdmin_(user.id)) fail_('admin'); }
function needGame_(code) { var g = findGame_(code); if (!g) fail_('nogame'); return g; }
function tgName_(user) { return [user.first_name, user.last_name].filter(Boolean).join(' '); }

function gameSummary_(g, uid) {
  var ps = playersOf_(g.code);
  return { code: g.code, title: g.title, date: g.date, place: g.place, budget: g.budget,
           budgetText: formatBudget_(g.budget), status: g.status, count: ps.length,
           member: ps.some(function (p) { return p.id === String(uid); }) };
}

var API = {
  init: function (user) {
    var u = getUser_(user.id);
    if (!u.lang) { u.lang = String(user.language_code || '').indexOf('ru') === 0 ? 'ru' : 'en'; saveUser_(u); }
    var admin = isAdmin_(user.id);
    var mine = {};
    getPlayersAll_().forEach(function (p) { if (p.id === String(user.id)) mine[p.game] = true; });
    var invited = keepInvite_(u, {}).inv;
    var games = getGames_().filter(function (g) { return admin || mine[g.code] || invited.indexOf(g.code) >= 0; })
      .map(function (g) { return gameSummary_(g, user.id); });
    return { me: { id: String(user.id), name: tgName_(user), lang: u.lang, isAdmin: admin },
             games: games, defaults: defaults_(), rates: rates_(), now: Date.now(), tz: TZ_OFFSET };
  },

  setLang: function (user, b) {
    var u = getUser_(user.id);
    u.lang = b.lang === 'en' ? 'en' : 'ru';
    u.data.langSet = 1;
    saveUser_(u);
    return { lang: u.lang };
  },

  createGame: function (user, b) {
    needAdmin_(user);
    var games = getGames_();
    var existing = {};
    games.forEach(function (g) { existing[g.code] = true; });
    var g = gameFromInput_({ code: newCode_(existing), status: 'open', exclusionsOn: false, created: new Date() }, b);
    games.push(g);
    saveGames_(games);
    return { code: g.code };
  },

  updateGame: function (user, b) {
    needAdmin_(user);
    var g = gameFromInput_(needGame_(b.code), b);
    updateGame_(g);
    return { ok: true };
  },

  game: function (user, b) {
    var g = needGame_(b.code);
    var uid = String(user.id);
    var admin = isAdmin_(uid);
    var ps = playersOf_(g.code);
    var me = null;
    ps.forEach(function (p) { if (p.id === uid) me = p; });
    var res = gameSummary_(g, uid);
    res.description = g.description;
    res.eventPassed = Date.now() >= eventTime_(g.date);
    res.isAdmin = admin;
    res.invite = admin ? inviteLink_(g.code) : ''; // ссылку видит только организатор
    res.players = ps.map(function (p) { return { id: p.id, name: p.name }; });
    res.me = me ? { name: me.name, wish: me.wish, nogift: me.nogift, received: me.received, wantsReveal: me.wantsReveal } : null;
    if (!me && !admin) return res;

    var pairs = pairsOf_(g.code);
    var myPair = null, santaPair = null;
    pairs.forEach(function (p) { if (p.santa === uid) myPair = p; if (p.recipient === uid) santaPair = p; });
    if (myPair) {
      var r = findPlayer_(g.code, myPair.recipient);
      if (r) res.recipient = { name: r.name, username: r.username, tgName: r.tgName, id: r.id, wish: r.wish, nogift: r.nogift };
    }
    if (santaPair && santaPair.revealed) {
      var s = findPlayer_(g.code, santaPair.santa);
      if (s) res.santa = { name: s.name, username: s.username, tgName: s.tgName, id: s.id };
    }
    res.hasSanta = !!santaPair;
    var msgs = messagesOf_(g.code);
    res.chatRecipient = myPair ? msgs.filter(function (m) {
      return (m.role === 'santa' && m.from === uid && m.to === myPair.recipient) ||
             (m.role === 'recipient' && m.from === myPair.recipient && m.to === uid);
    }).map(function (m) { return msgView_(m, uid); }) : [];
    res.chatSanta = santaPair ? msgs.filter(function (m) {
      return (m.role === 'santa' && m.from === santaPair.santa && m.to === uid) ||
             (m.role === 'recipient' && m.from === uid && m.to === santaPair.santa);
    }).map(function (m) { return msgView_(m, uid); }) : [];

    if (admin) {
      res.admin = {
        description: g.description,
        players: ps.map(function (p) {
          return { id: p.id, name: p.name, username: p.username, wish: p.wish, nogift: p.nogift,
                   received: p.received, wantsReveal: p.wantsReveal,
                   revealed: pairs.some(function (x) { return x.recipient === p.id && x.revealed; }) };
        }),
        exclusionsOn: g.exclusionsOn,
        exclusions: exclusionsOf_(g.code),
        drawn: pairs.length > 0,
        stale: pairs.length > 0 && !samePlayers_(pairs, ps)
      };
    }
    return res;
  },

  join: function (user, b) {
    var g = needGame_(b.code);
    var uid = String(user.id);
    if (findPlayer_(g.code, uid)) fail_('already');
    var name = clip_(b.name, MAX_NAME) || clip_(tgName_(user), MAX_NAME);
    if (!name) fail_('name');
    var all = getPlayersAll_();
    all.push({ game: g.code, id: uid, name: name, username: user.username || '', tgName: tgName_(user),
               wish: clip_(b.wish, MAX_TEXT), nogift: clip_(b.nogift, MAX_TEXT), received: false,
               wantsReveal: false, joined: new Date() });
    savePlayersAll_(all);
    var count = all.filter(function (p) { return p.game === g.code; }).length;
    if (!isAdmin_(uid)) notifyAdmin_('newPlayer', { title: esc_(g.title), name: esc_(name), count: count });
    if (pairsOf_(g.code).length) notifyAdmin_('lateJoin', { title: esc_(g.title), name: esc_(name) });
    return { ok: true };
  },

  saveProfile: function (user, b) {
    var g = needGame_(b.code);
    var uid = String(user.id);
    if (!findPlayer_(g.code, uid)) fail_('notmember');
    var name = clip_(b.name, MAX_NAME);
    if (!name) fail_('name');
    patchPlayer_(g.code, uid, function (p) {
      p.name = name; p.wish = clip_(b.wish, MAX_TEXT); p.nogift = clip_(b.nogift, MAX_TEXT);
      p.username = user.username || ''; p.tgName = tgName_(user);
    });
    notifySantaOfUpdate_(g, uid);
    return { ok: true };
  },

  leave: function (user, b) {
    var g = needGame_(b.code);
    if (pairsOf_(g.code).length) fail_('drawn');
    var me = findPlayer_(g.code, user.id);
    if (!me) fail_('notmember');
    savePlayersAll_(getPlayersAll_().filter(function (p) { return !(p.game === g.code && p.id === String(user.id)); }));
    if (!isAdmin_(user.id)) notifyAdmin_('playerLeft', { title: esc_(g.title), name: esc_(me.name) });
    return { ok: true };
  },

  sendMessage: function (user, b) {
    var g = needGame_(b.code);
    var text = clip_(b.text, MAX_TEXT);
    if (!text) fail_('empty');
    var target = relayTarget_(g.code, user.id, b.to === 'santa' ? 'santa' : 'recipient');
    if (!target) fail_('nopair');
    if (!deliver_(g, user.id, target, b.to === 'santa' ? 'recipient' : 'santa', { type: 'text', text: text })) fail_('undelivered');
    return { ok: true };
  },

  photoMode: function (user, b) {
    var g = needGame_(b.code);
    var to = b.to === 'santa' ? 'santa' : 'recipient';
    if (!relayTarget_(g.code, user.id, to)) fail_('nopair');
    startWrite_(String(user.id), g.code, to);
    return { ok: true };
  },

  received: function (user, b) {
    var g = needGame_(b.code);
    var uid = String(user.id);
    if (!findPlayer_(g.code, uid)) fail_('notmember');
    patchPlayer_(g.code, uid, function (p) { p.received = true; p.wantsReveal = false; });
    var santa = relayTarget_(g.code, uid, 'santa');
    if (santa) send_(santa, t_(langOf_(santa), 'giftReceived', { title: esc_(g.title) }));
    return { ok: true };
  },

  notReceived: function (user, b) {
    var g = needGame_(b.code);
    var uid = String(user.id);
    var me = findPlayer_(g.code, uid);
    if (!me) fail_('notmember');
    if (Date.now() < eventTime_(g.date)) fail_('early');
    patchPlayer_(g.code, uid, function (p) { p.received = false; p.wantsReveal = true; });
    var santa = relayTarget_(g.code, uid, 'santa');
    if (santa) send_(santa, t_(langOf_(santa), 'giftMissingSanta', { title: esc_(g.title) }));
    notifyAdmin_('giftMissingAdmin', { title: esc_(g.title), name: esc_(me.name) });
    return { ok: true };
  },

  // ----- организатор / organizer -----

  editPlayer: function (user, b) {
    needAdmin_(user);
    var g = needGame_(b.code);
    if (!findPlayer_(g.code, b.id)) fail_('noplayer');
    var name = clip_(b.name, MAX_NAME);
    if (!name) fail_('name');
    patchPlayer_(g.code, b.id, function (p) { p.name = name; p.wish = clip_(b.wish, MAX_TEXT); p.nogift = clip_(b.nogift, MAX_TEXT); });
    notifySantaOfUpdate_(g, String(b.id));
    return { ok: true };
  },

  removePlayer: function (user, b) {
    needAdmin_(user);
    var g = needGame_(b.code);
    var p = findPlayer_(g.code, b.id);
    if (!p) fail_('noplayer');
    savePlayersAll_(getPlayersAll_().filter(function (x) { return !(x.game === g.code && x.id === String(b.id)); }));
    saveExclusionsOf_(g.code, exclusionsOf_(g.code).filter(function (e) { return e.a !== p.id && e.b !== p.id; }));
    var ru = getUser_(p.id);
    ru.data = keepInvite_(ru, ru.data);
    ru.data.inv = ru.data.inv.filter(function (x) { return x !== g.code; });
    ru.data.hi = ru.data.hi.filter(function (x) { return x !== g.code; });
    saveUser_(ru);
    if (!isAdmin_(p.id)) send_(p.id, t_(langOf_(p.id), 'removed', { title: esc_(g.title) }));
    return { ok: true, redrawNeeded: pairsOf_(g.code).length > 0 };
  },

  broadcast: function (user, b) {
    needAdmin_(user);
    var g = needGame_(b.code);
    var text = clip_(b.text, MAX_TEXT);
    if (!text) fail_('empty');
    var sent = 0, failed = [];
    playersOf_(g.code).forEach(function (p) {
      if (send_(p.id, t_(langOf_(p.id), 'broadcast', { title: esc_(g.title), text: esc_(text) }))) sent++;
      else failed.push(p.name);
    });
    return { sent: sent, failed: failed };
  },

  setExclusions: function (user, b) {
    needAdmin_(user);
    var g = needGame_(b.code);
    var ids = {};
    playersOf_(g.code).forEach(function (p) { ids[p.id] = true; });
    var seen = {};
    var list = (b.pairs || []).map(function (x) { return { a: String(x[0]), b: String(x[1]) }; })
      .filter(function (e) {
        var k = [e.a, e.b].sort().join('|');
        if (e.a === e.b || !ids[e.a] || !ids[e.b] || seen[k]) return false;
        seen[k] = true; return true;
      });
    g.exclusionsOn = !!b.on;
    updateGame_(g);
    saveExclusionsOf_(g.code, list);
    var ps = playersOf_(g.code);
    var feasible = ps.length < MIN_PLAYERS || !g.exclusionsOn ||
      !!makePairs_(ps.map(function (p) { return p.id; }), forbiddenMap_(list));
    return { feasible: feasible, count: list.length };
  },

  draw: function (user, b) {
    needAdmin_(user);
    var g = needGame_(b.code);
    var ps = playersOf_(g.code);
    if (ps.length < MIN_PLAYERS) fail_('few');
    var redraw = pairsOf_(g.code).length > 0;
    var forbidden = g.exclusionsOn ? forbiddenMap_(exclusionsOf_(g.code)) : {};
    var pairs = makePairs_(ps.map(function (p) { return p.id; }), forbidden);
    if (!pairs) fail_('impossible');
    var byId = {};
    ps.forEach(function (p) { byId[p.id] = p; });
    savePairsOf_(g.code, pairs.map(function (p) {
      return { game: g.code, santa: p.santa, santaName: byId[p.santa].name,
               recipient: p.recipient, recipientName: byId[p.recipient].name, revealed: false };
    }));
    patchAll_(g.code, function (p) { p.received = false; p.wantsReveal = false; });
    g.status = 'drawn';
    updateGame_(g);
    var failed = [];
    pairs.forEach(function (p) {
      var lang = langOf_(p.santa);
      var text = t_(lang, redraw ? 'redrawPrefix' : 'drawPrefix', { title: esc_(g.title) }) +
                 targetText_(lang, g, byId[p.recipient]);
      if (!send_(p.santa, text, appButton_(lang, g.code))) failed.push(byId[p.santa].name);
    });
    return { count: pairs.length, failed: failed, redraw: redraw };
  },

  reveal: function (user, b) {
    needAdmin_(user);
    var g = needGame_(b.code);
    var rid = String(b.id);
    var r = findPlayer_(g.code, rid);
    if (!r) fail_('noplayer');
    if (!r.wantsReveal) fail_('notrequested');
    var pairs = pairsOf_(g.code);
    var pair = null;
    pairs.forEach(function (p) { if (p.recipient === rid) pair = p; });
    if (!pair) fail_('nopair');
    var s = findPlayer_(g.code, pair.santa);
    pair.revealed = true;
    savePairsOf_(g.code, pairs);
    send_(rid, t_(langOf_(rid), 'revealed', { title: esc_(g.title), name: esc_(s ? s.name : pair.santaName), tg: s ? tgLink_(s) : '' }));
    send_(pair.santa, t_(langOf_(pair.santa), 'revealedSanta', { title: esc_(g.title) }));
    return { ok: true };
  }
};

function gameFromInput_(g, b) {
  if (b.title !== undefined) g.title = clip_(b.title, MAX_TITLE);
  if (!g.title) fail_('title');
  if (b.date !== undefined) {
    var d = String(b.date).slice(0, 16);
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(d)) fail_('date');
    g.date = d;
  }
  if (!g.date) g.date = DEFAULT_GAME.date;
  if (b.place !== undefined) g.place = clip_(b.place, MAX_TITLE);
  if (!g.place) g.place = defaults_().place;
  if (b.budget !== undefined) {
    var n = Math.round(Number(String(b.budget).replace(/[\s,.]/g, '')));
    if (!(n > 0)) fail_('budget');
    g.budget = n;
  }
  if (!g.budget) g.budget = DEFAULT_GAME.budget;
  if (b.description !== undefined) g.description = clip_(b.description, MAX_TEXT);
  return g;
}

function patchAll_(code, fn) {
  var all = getPlayersAll_();
  all.forEach(function (p) { if (p.game === code) fn(p); });
  savePlayersAll_(all);
}

function samePlayers_(pairs, players) {
  if (pairs.length !== players.length) return false;
  var ids = {};
  players.forEach(function (p) { ids[p.id] = true; });
  return pairs.every(function (p) { return ids[p.santa] && ids[p.recipient]; });
}

function msgView_(m, uid) {
  return { mine: m.from === String(uid), type: m.type, text: m.text,
           at: m.at instanceof Date ? m.at.getTime() : Date.parse(m.at) || 0 };
}

/** Кому передать: 'recipient' — подопечному этого человека, 'santa' — его Санте. */
function relayTarget_(code, uid, to) {
  uid = String(uid);
  var pairs = pairsOf_(code);
  var target = null;
  for (var i = 0; i < pairs.length; i++) {
    if (to === 'recipient' && pairs[i].santa === uid) target = pairs[i].recipient;
    if (to === 'santa' && pairs[i].recipient === uid) target = pairs[i].santa;
  }
  if (!target) return null;
  // Если кого-то из двоих убрали из игры, переписка закрыта до новой жеребьёвки.
  var ids = {};
  playersOf_(code).forEach(function (p) { ids[p.id] = true; });
  return ids[uid] && ids[target] ? target : null;
}

/**
 * Доставить сообщение. role: 'santa' (пишет Санта подопечному) или 'recipient' (подопечный Санте).
 * msg: {type:'text', text} или {type:'photo', fileId, caption}.
 */
function deliver_(g, fromId, toId, role, msg) {
  fromId = String(fromId); toId = String(toId);
  var lang = langOf_(toId);
  var header;
  if (role === 'santa') header = t_(lang, 'fromSanta', { title: esc_(g.title) });
  else {
    var me = findPlayer_(g.code, fromId);
    header = t_(lang, 'fromRecipient', { title: esc_(g.title), name: esc_(me ? me.name : '') });
  }
  // Получатель отвечает в обратную сторону: подопечный — Санте, Санта — подопечному.
  var replyTo = role === 'santa' ? 'santa' : 'recipient';
  var buttons = [[{ text: t_(lang, 'replyBtn'), callback_data: 'w:' + g.code + ':' + (replyTo === 'santa' ? 's' : 'r') }]];
  var ok;
  if (msg.type === 'photo') {
    var room = 1000 - header.replace(/<[^>]+>/g, '').replace(/&\w+;/g, '&').length; // лимит подписи Telegram: 1024
    var cap = header + (msg.caption ? '\n\n' + esc_(clip_(msg.caption, room)) : '');
    ok = tg_('sendPhoto', { chat_id: toId, photo: msg.fileId, caption: cap, parse_mode: 'HTML',
                            reply_markup: { inline_keyboard: buttons } }).ok === true;
  } else {
    ok = send_(toId, header + '\n\n' + esc_(msg.text), buttons);
  }
  if (ok) logMessage_(g.code, fromId, toId, role, msg.type, msg.type === 'photo' ? (msg.caption || '') : msg.text);
  return ok;
}

function notifySantaOfUpdate_(g, uid) {
  var santa = relayTarget_(g.code, uid, 'santa');
  if (!santa) return;
  var p = findPlayer_(g.code, uid);
  var lang = langOf_(santa);
  send_(santa, t_(lang, 'wishUpdated', { title: esc_(g.title) }) + targetText_(lang, g, p));
}

// ===== Чат бота / Bot chat =====

function startWrite_(uid, code, to) {
  var u = getUser_(uid);
  u.state = 'write';
  u.data = keepInvite_(u, { code: code, to: to });
  saveUser_(u);
  var lang = u.lang || 'ru';
  send_(uid, t_(lang, to === 'santa' ? 'askToSanta' : 'askToRecipient'),
        [[{ text: t_(lang, 'cancelBtn'), callback_data: 'cancel' }]]);
}

function handleUpdate_(update) {
  if (update.callback_query) return handleCallback_(update.callback_query);
  var msg = update.message;
  if (!msg || !msg.chat || msg.chat.type !== 'private' || !msg.from) return;
  var uid = String(msg.from.id);
  var u = getUser_(uid);
  if (!u.lang) { u.lang = String(msg.from.language_code || '').indexOf('ru') === 0 ? 'ru' : 'en'; saveUser_(u); }
  var lang = u.lang;
  refreshTgProfile_(msg.from);

  var cmd = msg.text ? parseCommand_(msg.text) : null;
  if (cmd) {
    if (cmd.cmd === 'start') return start_(uid, lang, cmd.arg);
    if (cmd.cmd === 'myid') return send_(uid, t_(lang, 'myId', { id: uid }));
    if (cmd.cmd === 'lang') return send_(uid, t_(lang, 'chooseLang'), langButtons_());
    if (cmd.cmd === 'cancel') { clearState_(u); return send_(uid, t_(lang, 'cancelled')); }
    if (cmd.cmd === 'help') return send_(uid, t_(lang, 'help'), appButton_(lang));
  }

  if (u.state === 'write' && !cmd) {
    var g = findGame_(u.data.code);
    var to = u.data.to;
    var m;
    if (msg.photo && msg.photo.length) m = { type: 'photo', fileId: msg.photo[msg.photo.length - 1].file_id, caption: msg.caption || '' };
    else if (msg.text) m = { type: 'text', text: clip_(msg.text, MAX_TEXT) };
    else return send_(uid, t_(lang, 'textOrPhoto'));
    clearState_(u);
    var target = g ? relayTarget_(g.code, uid, to) : null;
    if (!target) return send_(uid, t_(lang, 'noPair'));
    var role = to === 'santa' ? 'recipient' : 'santa';
    if (!deliver_(g, uid, target, role, m)) return send_(uid, t_(lang, 'relayFailed'));
    return send_(uid, t_(lang, 'relayed'), [[{ text: t_(lang, 'moreBtn'), callback_data: 'w:' + g.code + ':' + (to === 'santa' ? 's' : 'r') }]]);
  }

  send_(uid, t_(lang, 'hint'), appButton_(lang));
}

function start_(uid, lang, arg) {
  var code = String(arg || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  var g = code ? findGame_(code) : null;
  var u = getUser_(uid);
  u.state = '';
  u.data = keepInvite_(u, {});
  if (g && u.data.inv.indexOf(g.code) < 0) u.data.inv.push(g.code);
  saveUser_(u);
  // Первый запуск: сначала язык, приветствие придёт после выбора.
  if (!u.data.langSet) return send_(uid, t_(lang, 'chooseLang'), langButtons_(':' + code.slice(0, 20)));
  if (code) {
    if (!g) return send_(uid, t_(lang, 'noGame'), appButton_(lang));
    if (u.data.hi.indexOf(g.code) >= 0) return; // повторное открытие ссылки: приглашение уже есть в чате
    var btn = appButton_(lang, g.code);
    var ok = send_(uid, t_(lang, 'helloGame', { title: esc_(g.title), date: formatDate_(g.date),
                                             place: esc_(g.place), budget: formatBudget_(g.budget) }) +
                      (btn ? '' : '\n\n' + t_(lang, 'notConfigured')), btn);
    if (ok) { u.data.hi.push(g.code); saveUser_(u); }
    return;
  }
  var b = appButton_(lang);
  send_(uid, t_(lang, 'hello') + (b ? '' : '\n\n' + t_(lang, 'notConfigured')), b);
}

function clearState_(u) { u.state = ''; u.data = keepInvite_(u, {}); saveUser_(u); }

/** Коды игр, куда человека позвали ссылкой (inv), не теряются при смене шага диалога. */
function keepInvite_(u, data) {
  data.inv = (u.data && u.data.inv) || [];
  data.hi = (u.data && u.data.hi) || []; // игры, приглашение в которые уже приходило
  if (u.data && u.data.langSet) data.langSet = 1; // язык человек выбрал сам
  return data;
}

/** after: ':КОД' или ':' — после выбора языка показать приветствие; пусто — только сменить язык. */
function langButtons_(after) {
  after = after || '';
  return [[{ text: '🇷🇺 Русский', callback_data: 'lang:ru' + after }, { text: '🇬🇧 English', callback_data: 'lang:en' + after }]];
}

/** Обновить username и имя в Telegram во всех играх, если человек их поменял. */
function refreshTgProfile_(from) {
  var id = String(from.id), uname = from.username || '', name = tgName_(from);
  var all = getPlayersAll_();
  var changed = false;
  all.forEach(function (p) {
    if (p.id === id && (p.username !== uname || p.tgName !== name)) { p.username = uname; p.tgName = name; changed = true; }
  });
  if (changed) savePlayersAll_(all);
}

function handleCallback_(cq) {
  var uid = String(cq.from.id);
  var data = String(cq.data || '');
  tg_('answerCallbackQuery', { callback_query_id: cq.id });
  var u = getUser_(uid);
  var lang = u.lang || 'ru';
  if (data.indexOf('lang:') === 0) {
    var part = data.split(':');
    u.lang = part[1] === 'en' ? 'en' : 'ru';
    u.data.langSet = 1;
    saveUser_(u);
    if (part.length > 2) return start_(uid, u.lang, part[2]);
    return send_(uid, t_(u.lang, 'langSet'), appButton_(u.lang));
  }
  if (data === 'cancel') { clearState_(u); return send_(uid, t_(lang, 'cancelled')); }
  var m = data.match(/^w:([A-Z0-9]+):([rs])$/);
  if (m) {
    var g = findGame_(m[1]);
    var to = m[2] === 's' ? 'santa' : 'recipient';
    if (!g || !relayTarget_(g.code, uid, to)) return send_(uid, t_(lang, 'noPair'));
    return startWrite_(uid, g.code, to);
  }
}

// ===== Запускать вручную из редактора / Run from the editor =====

/** Один раз после развёртывания: webhook, кнопка меню, команды, имя бота. */
function setup() {
  var url = prop_('WEBAPP_URL');
  if (!url) throw new Error('Заполни WEBAPP_URL в настройках скрипта');
  ['games', 'players', 'pairs', 'excl', 'msgs', 'users'].forEach(function (k) { sheet_(SH[k]); });
  var me = tg_('getMe', {});
  if (me.ok) PropertiesService.getScriptProperties().setProperty('BOT_USERNAME', me.result.username);
  console.log('webhook: ' + JSON.stringify(tg_('setWebhook', { url: url, drop_pending_updates: true,
                                                               allowed_updates: ['message', 'callback_query'] })));
  var app = appUrl_();
  if (app) console.log('menu: ' + JSON.stringify(tg_('setChatMenuButton', { menu_button: { type: 'web_app', text: 'Санта', web_app: { url: app } } })));
  else console.warn('MINIAPP_URL пока не задан: кнопку меню поставлю, когда он появится (запусти setup ещё раз)');
  tg_('setMyCommands', { commands: [
    { command: 'start', description: 'Открыть приложение' },
    { command: 'lang', description: 'Сменить язык' },
    { command: 'myid', description: 'Мой Telegram ID' },
    { command: 'cancel', description: 'Отменить ввод' }] });
  tg_('setMyCommands', { language_code: 'en', commands: [
    { command: 'start', description: 'Open the app' },
    { command: 'lang', description: 'Change language' },
    { command: 'myid', description: 'My Telegram ID' },
    { command: 'cancel', description: 'Cancel input' }] });
}

function webhookInfo() { console.log(JSON.stringify(tg_('getWebhookInfo', {}))); }