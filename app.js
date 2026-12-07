/* =====================================================================
   Our Budget: the Johnstons' fortnightly budget, bills, actual bills,
   savings goals, coming-up reminders and Johnst Creative's bills.
   Everything is shared (households/johnston/budget_*), so Thea and
   Nathan see the same numbers. Nathan's style switches to Classic green.
   ===================================================================== */
import * as F from '/family.js';
import * as SEED from './seed.js';

const $ = s => document.querySelector(s);
const esc = F.esc;
const VIEWS = ['pay', 'bills', 'actuals', 'goals', 'coming', 'business'];
const TODAY = () => F.isoDate(new Date());

/* ---------- Frequencies ---------- */
const FREQS = [['weekly','Weekly',52],['fortnightly','Fortnightly',26],['monthly','Monthly',12],['2monthly','Every 2 months',6],['quarterly','Quarterly',4],
  ['3.5months','Every 3½ months',12/3.5],['4monthly','Every 4 months',3],['6weekly','Every 6 weeks',52/6],['12weekly','Every 12 weeks',52/12],
  ['6monthly','Every 6 months',2],['yearly','Yearly',1],['3yearly','Every 3 years',1/3],['5yearly','Every 5 years',1/5]];
const perYear = f => (FREQS.find(x => x[0] === f) || FREQS[10])[2];
const freqLabel = f => (FREQS.find(x => x[0] === f) || FREQS[10])[1];
const perFn = b => (+b.amount || 0) * perYear(b.freq) / 26;
const perMonth = b => (+b.amount || 0) * perYear(b.freq) / 12;
const yearly = b => (+b.amount || 0) * perYear(b.freq);
// how far to move a due date when a bill is paid
const STEP = {weekly:[0,7],fortnightly:[0,14],monthly:[1,0],'2monthly':[2,0],quarterly:[3,0],'3.5months':[3,15],'4monthly':[4,0],'6weekly':[0,42],'12weekly':[0,84],'6monthly':[6,0],yearly:[12,0],'3yearly':[36,0],'5yearly':[60,0]};
function nextDue(d, f){ const [m, days] = STEP[f] || [12,0], t = parseD(d), day = t.getDate();
  if(m){ t.setDate(1); t.setMonth(t.getMonth() + m); t.setDate(Math.min(day, new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate())); }
  t.setDate(t.getDate() + days); return F.isoDate(t); }

/* ---------- Dates and money ---------- */
const parseD = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (s, n) => { const d = parseD(s); d.setDate(d.getDate() + n); return F.isoDate(d); };
const daysBetween = (a, b) => Math.round((parseD(b) - parseD(a)) / 864e5);
const nice = (s, withDay) => { const d = parseD(s); return (withDay ? F.DAYS[d.getDay()].slice(0,3) + ' ' : '') + d.getDate() + ' ' + F.MONTHS[d.getMonth()].slice(0,3) + (d.getFullYear() !== new Date().getFullYear() ? ' ' + d.getFullYear() : ''); };
const money = (v, cents) => { const n = Math.round((+v || 0) * 100) / 100, neg = n < 0, a = Math.abs(n);
  const show = cents || a % 1 ? a.toLocaleString('en-AU', {minimumFractionDigits:2, maximumFractionDigits:2}) : a.toLocaleString('en-AU');
  return (neg ? '−$' : '$') + show; };
const num = v => +v || 0;
const MON = m => F.MONTHS[+m.slice(5,7) - 1].slice(0,3);
const monthsOf = a => { if(Array.isArray(a.months) && a.months.length) return a.months.slice().sort(); const f = a.month || (a.date || '').slice(0,7), t = a.monthTo || f, out = []; if(!f) return out;
  let [y, m] = f.split('-').map(Number); for(let k = 0; k < 36; k++){ const id = y + '-' + String(m).padStart(2,'0'); out.push(id); if(id >= t) break; m++; if(m > 12){ m = 1; y++; } } return out; };
const nextM = m => { let [y, k] = m.split('-').map(Number); k++; if(k > 12){ k = 1; y++; } return y + '-' + String(k).padStart(2,'0'); };
const periodText = a => { const ms = monthsOf(a); if(!ms.length) return nice(a.date); const f = ms[0], t = ms[ms.length-1];
  if(ms.some((m, i) => i && nextM(ms[i-1]) !== m)) return ms.map(MON).join(', ');
  return f === t ? MON(f) + (f.slice(0,4) !== actualYear ? ' ' + f.slice(0,4) : '') : MON(f) + '–' + MON(t) + (t.slice(0,4) !== actualYear ? ' ' + t.slice(0,4) : ''); };
const actYear = a => { const ms = monthsOf(a); return (ms.length ? ms[ms.length-1] : a.date || '').slice(0,4); };
const r2 = v => Math.round(v * 100) / 100;

/* ---------- State ---------- */
let user = null, view = 'pay', who = 'N', editing = false, billTab = 'all', actualYear = String(new Date().getFullYear());
let D = {bills:[], actuals:[], lines:[], income:[], biz:[], goals:[], goallog:[], ticks:{}, meta:{}};
const META = () => ({...SEED.META, ...(D.meta.settings || {})});

/* fortnights run from pay day (17 Dec 2026, then every 14 days) */
function fnStart(date = TODAY()){ const a = META().payAnchor || '2026-12-17'; const k = Math.floor(daysBetween(a, date) / 14); return addDays(a, k * 14); }

/* ---------- Saving ---------- */
const saveErr = () => toast('Saved on this device. It will sync when you’re back online.');
const put = (c, it) => F.put(c, it).catch(saveErr);
const patch = (c, id, d) => F.patch(c, id, d).catch(saveErr);

/* ---------- Totals and checks ---------- */
const income = p => D.income.filter(i => i.who === p).reduce((t, i) => t + num(i.amt), 0);
const allocated = (p, g) => D.lines.filter(l => !g || l.group === g).reduce((t, l) => t + num(l[p]), 0);
const billsNeed = () => D.bills.reduce((t, b) => t + perFn(b), 0);
const billsPot = () => D.lines.filter(l => l.isBills).reduce((t, l) => t + num(l.N) + num(l.T), 0);
const housePot = () => D.lines.filter(l => l.isHouse).reduce((t, l) => t + num(l.N) + num(l.T), 0);
function loanFn(){ const l = META().loan || {}; if(!num(l.min)) return null; return l.freq === 'weekly' ? l.min * 52 / 26 : l.freq === 'fortnightly' ? +l.min : l.min * 12 / 26; }
function checks(){
  const out = [];
  [['N','Nathan'],['T','Thea']].forEach(([p, nm]) => { const l = r2(income(p) - allocated(p));
    out.push(l === 0 ? {ok:1, t:nm + ' balances', s:'Every dollar has a job.'}
      : {ok:0, t: l > 0 ? nm + ': ' + money(l) + ' without a job' : nm + ': over by ' + money(-l), s: l > 0 ? 'Give it a job, or add it to a goal.' : 'Take it off something, or the account will run short.'}); });
  const need = r2(billsNeed()), pot = r2(billsPot()), bd = r2(pot - need);
  out.push(bd >= 0 ? {ok:1, t:'Bills covered', s:money(pot) + ' put away for ' + money(need) + ' of bills (' + money(bd) + ' spare).'}
    : {ok:0, t:'Bills short by ' + money(-bd), s:money(pot) + ' put away, but your bills need ' + money(need) + ' a fortnight.'});
  const lf = loanFn(), h = housePot();
  if(lf === null) out.push({ok:0, q:1, t:'Add your home loan minimum', s:'Then House is checked against it.'});
  else out.push(h >= lf - 0.005 ? {ok:1, t:'Home loan covered', s:'House gets ' + money(h) + '; the minimum is ' + money(r2(lf)) + ' a fortnight (' + money(r2(h - lf)) + ' spare).'}
    : {ok:0, t:'House short by ' + money(r2(lf - h)), s:'The minimum is ' + money(r2(lf)) + ' a fortnight, but House only gets ' + money(h) + '.'});
  return out;
}
function loanWhatIf(){
  const l = META().loan || {}, h = housePot(), lf = loanFn(); if(!l.balance || !l.rate || lf === null || h <= lf) return '';
  const run = (pay, per) => { let b = +l.balance, n = 0, i = 0; const r = l.rate / 100 / per; while(b > 0 && n < 5000){ const it = b * r; i += it; b += it - pay; n++; } return {n, i}; };
  const base = run(l.freq === 'monthly' ? +l.min : lf, l.freq === 'monthly' ? 12 : 26), fast = run(h, 26);
  const y = Math.floor(fast.n / 26), m = Math.round((fast.n % 26) * 12 / 26), save = base.i - fast.i;
  return save > 0 ? `If all of House (${money(h)}) went on the loan each fortnight, it’d be paid off in about ${y} years ${m} months, roughly ${money(Math.round(save / 1000) * 1000)} less interest. An estimate only: check with your lender.` : '';
}

/* ---------- Goals ---------- */
const goalBal = g => num(g.start) + D.goallog.filter(x => x.goal === g.id).reduce((t, x) => t + num(x.amt), 0);
const goalPerFn = g => D.lines.reduce((t, l) => t + (l.goalN === g.id ? num(l.N) : 0) + (l.goalT === g.id ? num(l.T) : 0), 0);
function goalWhen(g){
  const b = goalBal(g), t = num(g.target), per = goalPerFn(g);
  if(!t) return 'Set a goal to see when you’ll get there';
  if(b >= t) return 'You made it! 🎉';
  if(!per) return 'Add a fortnightly amount on Pay day to start filling it';
  const n = Math.ceil((t - b) / per), d = parseD(fnStart()); d.setDate(d.getDate() + n * 14);
  return `About ${n} fortnight${n > 1 ? 's' : ''} to go: ${F.MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

/* ---------- Ticks (a fresh list every pay day) ---------- */
const ticksFor = fn => (D.ticks[fn] && D.ticks[fn].done) || {};
async function toggleTick(p, key){
  const fn = fnStart(), done = {...ticksFor(fn)}, k = p + ':' + key, on = !done[k], l = D.lines.find(x => x.id === key);
  if(on) done[k] = true; else delete done[k];
  D.ticks[fn] = {done}; render();
  put('budget_ticks', {id:fn, done});
  const gid = l && (p === 'N' ? l.goalN : l.goalT);
  if(gid){ const lid = `tick-${fn}-${p}-${key}`;
    if(on){ put('budget_goallog', {id:lid, goal:gid, amt:num(l[p]), date:TODAY(), note:'Pay day transfer'}); toast('+' + money(l[p]) + ' to ' + (D.goals.find(g => g.id === gid) || {}).name + ' ✨'); }
    else F.remove('budget_goallog', lid).catch(()=>{}); }
}

/* ---------- Little helpers ---------- */
function toast(msg){ let t = $('#toast'); if(!t){ t = document.createElement('div'); t.id = 'toast'; t.setAttribute('role','status'); document.body.appendChild(t); }
  t.textContent = msg; t.className = 'show'; clearTimeout(t._h); t._h = setTimeout(() => t.className = '', 2600); }
let sheetReturn = null;
function openSheet(title, html, onReady){ sheetReturn = document.activeElement; $('#sheetTitle').textContent = title; $('#sheetBody').innerHTML = html; $('#sheet').hidden = false; document.body.style.overflow = 'hidden'; onReady && onReady($('#sheetBody')); setTimeout(() => { const f = $('#sheetBody').querySelector('input,select,button'); f && f.focus(); }, 30); }
function closeSheet(){ $('#sheet').hidden = true; document.body.style.overflow = ''; if(sheetReturn && sheetReturn.focus) sheetReturn.focus(); }
const field = (id, label, value, type = 'text', extra = '') => `<label class="l" for="${id}">${label}</label><input class="f" id="${id}" type="${type}" value="${esc(value ?? '')}" ${type === 'number' ? 'inputmode="decimal" step="0.01" min="0"' : ''} ${extra}>`;
const select = (id, label, value, opts) => `<label class="l" for="${id}">${label}</label><select class="f" id="${id}">${opts.map(([v, t]) => `<option value="${esc(v)}" ${String(v) === String(value) ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
const STAR = '<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M32 6c2 14 6 18 20 20-14 2-18 6-20 20-2-14-6-18-20-20 14-2 18-6 20-20z"/></svg>';
const band = (cls, title, sub, right = '') => `<section class="hero"><div class="stripes ${cls}"></div><div class="scal"></div><div class="hero-in"><div><p class="kick">${title}</p>${sub}</div>${right}</div></section>`;

/* =====================================================================
   PAY DAY
   ===================================================================== */
function label(l, p){ return p === 'N' ? l.labelN : l.labelT; }
function acctText(l, p){ if(l.stays) return 'Stays in your own account'; const a = p === 'N' ? l.acctN : l.acctT; return a ? 'Transfer to ··' + a : 'Transfer'; }
function checksHTML(){
  const c = checks(), bad = c.filter(x => !x.ok && !x.q).length, l = META().loan || {}, wi = loanWhatIf();
  return `<div class="card checks"><h2 class="h">Checks <small>${bad ? bad + ' thing' + (bad > 1 ? 's' : '') + ' to look at' : 'all looking good'}</small></h2>
    ${c.map(x => `<div class="chk"><span class="dot ${x.ok ? 'ok' : x.q ? 'q' : 'bad'}" aria-hidden="true">${x.ok ? '✓' : x.q ? '?' : '!'}</span><span><b>${esc(x.t)}</b><span class="s">${esc(x.s)}</span></span></div>`).join('')}
    <div class="loan"><b>🏡 Home loan</b>
      <span class="s">Minimum ${l.min ? money(l.min, 1) + ' a ' + (l.freq === 'monthly' ? 'month' : l.freq === 'weekly' ? 'week' : 'fortnight') : 'not set'}${l.balance ? ` · ${money(l.balance, 1)} left at ${l.rate}% · ${l.years} yrs ${l.months} mths to go` : ''}</span>
      <button class="link" type="button" data-loan="1">Update loan details</button>
      ${wi ? (META().ideaHideUntil && META().ideaHideUntil > TODAY() ? `<p class="s" style="margin-top:8px">💡 Pay-off idea hidden until ${nice(META().ideaHideUntil)} · <button class="link" type="button" data-showidea="1">Show it</button></p>`
        : `<div class="idea"><p style="margin:0">💡 ${esc(wi)}</p><p class="s" style="margin:6px 0 0">Hide this for: <button class="link" type="button" data-hideidea="1">a month</button> · <button class="link" type="button" data-hideidea="6">6 months</button> · <button class="link" type="button" data-hideidea="12">a year</button></p></div>`) : ''}</div></div>`;
}
function lineRow(l, p, done){
  const amt = num(l[p]), k = p + ':' + l.id, on = !!done[k], gid = p === 'N' ? l.goalN : l.goalT, g = gid && D.goals.find(x => x.id === gid);
  return `<div class="row">
    ${editing ? '' : l.stays ? '<span class="tick ghost" aria-hidden="true"></span>' : `<button class="tick${on ? ' on' : ''}" type="button" data-tick="${p}|${l.id}" aria-pressed="${on}" aria-label="Moved ${esc(label(l, p))}">✓</button>`}
    <span class="grow"><b>${esc(label(l, p))}</b><span class="s">${esc(acctText(l, p))}${g ? ' · fills ' + esc(g.name) : ''}</span></span>
    ${editing ? `<input class="amt" type="number" inputmode="decimal" min="0" step="1" value="${amt}" data-amt="${p}|${l.id}" aria-label="${esc(label(l, p))} amount">`
      : `<b class="num">${money(amt)}</b>`}</div>`;
}
function renderPay(){
  const fn = fnStart(), done = ticksFor(fn), m = META(), ftb = addDays(fn, m.ftbDays || 2), nextFn = addDays(fn, 14);
  const seg = ['N','T','B'].map(k => `<button type="button" data-who="${k}" aria-pressed="${who === k}">${{N:'Nathan',T:'Thea',B:'Both'}[k]}</button>`).join('');
  const tools = `<div class="tools"><div class="seg" role="group" aria-label="Whose budget">${seg}</div>
    <button class="btn soft" type="button" id="editBtn" aria-pressed="${editing}">✏️ ${editing ? 'Done editing' : 'Edit amounts'}</button></div>`;
  const lines = D.lines.slice().sort((a, b) => a.order - b.order);
  let main = '';
  if(who !== 'B'){
    const p = who, inc = D.income.filter(i => i.who === p).sort((a, b) => a.order - b.order), left = r2(income(p) - allocated(p));
    const vis = g => lines.filter(l => l.group === g && (editing || num(l[p]) !== 0));
    const moved = lines.filter(l => !l.stays && num(l[p])).length, ticked = lines.filter(l => !l.stays && num(l[p]) && done[p + ':' + l.id]).length;
    main = band('pink', `Pay day ${nice(fn, true)} · ${p === 'N' ? 'Nathan' : 'Thea'}`,
      `<p class="big">${money(income(p))} in</p><span class="pill ${left === 0 ? 'good' : 'warn'}">${left === 0 ? '$0 left to give a job' : left > 0 ? money(left) + ' left to give a job' : 'Over by ' + money(-left)}</span>`,
      `<div class="prog"><b>${ticked} of ${moved}</b><span>transfers done</span></div>`)
      + `<h2 class="sec">Money in</h2><div class="card">${inc.map(i => `<div class="row"><span class="grow"><b>${esc(i.label)}</b><span class="s">${esc(i.ftb ? 'Centrelink · lands ' + nice(ftb, true) : i.sub || '')}</span></span>${editing ? `<input class="amt" type="number" inputmode="decimal" min="0" value="${num(i.amt)}" data-inc="${i.id}" aria-label="${esc(i.label)} amount">` : `<b class="num">${money(i.amt)}</b>`}</div>`).join('')}</div>
      <div class="two"><div><h2 class="sec">Needs <span data-live="needs-${p}">${money(allocated(p, 'need'))}</span></h2><div class="card">${vis('need').map(l => lineRow(l, p, done)).join('')}</div></div>
      <div><h2 class="sec">Wants <span data-live="wants-${p}">${money(allocated(p, 'want'))}</span></h2><div class="card lilac">${vis('want').map(l => lineRow(l, p, done)).join('')}</div></div></div>
      ${editing ? '<button class="btn line" type="button" id="addLine">+ Add a line</button>' : `<p class="script">tick each one as you move it · a fresh list on ${nice(nextFn)}</p>`}`;
  } else {
    const cell = (l, p) => editing ? `<input class="amt" type="number" inputmode="decimal" min="0" value="${num(l[p])}" data-amt="${p}|${l.id}" aria-label="${esc(label(l, p))}: ${p === 'N' ? 'Nathan' : 'Thea'}">` : `<span>${num(l[p]) ? money(l[p]) : '–'}</span>`;
    const tbl = (title, g, cls) => `<div class="card ${cls}"><div class="bt head"><span class="h3">${title}</span><span>Nathan</span><span>Thea</span><span>Together</span></div>
      ${lines.filter(l => l.group === g).map(l => `<div class="bt"><b>${esc(l.labelN === l.labelT ? l.labelN : l.labelN + ' / ' + l.labelT)}</b>${cell(l, 'N')}${cell(l, 'T')}<b class="tog" data-live="tog-${l.id}">${money(num(l.N) + num(l.T))}</b></div>`).join('')}
      <div class="bt total"><span>Total</span><span data-live="${g}-N">${money(allocated('N', g))}</span><span data-live="${g}-T">${money(allocated('T', g))}</span><span data-live="${g}-B">${money(allocated('N', g) + allocated('T', g))}</span></div></div>`;
    const incRows = D.income.slice().sort((a, b) => a.order - b.order).map(i => `<div class="bt"><b>${esc(i.label)}</b><span>${i.who === 'N' ? money(i.amt) : '–'}</span><span>${i.who === 'T' ? money(i.amt) : '–'}</span><b class="tog">${money(i.amt)}</b></div>`).join('');
    main = band('pink', `Side by side · pay day ${nice(fn, true)}`, `<p class="big">${money(income('N') + income('T'))} in</p><p class="sub">Nathan ${money(income('N'))} · Thea ${money(income('T'))}</p>`)
      + `<div class="card"><div class="bt head"><span class="h3">Money in</span><span>Nathan</span><span>Thea</span><span>Together</span></div>${incRows}
         <div class="bt total"><span>Left to give a job</span><span data-live="left-N">${money(income('N') - allocated('N'))}</span><span data-live="left-T">${money(income('T') - allocated('T'))}</span><span></span></div></div>
         ${tbl('Needs', 'need', '')}${tbl('Wants', 'want', 'lilac')}
         ${editing ? '<button class="btn line" type="button" id="addLine">+ Add a line</button>' : ''}`;
  }
  // history of past fortnights
  const past = Object.keys(D.ticks).filter(k => k < fn).sort().reverse().slice(0, 4);
  const hist = past.length ? `<details class="card hist"><summary>Past fortnights</summary>${past.map(k => `<div class="row"><span class="grow">Pay day ${nice(k, true)}</span><b>${Object.keys(ticksFor(k)).length} ticked</b></div>`).join('')}</details>` : '';
  return `${tools}<div class="split"><div class="mainc">${main}${hist}</div><aside id="checks">${checksHTML()}</aside></div>`;
}
function liveRefresh(){
  const set = (k, v) => document.querySelectorAll(`[data-live="${k}"]`).forEach(e => e.textContent = v);
  ['N','T'].forEach(p => { set('needs-' + p, money(allocated(p, 'need'))); set('wants-' + p, money(allocated(p, 'want'))); set('left-' + p, money(income(p) - allocated(p)));
    ['need','want'].forEach(g => set(g + '-' + p, money(allocated(p, g)))); });
  ['need','want'].forEach(g => set(g + '-B', money(allocated('N', g) + allocated('T', g))));
  D.lines.forEach(l => set('tog-' + l.id, money(num(l.N) + num(l.T))));
  const c = $('#checks'); if(c) c.innerHTML = checksHTML();
  const pill = document.querySelector('.pill'); if(pill && who !== 'B'){ const left = r2(income(who) - allocated(who)); pill.className = 'pill ' + (left === 0 ? 'good' : 'warn'); pill.textContent = left === 0 ? '$0 left to give a job' : left > 0 ? money(left) + ' left to give a job' : 'Over by ' + money(-left); }
}
function loanSheet(){
  const l = META().loan || {};
  openSheet('Home loan', `${field('lMin', 'Minimum repayment ($)', l.min, 'number')}${select('lFreq', 'How often', l.freq || 'monthly', [['weekly','Weekly'],['fortnightly','Fortnightly'],['monthly','Monthly']])}
    ${field('lBal', 'Amount left on the loan ($)', l.balance, 'number')}${field('lRate', 'Interest rate (%)', l.rate, 'number')}
    <div class="two"><div>${field('lY', 'Years left', l.years, 'number')}</div><div>${field('lM', 'Months', l.months, 'number')}</div></div>
    <p class="note">House is checked against the minimum every time the budget changes.</p><button class="btn wide" type="button" id="lSave">Save</button>`, b => {
    b.querySelector('#lSave').onclick = () => { const g = id => b.querySelector('#' + id).value;
      const loan = {min:num(g('lMin')), freq:g('lFreq'), balance:num(g('lBal')), rate:num(g('lRate')), years:num(g('lY')), months:num(g('lM')), asOf:TODAY()};
      D.meta.settings = {...META(), loan}; put('budget_meta', {...META(), id:'settings'}); closeSheet(); render(); toast('Loan saved ✓'); }; });
}
function addLineSheet(){
  openSheet('Add a line', `${field('nl', 'Name', '')}${select('ng', 'Group', 'want', [['need','Need'],['want','Want']])}
    <div class="two"><div>${field('nN', 'Nathan ($)', '0', 'number')}</div><div>${field('nT', 'Thea ($)', '0', 'number')}</div></div>
    ${field('na', 'Account ends in (optional)', '')}
    ${select('ngoal', 'Fills a goal? (optional)', '', [['', 'No'], ...D.goals.map(g => [g.id, g.name])])}
    <label class="chkl"><input type="checkbox" id="nstay"> Stays in our own account (spending money)</label>
    <button class="btn wide" type="button" id="nSave">Add</button>`, b => {
    b.querySelector('#nSave').onclick = () => { const g = id => b.querySelector('#' + id).value, name = g('nl').trim(); if(!name) return toast('Give it a name');
      const goal = g('ngoal'), l = {id:F.uid('l'), group:g('ng'), labelN:name, labelT:name, N:num(g('nN')), T:num(g('nT')), acctN:g('na'), acctT:g('na'), stays:b.querySelector('#nstay').checked, order:(Math.max(0, ...D.lines.map(x => x.order || 0)) + 1)};
      if(goal){ if(l.N) l.goalN = goal; if(l.T) l.goalT = goal; }
      put('budget_lines', l); closeSheet(); toast('Added ✓'); }; });
}

/* =====================================================================
   BILLS
   ===================================================================== */
const CAT = {need:['Need','#6B2F35'], like:['Like','#E6A3B6'], want:['Want','#AEBAD6']};
function renderBills(){
  const tot = c => D.bills.filter(b => !c || b.cat === c).reduce((t, b) => t + perFn(b), 0), pot = billsPot(), need = billsNeed();
  const tabs = [['all','All'],['need','Needs'],['like','Likes'],['want','Wants']].map(([k, n]) => `<button type="button" data-btab="${k}" aria-pressed="${billTab === k}">${n} · ${money(tot(k === 'all' ? '' : k), 1)}</button>`).join('');
  const rows = D.bills.filter(b => billTab === 'all' || b.cat === billTab).sort((a, b) => ['need','want','like'].indexOf(a.cat) - ['need','want','like'].indexOf(b.cat) || a.order - b.order);
  const act = b => { const y = D.actuals.filter(a => a.bill === b.id && a.date.startsWith(actualYear)).reduce((t, a) => t + num(a.amount), 0); return y ? money(y, 1) : '–'; };
  return band('lil', 'Bills · put away each fortnight', `<p class="big">${money(need, 1)}</p><p class="sub">Your budget puts away ${money(pot, 1)}: ${pot >= need ? money(pot - need, 1) + ' spare' : money(need - pot, 1) + ' short'}.</p>`, `<button class="btn" type="button" data-bill="new">+ Add a bill</button>`)
    + `<div class="chips" role="group" aria-label="Show">${tabs}</div>
    <div class="card tablewrap"><table><thead><tr><th scope="col">Bill</th><th scope="col">Type</th><th scope="col">Amount · how often</th><th scope="col" class="r">Per fortnight</th><th scope="col" class="r wide-only">Actual ${actualYear}</th></tr></thead><tbody>
    ${rows.map(b => `<tr data-bill="${b.id}" tabindex="0" aria-label="Edit ${esc(b.name)}"><td><b>${esc(b.name)}</b><span class="s">${esc(b.who || '')}${b.note ? ' · ' + esc(b.note) : ''}${b.due ? ' · due ' + nice(b.due) : ''}</span></td><td><span class="tag ${b.cat}">${CAT[b.cat][0]}</span></td><td>${money(b.amount, b.amount % 1)} · ${freqLabel(b.freq)}</td><td class="r"><b>${money(perFn(b), 1)}</b></td><td class="r wide-only">${act(b)}</td></tr>`).join('')}
    </tbody></table></div><p class="note">Tap a bill to change it, add a due date, or turn on actual tracking.</p>`;
}
function billSheet(id){
  const b = id === 'new' ? {id:F.uid('b'), name:'', who:'Both', cat:'need', amount:'', freq:'yearly', order:(Math.max(0, ...D.bills.map(x => x.order || 0)) + 1)} : {...D.bills.find(x => x.id === id)};
  openSheet(id === 'new' ? 'Add a bill' : b.name, `${field('bn', 'Name', b.name)}${field('bw', 'Who it’s for', b.who)}
    ${select('bc', 'Type', b.cat, [['need','Need'],['like','Like'],['want','Want']])}
    <div class="two"><div>${field('ba', 'Amount ($)', b.amount, 'number')}</div><div>${select('bf', 'How often', b.freq, FREQS.map(f => [f[0], f[1]]))}</div></div>
    <p class="note" id="bper"></p>
    ${field('bd', 'Next due date (optional)', b.due || '', 'date')}${field('bnote', 'Note (optional)', b.note || '')}
    <label class="chkl"><input type="checkbox" id="bt" ${b.track ? 'checked' : ''}> Track actual bills (like electricity or the vet)</label>
    <label class="chkl"><input type="checkbox" id="bu" ${b.usage ? 'checked' : ''}> It’s a usage bill: estimate the year from the months paid so far</label>
    <label class="chkl"><input type="checkbox" id="bp" ${b.pot ? 'checked' : ''}> Spending pot: log each booking (like massages)</label>
    <div class="row gap"><button class="btn" type="button" id="bSave">Save</button>${id !== 'new' ? '<button class="btn line" type="button" id="bDel">Delete</button>' : ''}</div>`, body => {
    const g = k => body.querySelector('#' + k), upd = () => g('bper').textContent = num(g('ba').value) ? `That’s ${money(num(g('ba').value) * perYear(g('bf').value) / 26, 1)} a fortnight, ${money(num(g('ba').value) * perYear(g('bf').value), 1)} a year.` : '';
    g('ba').oninput = upd; g('bf').onchange = upd; upd();
    g('bSave').onclick = () => { const name = g('bn').value.trim(); if(!name) return toast('Give it a name');
      put('budget_bills', {...b, name, who:g('bw').value, cat:g('bc').value, amount:num(g('ba').value), freq:g('bf').value, due:g('bd').value || null, note:g('bnote').value, track:g('bt').checked || g('bu').checked, usage:g('bu').checked, pot:g('bp').checked}); closeSheet(); toast('Saved ✓'); };
    const del = g('bDel'); if(del) del.onclick = () => { if(confirm('Delete ' + b.name + '?')){ F.remove('budget_bills', b.id); closeSheet(); toast('Deleted'); } };
  });
}

/* =====================================================================
   ACTUALS + POTS
   ===================================================================== */
function trackInfo(b){
  const share = a => { const ms = monthsOf(a); return ms.length ? ms.filter(m => m.startsWith(actualYear)).length / ms.length : (actYear(a) === actualYear ? 1 : 0); };
  const logs = D.actuals.filter(a => a.bill === b.id && share(a) > 0).sort((x, y) => (monthsOf(x)[0] || x.date) < (monthsOf(y)[0] || y.date) ? -1 : 1);
  const spent = logs.reduce((t, a) => t + num(a.amount) * share(a), 0), budget = yearly(b);
  const covered = new Set(logs.flatMap(a => monthsOf(a)).filter(m => m.startsWith(actualYear))).size;
  // usage bills (power, gas, water): estimate the whole year from the months paid for so far
  const projected = b.usage && covered && covered < 12 ? spent / covered * 12 : spent;
  // "Keep it and be mindful" hides the suggestion for that year, and for the next year until all its bills are in
  const Y = +actualYear, kept = num(b.keptYear), yearDone = b.usage ? covered >= 12 : new Date().getFullYear() > Y;
  const hidden = kept && (Y <= kept || (Y === kept + 1 && !yearDone));
  const suggest = !hidden && projected > budget * 1.005 ? Math.ceil(projected / 50) * 50 : 0;
  return {logs, spent, budget, covered, projected, suggest, hidden: hidden && projected > budget * 1.005, pct: budget ? Math.round(spent / budget * 100) : 0};
}
function renderActuals(){
  const tracked = D.bills.filter(b => b.track), pots = D.bills.filter(b => b.pot);
  const years = [...new Set([String(new Date().getFullYear()), ...D.actuals.map(actYear)])].filter(Boolean).sort().reverse();
  const card = b => { const t = trackInfo(b), over = t.spent > t.budget, maxV = Math.max(1, ...t.logs.map(a => num(a.amount)));
    return `<div class="card track"><div class="row"><span class="grow"><b class="h3">${esc(b.name)}</b><span class="s">${money(t.spent, 1)} of ${money(t.budget)}${b.usage ? ` · ${t.covered} of 12 months paid` : ` · ${t.logs.length} bill${t.logs.length === 1 ? '' : 's'}`}${b.usage && t.covered && t.covered < 12 ? ` · heading for about ${money(Math.round(t.projected))}` : ''}</span></span><span class="pill ${over ? 'warn' : 'good'}">${t.pct}%</span></div>
      <div class="bar"><i style="width:${Math.min(100, t.pct)}%" class="${over ? 'over' : ''}"></i></div>
      ${t.logs.length ? `<div class="bars" aria-label="Each bill">${t.logs.map(a => `<button type="button" class="barb" data-editlog="${a.id}" aria-label="${money(a.amount, 1)} for ${periodText(a)}. Tap to change"><i style="height:${Math.round(num(a.amount) / maxV * 56) + 6}px"></i><b>${money(a.amount)}</b><span>${periodText(a)}</span></button>`).join('')}</div>` : ''}
      ${t.suggest ? `<div class="sugg"><p><b>Trending over.</b> Suggested: budget ${money(t.suggest)} a year (${money(t.suggest / 26, 1)} a fortnight).</p><div class="row gap"><button class="btn" type="button" data-usesug="${b.id}|${t.suggest}">Use ${money(t.suggest)}</button><button class="btn line" type="button" data-keep="${b.id}">Keep it and be mindful</button></div></div>` : ''}
      ${t.hidden ? `<p class="s">You chose to keep ${money(t.budget)} and be mindful. <button class="link" type="button" data-unkeep="${b.id}">Show the suggestion</button></p>` : ''}
      <button class="btn soft" type="button" data-log="${b.id}">+ Log a ${esc(b.name.toLowerCase())} bill</button>${t.logs.length ? '<span class="s" style="margin-top:6px">Tap a bar to change it.</span>' : ''}</div>`; };
  const potCard = b => { const t = trackInfo(b), people = String(b.people || '').split(',').map(s => s.trim()).filter(Boolean);
    const by = people.map(p => [p, t.logs.filter(a => a.who === p).reduce((s, a) => s + num(a.amount), 0)]);
    const left = t.budget - t.spent;
    return `<div class="card pot"><div class="row"><span class="grow"><b class="h3">${esc(b.name)}</b><span class="s">${money(t.spent, 1)} of ${money(t.budget)} used · ${left >= 0 ? money(left, 1) + ' left' : money(-left, 1) + ' over'}</span></span><button class="btn soft sm" type="button" data-log="${b.id}">+ Log one</button></div>
      <div class="bar"><i style="width:${Math.min(100, t.pct)}%" class="${t.spent > t.budget ? 'over' : ''}"></i></div>
      ${by.length ? `<p class="s">${by.map(([p, v]) => esc(p) + ' ' + money(v)).join(' · ')}</p>` : ''}
      ${t.pct >= 80 && t.spent <= t.budget ? '<p class="s warnt">Nearly used up for the year.</p>' : ''}</div>`; };
  return band('blue', 'Actual bills · ' + actualYear, `<p class="sub">Log each bill under the month it’s for (not the date it arrives), and it goes against that year’s budget, so you can see what’s creeping up.</p>`,
      years.length > 1 ? `<label class="sr" for="yr">Year</label><select class="f yr" id="yr">${years.map(y => `<option ${y === actualYear ? 'selected' : ''}>${y}</option>`).join('')}</select>` : '')
    + `<div class="grid">${tracked.map(card).join('') || '<p class="note">No bills tracked yet. Turn tracking on for a bill in Bills.</p>'}</div>
    <h2 class="sec">Spending pots</h2><p class="note">Log each booking and see what’s left for the year.</p><div class="grid">${pots.map(potCard).join('')}</div>`;
}
function logSheet(billId, actualId){
  const a0 = actualId ? D.actuals.find(x => x.id === actualId) : null, b = D.bills.find(x => x.id === (a0 ? a0.bill : billId)); if(!b) return;
  const people = String(b.people || '').split(',').map(s => s.trim()).filter(Boolean);
  const last = (() => { const d = new Date(); d.setDate(1); if(b.usage) d.setMonth(d.getMonth() - 1); return F.isoDate(d).slice(0,7); })();
  const picked = new Set(a0 ? monthsOf(a0) : [last]);
  const thisY = new Date().getFullYear(), years = [...new Set([thisY - 1, thisY, ...[...picked].map(m => +m.slice(0,4))])].sort();
  const chips = () => years.map(y => `<div class="mrow"><span class="my">${y}</span><div class="mchips">${F.MONTHS.map((n, i) => { const id = y + '-' + String(i + 1).padStart(2,'0');
      return `<button type="button" class="mchip" data-m="${id}" aria-pressed="${picked.has(id)}" aria-label="${n} ${y}">${n.slice(0,3)}</button>`; }).join('')}</div></div>`).join('');
  const title = a0 ? 'Edit ' + b.name.toLowerCase() + ' bill' : b.pot ? 'Log ' + b.name.toLowerCase() : 'Log a ' + b.name.toLowerCase() + ' bill';
  openSheet(title, `${field('aa', 'Amount ($)', a0 ? a0.amount : '', 'number')}
    <p class="l" id="mlab">${b.usage ? 'Which month’s usage is it for?' : 'Which month is it for?'} <span class="s" style="display:inline;font-weight:500">Tap every month it covers.</span></p>
    <div id="mpick" role="group" aria-labelledby="mlab">${chips()}</div><p class="s" id="msum"></p>
    ${field('ad', 'Paid on (optional)', a0 ? a0.date : TODAY(), 'date')}
    ${people.length ? select('aw', 'Who', a0 && a0.who || people[0], people.map(p => [p, p])) : ''}${field('an', 'Note (optional)', a0 ? a0.note || '' : '')}
    <div class="row gap"><button class="btn" type="button" id="aSave">Save</button>${a0 ? '<button class="btn line" type="button" id="aDel">Delete</button>' : ''}</div>`, body => {
    const g = k => body.querySelector('#' + k);
    const sum = () => { const ms = [...picked].sort(); g('msum').textContent = ms.length ? 'For ' + periodText({months:ms}) + (ms.some(m => m.slice(0,4) !== ms[0].slice(0,4)) ? ' (' + ms[0].slice(0,4) + '–' + ms[ms.length-1].slice(0,4) + ')' : ' ' + ms[0].slice(0,4)) : 'Pick at least one month'; };
    g('mpick').onclick = e => { const c = e.target.closest('[data-m]'); if(!c) return; const m = c.dataset.m; picked.has(m) ? picked.delete(m) : picked.add(m); c.setAttribute('aria-pressed', picked.has(m)); sum(); };
    sum();
    g('aSave').onclick = () => { const amt = num(g('aa').value); if(!amt) return toast('Add the amount'); if(!picked.size) return toast('Pick the month it’s for');
      const ms = [...picked].sort(), it = {...(a0 || {}), id:a0 ? a0.id : F.uid('a'), bill:b.id, amount:amt, months:ms, month:ms[0], monthTo:ms[ms.length-1], date:g('ad').value || TODAY(), note:g('an').value}; if(g('aw')) it.who = g('aw').value;
      put('budget_actuals', it); if(actYear(it) !== actualYear){ actualYear = actYear(it); } closeSheet(); toast(a0 ? 'Saved ✓' : 'Logged for ' + periodText(it) + ' ✓'); render(); };
    const del = g('aDel'); if(del) del.onclick = () => { if(confirm(`Delete the ${money(a0.amount, 1)} bill for ${periodText(a0)}?`)){ F.remove('budget_actuals', a0.id); closeSheet(); toast('Deleted'); } };
  });
}

/* =====================================================================
   GOALS
   ===================================================================== */
function jarSVG(pct, colour){
  const y = 146 - Math.round(124 * Math.min(100, pct) / 100), c = {pink:['#E6A3B6','#C9738F'], olive:['#B5B868','#7A7A2E'], lilac:['#D6C8E0','#A994BD'], blue:['#AEBAD6','#7F8FB8']}[colour] || ['#E6A3B6','#C9738F'];
  return `<svg class="jar" viewBox="0 0 110 150" aria-hidden="true"><defs><clipPath id="jc-${colour}-${pct}"><path d="M18 34c0-6 4-8 4-12h66c0 4 4 6 4 12v100c0 8-6 12-14 12H32c-8 0-14-4-14-12z"/></clipPath></defs>
    <g clip-path="url(#jc-${colour}-${pct})"><rect x="0" y="${y}" width="110" height="150" fill="${c[0]}"/><path d="M0 ${y}q14 -6 28 0t28 0t28 0t28 0v8H0z" fill="${c[1]}"/></g>
    <path class="jo" d="M18 34c0-6 4-8 4-12h66c0 4 4 6 4 12v100c0 8-6 12-14 12H32c-8 0-14-4-14-12z" fill="none" stroke-width="3"/><rect class="lid" x="16" y="8" width="78" height="14" rx="5"/></svg>`;
}
function renderGoals(){
  const gs = D.goals.slice().sort((a, b) => a.order - b.order);
  const jar = g => { const b = goalBal(g), t = num(g.target), pct = t ? Math.min(100, Math.round(b / t * 100)) : 0, per = goalPerFn(g);
    const log = D.goallog.filter(x => x.goal === g.id).sort((a, b) => (b.date || '').localeCompare(a.date || '')).slice(0, 3);
    return `<div class="card goal"><div class="gtop">${jarSVG(pct, g.colour)}<div class="grow"><p class="kick">${esc(g.e || '')} ${esc(g.name)}</p><p class="big">${money(b, b % 1)}</p>
        <p class="s">${t ? 'of ' + money(t) + ' · ' + pct + '%' : 'no goal set yet'}${per ? ' · +' + money(per) + ' a fortnight' : ''}</p>${g.note ? `<p class="s">${esc(g.note)}</p>` : ''}<p class="script">${esc(goalWhen(g))}</p></div></div>
      <div class="miles">${[25, 50, 75, 100].map(m => `<span class="${t && pct >= m ? 'got' : ''}">${STAR}${m}%</span>`).join('')}</div>
      ${log.length ? `<div class="glog">${log.map(x => `<div class="row"><span class="grow">${esc(x.note || '')} · ${nice(x.date)}</span><b>${num(x.amt) >= 0 ? '+' : ''}${money(x.amt, x.amt % 1)}</b></div>`).join('')}</div>` : ''}
      <div class="row gap wrap"><button class="btn sm" type="button" data-gadd="${g.id}">+ Add money</button><button class="btn line sm" type="button" data-gtake="${g.id}">− Spent from it</button><button class="link" type="button" data-gedit="${g.id}">Edit</button></div></div>`; };
  return band('blue', 'Goals', `<p class="sub">Savings jars that fill up each time you tick the transfer on pay day.</p>`, `<button class="btn" type="button" data-gedit="new">+ New goal</button>`)
    + `<div class="grid">${gs.map(jar).join('')}</div>`;
}
function goalMoneySheet(id, sign){
  const g = D.goals.find(x => x.id === id); if(!g) return;
  openSheet((sign > 0 ? 'Add to ' : 'Spent from ') + g.name, `${field('gm', 'Amount ($)', '', 'number')}${field('gn', 'Note (optional)', sign > 0 ? 'Extra money' : 'Spent from it')}<button class="btn wide" type="button" id="gmS">Save</button>`, b => {
    b.querySelector('#gmS').onclick = () => { const a = num(b.querySelector('#gm').value); if(!a) return toast('Add the amount');
      put('budget_goallog', {id:F.uid('g'), goal:id, amt:sign * a, date:TODAY(), note:b.querySelector('#gn').value}); closeSheet(); toast(sign > 0 ? 'Added ✨' : 'Noted ✓'); }; });
}
function goalEditSheet(id){
  const g = id === 'new' ? {id:F.uid('goal'), name:'', e:'⭐', start:0, target:0, colour:'pink', order:(Math.max(0, ...D.goals.map(x => x.order || 0)) + 1)} : {...D.goals.find(x => x.id === id)};
  const bal = id === 'new' ? 0 : goalBal(g);
  openSheet(id === 'new' ? 'New goal' : 'Edit ' + g.name, `${field('ge', 'Emoji', g.e)}${field('gnm', 'Name', g.name)}${field('gb', 'In the account now ($)', r2(bal), 'number')}${field('gt', 'Goal ($)', g.target || '', 'number')}
    ${select('gc', 'Jar colour', g.colour, [['pink','Pink'],['lilac','Lilac'],['blue','Blue'],['olive','Olive']])}
    <p class="note">To fill it every pay day, link it to a line on Pay day (Edit amounts → + Add a line).</p>
    <div class="row gap"><button class="btn" type="button" id="gS">Save</button>${id !== 'new' ? '<button class="btn line" type="button" id="gD">Delete</button>' : ''}</div>`, b => {
    const v = k => b.querySelector('#' + k).value;
    b.querySelector('#gS').onclick = () => { const name = v('gnm').trim(); if(!name) return toast('Give it a name');
      const logged = D.goallog.filter(x => x.goal === g.id).reduce((t, x) => t + num(x.amt), 0);
      put('budget_goals', {...g, name, e:v('ge'), target:num(v('gt')), colour:v('gc'), start:r2(num(v('gb')) - logged)}); closeSheet(); toast('Saved ✓'); };
    const d = b.querySelector('#gD'); if(d) d.onclick = () => { if(confirm('Delete ' + g.name + '?')){ F.remove('budget_goals', g.id); closeSheet(); } };
  });
}

/* =====================================================================
   COMING UP
   ===================================================================== */
function renderComing(){
  const today = TODAY(), due = D.bills.filter(b => b.due).sort((a, b) => a.due < b.due ? -1 : 1);
  const needDate = D.bills.filter(b => !b.due && perYear(b.freq) <= 4 && yearly(b) >= 40).sort((a, b) => yearly(b) - yearly(a));
  const cancels = D.biz.filter(z => z.status === 'cancel').sort((a, b) => (a.cancelBy || '9') < (b.cancelBy || '9') ? -1 : 1);
  const when = d => { const n = daysBetween(today, d); return n < 0 ? `${-n} day${n === -1 ? '' : 's'} overdue` : n === 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days`; };
  return band('pink', 'Coming up', `<p class="sub">The big ones, so nothing catches you out. Bills due in the next 3 days also show on your dashboard To do list, and ticking them there rolls them on too.</p>`)
    + `<div class="two"><div><h2 class="sec">Due dates</h2><div class="card">${due.length ? due.map(b => `<div class="row"><span class="grow"><b>${esc(b.name)}</b><span class="s">${money(b.amount, b.amount % 1)} · ${nice(b.due, true)} · ${when(b.due)}</span></span><button class="btn soft sm" type="button" data-paid="${b.id}">Paid ✓</button></div>`).join('') : '<p class="note">No due dates yet. Add them below and they’ll roll on to the next one each time you tap Paid.</p>'}</div>
      <h2 class="sec">Add a due date</h2><div class="card">${needDate.map(b => `<div class="row"><span class="grow"><b>${esc(b.name)}</b><span class="s">${money(b.amount, b.amount % 1)} · ${freqLabel(b.freq).toLowerCase()}</span></span><button class="link" type="button" data-bill="${b.id}">Add date</button></div>`).join('') || '<p class="note">All the big ones have dates. 🎉</p>'}</div></div>
      <div><h2 class="sec">Johnst Creative: to cancel</h2><div class="card olive">${cancels.map(z => `<div class="row"><span class="grow"><b>${esc(z.name)}</b><span class="s">${money(z.amount)} ${freqLabel(z.freq).toLowerCase()}${z.note ? ' · ' + esc(z.note) : ''}</span></span><b class="r">${z.cancelBy ? 'by ' + nice(z.cancelBy) + `<span class="s">${when(z.cancelBy)}</span>` : ''}</b></div>`).join('') || '<p class="note">Nothing to cancel.</p>'}</div></div></div>`;
}

/* =====================================================================
   JOHNST CREATIVE
   ===================================================================== */
function renderBusiness(){
  const act = D.biz.filter(z => z.status === 'active'), groups = [...new Set(act.map(z => z.group))];
  const total = act.reduce((t, z) => t + perMonth(z), 0), cancels = D.biz.filter(z => z.status === 'cancel'), off = D.biz.filter(z => z.status === 'off');
  const row = z => `<div class="row" data-biz="${z.id}" tabindex="0"><span class="grow"><b>${esc(z.name)}</b><span class="s">${money(z.amount, z.amount % 1)} · ${freqLabel(z.freq).toLowerCase()}${z.note ? ' · ' + esc(z.note) : ''}${z.cancelBy ? ' · cancel by ' + nice(z.cancelBy) : ''}</span></span><b class="num">${z.status === 'active' ? money(perMonth(z), 1) : ''}</b></div>`;
  return band('olive', 'Johnst Creative · put aside each month', `<p class="big">${money(total, 1)}</p><p class="sub">for the business bills, worked out from each one’s frequency.</p>`, `<button class="btn" type="button" data-biz="new">+ Add a bill</button>`)
    + `<div class="grid">${groups.map(g => { const items = act.filter(z => z.group === g).sort((a, b) => a.order - b.order);
        return `<div class="card"><div class="row ghead"><b class="h3">${esc(g)}</b><b>${money(items.reduce((t, z) => t + perMonth(z), 0), 1)}</b></div>${items.map(row).join('')}</div>`; }).join('')}
      ${cancels.length ? `<div class="card olive"><div class="row ghead"><b class="h3">To cancel</b></div>${cancels.map(row).join('')}</div>` : ''}
      ${off.length ? `<div class="card"><div class="row ghead"><b class="h3">Stopped</b></div>${off.map(row).join('')}</div>` : ''}</div><p class="note">Tap a bill to change it.</p>`;
}
function bizSheet(id){
  const z = id === 'new' ? {id:F.uid('z'), group:'Software & subscriptions', name:'', amount:'', freq:'monthly', status:'active', order:(Math.max(0, ...D.biz.map(x => x.order || 0)) + 1)} : {...D.biz.find(x => x.id === id)};
  const groups = [...new Set([...D.biz.filter(x => x.status === 'active').map(x => x.group), z.group])].filter(g => g && g !== 'To cancel' && g !== 'Stopped');
  openSheet(id === 'new' ? 'Add a business bill' : z.name, `${field('zn', 'Name', z.name)}<div class="two"><div>${field('za', 'Amount ($)', z.amount, 'number')}</div><div>${select('zf', 'How often', z.freq, FREQS.map(f => [f[0], f[1]]))}</div></div>
    ${select('zg', 'Group', z.group, groups.map(g => [g, g]))}${select('zs', 'Status', z.status, [['active','Active'],['cancel','To cancel'],['off','Stopped']])}
    ${field('zc', 'Cancel by (optional)', z.cancelBy || '', 'date')}${field('zno', 'Note (optional)', z.note || '')}
    <div class="row gap"><button class="btn" type="button" id="zS">Save</button>${id !== 'new' ? '<button class="btn line" type="button" id="zD">Delete</button>' : ''}</div>`, b => {
    const v = k => b.querySelector('#' + k).value;
    b.querySelector('#zS').onclick = () => { const name = v('zn').trim(); if(!name) return toast('Give it a name');
      put('budget_biz', {...z, name, amount:num(v('za')), freq:v('zf'), group:v('zs') === 'active' ? v('zg') : v('zs') === 'cancel' ? 'To cancel' : 'Stopped', keepGroup:v('zg'), status:v('zs'), cancelBy:v('zc') || null, note:v('zno')}); closeSheet(); toast('Saved ✓'); };
    const d = b.querySelector('#zD'); if(d) d.onclick = () => { if(confirm('Delete ' + z.name + '?')){ F.remove('budget_biz', z.id); closeSheet(); } };
  });
}

/* =====================================================================
   Render, navigation, events
   ===================================================================== */
function render(){
  if(!user) return;
  document.querySelectorAll('[data-go]').forEach(b => b.setAttribute('aria-current', b.dataset.go === view ? 'page' : 'false'));
  const html = {pay:renderPay, bills:renderBills, actuals:renderActuals, goals:renderGoals, coming:renderComing, business:renderBusiness}[view]();
  const y = window.scrollY; $('#app').innerHTML = html; window.scrollTo(0, y);
  $('#foot').innerHTML = `${F.DEMO ? 'Demo: nothing is saved' : esc(user.email)} · ${F.stylePicker()} · <button class="link" type="button" id="out">Sign out</button>`;
}
function go(v){ view = VIEWS.includes(v) ? v : 'pay'; if(location.hash !== '#' + view) history.replaceState(null, '', '#' + view); window.scrollTo(0, 0); render(); }
window.addEventListener('hashchange', () => go(location.hash.slice(1)));

document.addEventListener('click', e => {
  if(e.target.id === 'sheet') return closeSheet();
  const t = e.target.closest('button,a,tr[data-bill],div[data-biz]'); if(!t) return;
  const d = t.dataset;
  if(t.id === 'sheetClose' || d.close){ return closeSheet(); }
  if(d.go){ e.preventDefault(); return go(d.go); }
  if(d.who){ who = d.who; return render(); }
  if(t.id === 'editBtn'){ editing = !editing; return render(); }
  if(t.id === 'addLine') return addLineSheet();
  if(d.tick){ const [p, k] = d.tick.split('|'); return toggleTick(p, k); }
  if(d.loan) return loanSheet();
  if(d.btab){ billTab = d.btab; return render(); }
  if(d.bill) return billSheet(d.bill);
  if(d.log) return logSheet(d.log);
  if(d.editlog) return logSheet(null, d.editlog);
  if(d.usesug){ const [id, v] = d.usesug.split('|'), b = D.bills.find(x => x.id === id); if(b){ put('budget_bills', {...b, amount:r2(num(v) / perYear(b.freq))}); toast(`${b.name} now ${money(v)} a year ✓`); } return; }
  if(d.keep){ const b = D.bills.find(x => x.id === d.keep); if(b){ put('budget_bills', {...b, keptYear:+actualYear}); toast('Kept 💛 It won’t ask again until next year’s bills are all in'); } return; }
  if(d.unkeep){ const b = D.bills.find(x => x.id === d.unkeep); if(b){ put('budget_bills', {...b, keptYear:0}); } return; }
  if(d.hideidea){ const until = new Date(); until.setMonth(until.getMonth() + +d.hideidea); D.meta.settings = {...META(), ideaHideUntil:F.isoDate(until)}; put('budget_meta', {...META(), id:'settings'}); render(); return toast('Hidden until ' + nice(F.isoDate(until)) + ' 👍'); }
  if(d.showidea){ D.meta.settings = {...META(), ideaHideUntil:''}; put('budget_meta', {...META(), id:'settings'}); return render(); }
  if(d.gadd) return goalMoneySheet(d.gadd, 1);
  if(d.gtake) return goalMoneySheet(d.gtake, -1);
  if(d.gedit) return goalEditSheet(d.gedit);
  if(d.paid){ const b = D.bills.find(x => x.id === d.paid); if(b){ put('budget_bills', {...b, due:nextDue(b.due, b.freq), prevDue:b.due, paidOn:TODAY()}); toast(`Paid ✓ Next one: ${nice(nextDue(b.due, b.freq))}`); } return; }
  if(d.biz) return bizSheet(d.biz);
  if(d.stylePick){ F.saveStyle(user && user.email, d.stylePick); return render(); }
  if(t.id === 'out') return F.logOut();
});
document.addEventListener('keydown', e => {
  if(e.key === 'Escape' && !$('#sheet').hidden) return closeSheet();
  if(e.key === 'Enter' && e.target.matches('tr[data-bill],div[data-biz]')) e.target.click();
});
// typing an amount updates the totals and checks straight away; leaving the box saves it
document.addEventListener('input', e => {
  const t = e.target;
  if(t.dataset.amt){ const [p, id] = t.dataset.amt.split('|'), l = D.lines.find(x => x.id === id); if(l){ l[p] = num(t.value); liveRefresh(); } }
  if(t.dataset.inc){ const i = D.income.find(x => x.id === t.dataset.inc); if(i){ i.amt = num(t.value); liveRefresh(); } }
});
document.addEventListener('change', e => {
  const t = e.target;
  if(t.dataset.amt){ const [p, id] = t.dataset.amt.split('|'); patch('budget_lines', id, {[p]: num(t.value)}); }
  if(t.dataset.inc) patch('budget_income', t.dataset.inc, {amt: num(t.value)});
  if(t.id === 'yr'){ actualYear = t.value; render(); }
});

/* ---------- One-time update (8 Dec 2026) for budgets already set up ----------
   Vet appointments: its own Pay day line folds into the Bills transfer, and the bill gets tracking.
   Actual bills get the month(s) they cover, and the November electricity bill ($167.08) is added. */
async function updateOnce(){
  if(await F.getOne('budget_meta', 'update-2')) return;
  const vet = await F.getOne('budget_lines', 'vet'), bills = await F.getOne('budget_lines', 'bills');
  if(vet && bills){ await F.patch('budget_lines', 'bills', {N:num(bills.N) + num(vet.N), T:num(bills.T) + num(vet.T)}); await F.remove('budget_lines', 'vet'); }
  const all = await F.getAll('budget_bills'), byName = n => all.find(b => b.name === n);
  const v = byName('Vet appointments'); if(v && !v.track) await F.patch('budget_bills', v.id, {track:true});
  for(const n of ['Electricity','Gas','Water','Water supply fee']){ const b = byName(n); if(b && !b.usage) await F.patch('budget_bills', b.id, {usage:true}); }
  const seedA = Object.fromEntries(SEED.ACTUALS.map(a => [a.id, a]));
  for(const a of await F.getAll('budget_actuals')) if(!a.month && seedA[a.id]) await F.patch('budget_actuals', a.id, {month:seedA[a.id].month, monthTo:seedA[a.id].monthTo});
  const el = byName('Electricity'), nov = SEED.ACTUALS.find(a => a.id === 'a-b09-2026-11');
  if(el && nov && !(await F.getOne('budget_actuals', nov.id))) await F.put('budget_actuals', {...nov, bill:el.id});
  await F.put('budget_meta', {id:'update-2', at:Date.now()});
}

/* ---------- Start ---------- */
let renderSoon = null;
const soon = () => { if(editing && document.activeElement && document.activeElement.matches('input.amt')) return liveRefresh(); clearTimeout(renderSoon); renderSoon = setTimeout(render, 30); };
function start(){
  $('#signin').onclick = () => F.signIn().catch(() => $('#gatemsg').textContent = 'Sign-in didn’t work. Please try again.');
  F.watchUser(async (u, why) => {
    user = u;
    if(!u){ $('#gate').hidden = false; $('#shell').hidden = true; if(why === 'noConfig') $('#gatemsg').textContent = 'This app isn’t connected yet.'; return; }
    $('#gate').hidden = true; $('#shell').hidden = false; F.setOwner(u.email); F.loadStyle(u.email).then(render);
    try{ await F.seedOnce('budget-seed-1', [['budget_bills', SEED.BILLS], ['budget_actuals', SEED.ACTUALS], ['budget_lines', SEED.LINES], ['budget_income', SEED.INCOME],
      ['budget_biz', SEED.BIZ], ['budget_goals', SEED.GOALS], ['budget_meta', [SEED.META]]]); }catch(e){ /* tries again next time */ }
    try{ await updateOnce(); }catch(e){ /* tries again next time */ }
    const L = (c, k, map) => F.listen(c, rows => { D[k] = map ? map(rows) : rows; soon(); }, () => toast('Couldn’t load the budget. Check you’re signed in.'));
    L('budget_bills', 'bills'); L('budget_actuals', 'actuals'); L('budget_lines', 'lines'); L('budget_income', 'income'); L('budget_biz', 'biz');
    L('budget_goals', 'goals'); L('budget_goallog', 'goallog'); L('budget_ticks', 'ticks', rows => Object.fromEntries(rows.map(r => [r.id, r])));
    L('budget_meta', 'meta', rows => Object.fromEntries(rows.map(r => [r.id, r])));
    go(location.hash.slice(1));
  });
}
start();
