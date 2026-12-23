import { CartelaCard } from '../types/bingo';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeJsonForScript(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

export function buildStandaloneCardsAppHtml(params: {
  brandName: string;
  username?: string;
  cartelas: CartelaCard[];
}): string {
  const safeBrand = (params.brandName || 'SKY1').trim();
  const titleText = `${safeBrand} cards`;
  const compactCards = [...params.cartelas]
    .sort((a, b) => a.cardNumber - b.cardNumber)
    .map((c) => ({
      n: c.cardNumber,
      c: c.columns,
    }));

  const storagePrefix = `sky1_cards_${(params.username || safeBrand)
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '_')}`;

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <meta name="theme-color" content="#1c1c1c" />
  <meta name="apple-mobile-web-app-capable" content="yes" />
  <meta name="apple-mobile-web-app-title" content="${escapeHtml(titleText)}" />
  <title>${escapeHtml(titleText)}</title>
  <style>
    * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
    html, body { margin: 0; padding: 0; background: #f3f3f3; color: #111111; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; min-height: 100vh; }
    .topbar { height: 56px; background: #1c1c1c; color: #ffffff; display: flex; align-items: center; justify-content: space-between; padding: 0 18px; position: sticky; top: 0; z-index: 30; }
    .topbar-title { font-size: 20px; font-weight: 600; letter-spacing: 0.2px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .topbar-star { width: 30px; height: 30px; flex-shrink: 0; }
    .banner { background: #ef4444; color: #ffffff; text-align: center; padding: 14px 16px 16px; box-shadow: 0 2px 6px rgba(0,0,0,0.16); }
    .banner h1 { margin: 0; font-size: 24px; font-weight: 800; letter-spacing: 1.5px; text-transform: uppercase; text-shadow: 0 1px 3px rgba(0,0,0,0.2); }
    .main { max-width: 460px; margin: 0 auto; padding: 20px 18px 96px; display: flex; flex-direction: column; gap: 22px; }
    .cards-stack { display: flex; flex-direction: column; gap: 22px; align-items: center; }
    .card-wrap { width: 100%; max-width: 290px; background: #ffffff; box-shadow: 0 1px 4px rgba(0,0,0,0.08); }
    .bingo-grid { width: 100%; border-collapse: collapse; table-layout: fixed; border: 1.5px solid #111111; }
    .bingo-grid th { background: #ef4444; color: #ffffff; font-size: 20px; font-weight: 800; padding: 14px 0; border: 1px solid #111111; text-align: center; }
    .bingo-grid td { border: 1px solid #111111; padding: 0; text-align: center; height: 54px; }
    .cell-btn { width: 100%; height: 100%; border: 0; background: #ffffff; color: #111111; font-size: 20px; font-weight: 800; cursor: pointer; display: flex; align-items: center; justify-content: center; transition: background-color 0.12s ease, color 0.12s ease; }
    .cell-btn.free { color: #ef4444; font-size: 16px; letter-spacing: 0.4px; }
    .cell-btn.marked { background: #4a0a0a; color: #ffffff; }
    .cell-btn.free.marked { background: #4a0a0a; color: #ffffff; }
    .card-footer { background: #ffffff; color: #111111; text-align: center; padding: 9px 10px; font-size: 15px; font-weight: 800; letter-spacing: 0.5px; position: relative; border: 1px solid #e5e7eb; border-top: 0; }
    .remove-card { position: absolute; right: 8px; top: 50%; transform: translateY(-50%); width: 24px; height: 24px; border: 0; border-radius: 999px; background: #f3f4f6; color: #6b7280; font-size: 15px; font-weight: 700; cursor: pointer; display: flex; align-items: center; justify-content: center; }
    .remove-card:active { background: #fee2e2; color: #dc2626; }
    .add-panel { background: #ffffff; border-top: 2px solid #ef4444; border-bottom: 2px solid #ef4444; padding: 18px 20px; display: flex; flex-direction: column; gap: 10px; }
    .add-row { display: flex; align-items: center; justify-content: center; gap: 12px; }
    .id-input { flex: 1; min-width: 0; max-width: 210px; height: 44px; border: 1.5px solid #ef4444; border-radius: 2px; padding: 0 12px; font-size: 16px; font-weight: 600; color: #111111; outline: none; background: #ffffff; }
    .id-input::placeholder { color: #737373; font-weight: 400; }
    .id-input:focus { box-shadow: 0 0 0 2px rgba(239,68,68,0.22); }
    .add-btn { height: 44px; min-width: 82px; border: 0; border-radius: 2px; background: #ef4444; color: #ffffff; font-size: 15px; font-weight: 800; letter-spacing: 0.6px; cursor: pointer; text-transform: uppercase; }
    .add-btn:active { background: #dc2626; }
    .msg { font-size: 13px; font-weight: 600; color: #b91c1c; text-align: center; min-height: 0; }
    .empty-hint { text-align: center; color: #525252; font-size: 14px; font-weight: 600; padding: 18px 10px; }
    .fab-reset { position: fixed; right: 20px; bottom: 22px; width: 56px; height: 56px; border: 0; border-radius: 999px; background: #ef4444; color: #ffffff; box-shadow: 0 4px 12px rgba(0,0,0,0.26); cursor: pointer; display: flex; align-items: center; justify-content: center; z-index: 40; }
    .fab-reset:active { transform: scale(0.95); background: #dc2626; }
  </style>
</head>
<body>
  <header class="topbar">
    <div class="topbar-title">${escapeHtml(titleText)}</div>
    <svg class="topbar-star" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#74c938" stroke="#74c938" stroke-width="1.5" stroke-linejoin="round" d="M12 2.5l2.8 5.7 6.3.9-4.55 4.43 1.07 6.27L12 16.84 6.38 19.8l1.07-6.27L2.9 9.1l6.3-.9z"/>
    </svg>
  </header>

  <section class="banner">
    <h1>CLASSIC BINGO</h1>
  </section>

  <main class="main">
    <div id="cardsContainer" class="cards-stack"></div>

    <form id="addForm" class="add-panel" autocomplete="off">
      <div class="add-row">
        <input id="cardIdInput" class="id-input" type="text" inputmode="numeric" pattern="[0-9]*" placeholder="Enter Card ID" />
        <button type="submit" class="add-btn">ADD</button>
      </div>
      <div id="statusMsg" class="msg" role="alert"></div>
    </form>
  </main>

  <button id="resetBtn" type="button" class="fab-reset" title="Clear all marks" aria-label="Clear all marks">
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
      <path d="M21 12a9 9 0 1 1-2.64-6.36"/>
      <polyline points="21 3 21 9 15 9"/>
    </svg>
  </button>

  <script>
    (function () {
      var CARDS = ${safeJsonForScript(compactCards)};
      var STORAGE_KEY = ${safeJsonForScript(storagePrefix)};
      var LETTERS = ['B', 'I', 'N', 'G', 'O'];
      var cardMap = {};
      for (var i = 0; i < CARDS.length; i++) {
        cardMap[CARDS[i].n] = CARDS[i].c;
      }

      var state = { activeIds: [], marks: {} };
      try {
        var raw = localStorage.getItem(STORAGE_KEY);
        if (raw) {
          var parsed = JSON.parse(raw);
          if (parsed && Array.isArray(parsed.activeIds)) {
            state.activeIds = parsed.activeIds.filter(function (id) { return !!cardMap[id]; });
          }
          if (parsed && parsed.marks && typeof parsed.marks === 'object') {
            state.marks = parsed.marks;
          }
        }
      } catch (e) {}

      function save() {
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) {}
      }

      function padCardNum(num) {
        return num < 10 ? '0' + num : String(num);
      }

      function setMsg(text) {
        document.getElementById('statusMsg').textContent = text || '';
      }

      function toggleMark(cardNum, cellKey) {
        if (!state.marks[cardNum]) state.marks[cardNum] = {};
        if (state.marks[cardNum][cellKey]) {
          delete state.marks[cardNum][cellKey];
        } else {
          state.marks[cardNum][cellKey] = true;
        }
        save();
        render();
      }

      function removeCard(cardNum) {
        state.activeIds = state.activeIds.filter(function (n) { return n !== cardNum; });
        delete state.marks[cardNum];
        save();
        render();
      }

      function render() {
        var container = document.getElementById('cardsContainer');
        container.innerHTML = '';
        if (state.activeIds.length === 0) {
          var hint = document.createElement('div');
          hint.className = 'empty-hint';
          hint.textContent = CARDS.length > 0
            ? 'Enter a Card ID below and tap ADD.'
            : 'No saved cards found in this download.';
          container.appendChild(hint);
          return;
        }

        state.activeIds.forEach(function (cardNum) {
          var cols = cardMap[cardNum];
          if (!cols) return;
          var cardMarks = state.marks[cardNum] || {};

          var wrap = document.createElement('div');
          wrap.className = 'card-wrap';

          var table = document.createElement('table');
          table.className = 'bingo-grid';

          var thead = document.createElement('thead');
          var hr = document.createElement('tr');
          LETTERS.forEach(function (letter) {
            var th = document.createElement('th');
            th.textContent = letter;
            hr.appendChild(th);
          });
          thead.appendChild(hr);
          table.appendChild(thead);

          var tbody = document.createElement('tbody');
          for (var r = 0; r < 5; r++) {
            var tr = document.createElement('tr');
            for (var c = 0; c < 5; c++) {
              var td = document.createElement('td');
              var btn = document.createElement('button');
              btn.type = 'button';
              var isFree = (c === 2 && r === 2);
              var cellKey = c + '-' + r;
              btn.className = 'cell-btn' + (isFree ? ' free' : '') + (cardMarks[cellKey] ? ' marked' : '');
              btn.textContent = isFree ? 'FREE' : String(cols[c][r]);
              (function (cn, ck) {
                btn.addEventListener('click', function () { toggleMark(cn, ck); });
              })(cardNum, cellKey);
              td.appendChild(btn);
              tr.appendChild(td);
            }
            tbody.appendChild(tr);
          }
          table.appendChild(tbody);
          wrap.appendChild(table);

          var footer = document.createElement('div');
          footer.className = 'card-footer';
          footer.textContent = 'CARD #' + padCardNum(cardNum);

          var rmBtn = document.createElement('button');
          rmBtn.type = 'button';
          rmBtn.className = 'remove-card';
          rmBtn.setAttribute('aria-label', 'Remove Card ' + cardNum);
          rmBtn.textContent = '×';
          rmBtn.addEventListener('click', function () { removeCard(cardNum); });
          footer.appendChild(rmBtn);

          wrap.appendChild(footer);
          container.appendChild(wrap);
        });
      }

      document.getElementById('addForm').addEventListener('submit', function (e) {
        e.preventDefault();
        var input = document.getElementById('cardIdInput');
        var raw = input.value.replace(/\\D/g, '');
        if (!raw) {
          setMsg('Please enter a Card ID.');
          return;
        }
        var num = Number(raw);
        if (!cardMap[num]) {
          setMsg('Card #' + num + ' is not in the saved card list.');
          return;
        }
        if (state.activeIds.indexOf(num) === -1) {
          state.activeIds.unshift(num);
        }
        setMsg('');
        input.value = '';
        save();
        render();
      });

      document.getElementById('resetBtn').addEventListener('click', function () {
        state.marks = {};
        save();
        render();
      });

      render();
    })();
  </script>
</body>
</html>`;
}

export function downloadStandaloneCardsApp(params: {
  brandName: string;
  username?: string;
  cartelas: CartelaCard[];
}): string {
  const html = buildStandaloneCardsAppHtml(params);
  const slug = (params.brandName || 'sky1')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'sky1';
  const filename = `${slug}-cards.html`;
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  return filename;
}

export async function shareOrDownloadStandaloneCardsApp(params: {
  brandName: string;
  username?: string;
  cartelas: CartelaCard[];
}): Promise<{ mode: 'shared' | 'downloaded' | 'cancelled'; filename: string }> {
  const safeBrand = (params.brandName || 'SKY1').trim();
  const html = buildStandaloneCardsAppHtml(params);
  const slug = safeBrand
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'sky1';
  const filename = `${slug}-cards.html`;
  const file = new File([html], filename, { type: 'text/html' });

  const nav = typeof navigator !== 'undefined' ? navigator : undefined;
  if (
    nav &&
    typeof nav.share === 'function' &&
    typeof nav.canShare === 'function' &&
    nav.canShare({ files: [file] })
  ) {
    try {
      await nav.share({
        title: `${safeBrand} cards`,
        text: `${safeBrand} cards offline app (${params.cartelas.length} cards)`,
        files: [file],
      });
      return { mode: 'shared', filename };
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return { mode: 'cancelled', filename };
      }
      // Fall through to normal download if file sharing is blocked
    }
  }

  downloadStandaloneCardsApp(params);
  return { mode: 'downloaded', filename };
}

