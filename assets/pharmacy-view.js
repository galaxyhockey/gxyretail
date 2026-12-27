/* ============================================================
   pharmacy-view.js — the Pharmacy tab.
   Guide (search + categories), drug pages, a symptom finder, an
   active-ingredient overlap checker, practice, and a primer.
   The app hands in a small context object so this module never
   reaches into app state directly.
   ============================================================ */
import { DRUGS, PHARM_CATS, SYMPTOMS, PRODUCTS, CLASS_RULES, PHARM_QS, PRIMER, PHARM_SRC } from './content/pharmacy.js';
import { RX, RX_CATS, RX_QS, RX_PRIMER } from './content/rx.js';

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const CAT = Object.fromEntries(PHARM_CATS.map(([k,t,c]) => [k, { t, c }]));
const RXD = Object.fromEntries(RX.map(d => [d.id, d]));
const RXCAT = Object.fromEntries(RX_CATS.map(([k,t,c]) => [k, { t, c }]));
export const DRUG = Object.fromEntries([...DRUGS, ...RX].map(d => [d.id, d]));
const dailymed = t => 'https://dailymed.nlm.nih.gov/dailymed/search.cfm?labeltype=all&query=' + encodeURIComponent(t);
const medline  = t => 'https://vsearch.nlm.nih.gov/vivisimo/cgi-bin/query-meta?v%3Aproject=medlineplus&query=' + encodeURIComponent(t);
export const pharmKey = id => 'pharm:' + id;
const PHARM_COLOR = '#2E6E7E';

/* Which drug page best explains a normalized ingredient. */
const DRUG_FOR_INGR = {};
DRUGS.forEach(d => d.ingr.forEach(i => { if(!DRUG_FOR_INGR[i]) DRUG_FOR_INGR[i] = d.id; }));
['acetaminophen','ibuprofen','naproxen','aspirin','diphenhydramine','doxylamine','pseudoephedrine','phenylephrine','dextromethorphan','guaifenesin']
  .forEach(i => { const d = DRUGS.find(x => x.ingr.length === 1 && x.ingr[0] === i); if(d) DRUG_FOR_INGR[i] = d.id; });

/* ---------- questions for the daily pool ----------
   Hand-written safety questions, plus brand → active-ingredient
   questions generated from single-ingredient products.            */
export function pharmQuestions(){
  const out = PHARM_QS.map((q,i) => ({ id:`pharm#${i}`, q:q[1], o:q[2], a:q[3], why:q[4], cid:'pharm', uk:pharmKey(q[0]), tag:`Pharmacy \u00b7 ${DRUG[q[0]].name}`, color:PHARM_COLOR }));
  const singles = PRODUCTS.filter(([,ing]) => ing.length === 1 && DRUG_FOR_INGR[ing[0]]);
  const pool = [...new Set(singles.map(([,ing]) => ing[0]))];
  singles.forEach(([prod, ing], i) => {
    const right = ing[0];
    const wrong = pool.filter(x => x !== right).sort((a,b) => ((i*7 + a.length*3) % 11) - ((i*7 + b.length*3) % 11)).slice(0,3);
    const opts = [...wrong];
    const at = i % 4; opts.splice(at, 0, right);
    out.push({ id:`pharm-ai#${i}`, q:`What is the active ingredient in <b>${esc(prod)}</b>?`, o:opts.map(cap), a:at,
      why:`${esc(prod)} contains ${right}. Store brands with the same active ingredient are the same medicine.`, cid:'pharm', uk:pharmKey(DRUG_FOR_INGR[right]), tag:'Pharmacy \u00b7 active ingredients', color:PHARM_COLOR });
  });
  RX_QS.forEach((q,i) => out.push({ id:`rx#${i}`, q:q[1], o:q[2], a:q[3], why:q[4], cid:'pharm', uk:pharmKey(q[0]), tag:`Prescriptions \u00b7 ${RXD[q[0]].name}`, color:RXCAT[RXD[q[0]].cat].c }));
  // Brand -> generic, from each prescription entry's first brand name.
  const named = RX.map(d => ({ d, brand: firstBrand(d.brands) })).filter(x => x.brand);
  named.forEach(({d, brand}, i) => {
    const others = RX.filter(x => x.cat !== d.cat).map(x => x.name);
    const wrong = [0,1,2].map(k => others[(i*5 + k*17) % others.length]).filter((v,j,a) => a.indexOf(v) === j && v !== d.name);
    while(wrong.length < 3) wrong.push(RX[(i + wrong.length + 3) % RX.length].name);
    const opts = wrong.slice(0,3); const at = (i*3) % 4; opts.splice(at, 0, d.name);
    out.push({ id:`rx-bg#${d.id}`, q:`<b>${esc(brand)}</b> is a brand name for which drug?`, o:opts.map(esc), a:at,
      why:`${esc(brand)} is ${esc(d.name)} (${esc(d.cls)}). Pharmacy labels show the generic name; knowing both prevents mix-ups.`, cid:'pharm', uk:pharmKey(d.id), tag:'Prescriptions \u00b7 brand and generic', color:RXCAT[d.cat].c });
  });
  return out;
}
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
/* First real brand in a brands string: skips parenthesized former brands and anything after a middle dot. */
const firstBrand = s => {
  const b = s.split('\u00b7')[0].split(/[,;]/)
    .map(x => x.replace(/^\s*Many:\s*/,'').replace(/\s*\(.*$/,'').replace(/^\s*\(/,'').replace(/\)\s*$/,'').trim())
    .find(x => x && !/generic|store|unbranded/i.test(x));
  return b && b.length < 30 ? b : null;
};

/* ---------- review cards for drugs you have opened ---------- */
export function pharmCards(isMet){
  const out = [];
  DRUGS.forEach(d => {
    if(!isMet(pharmKey(d.id))) return;
    out.push({ id:`p1:${d.id}`, q:`What is <b>${esc(d.name)}</b> (${esc(d.brands.split(/[,\u00b7(]/)[0].trim())}) used for, and how does it work?`, a:`${esc(d.uses)}<br><br>${esc(d.how)}`, tag:'Pharmacy', color:CAT[d.cat].c, kind:'Drug' });
    out.push({ id:`p2:${d.id}`, q:`What is the most important warning for <b>${esc(d.name)}</b>?`, a:esc(d.warn[0]), tag:'Pharmacy \u00b7 safety', color:CAT[d.cat].c, kind:'Drug' });
  });
  RX.forEach(d => {
    if(!isMet(pharmKey(d.id))) return;
    out.push({ id:`r1:${d.id}`, q:`What is <b>${esc(d.name)}</b> (${esc(firstBrand(d.brands) || d.cls)}) used for, and how does it work?`, a:`${esc(d.uses)}<br><br>${esc(d.how)}`, tag:'Prescriptions', color:RXCAT[d.cat].c, kind:'Rx' });
    out.push({ id:`r2:${d.id}`, q:`<b>${esc(d.name)}</b>: what is a key safety warning or interaction?`, a:esc(d.boxed || d.warn[0]) + (d.avoid?.[0] ? `<br><br><b>Avoid:</b> ${esc(d.avoid[0])}` : ''), tag:'Prescriptions \u00b7 safety', color:RXCAT[d.cat].c, kind:'Rx' });
  });
  return out;
}

/* ============================================================
   RENDER
   ctx: { root, args, go, isMet, open(id), addNote(t,b,tag), missQ(id) }
   ============================================================ */
export function renderPharmacy(ctx){
  const tab = ctx.args[0] || 'guide';
  const tabs = [['guide','OTC aisle'],['rx','Prescriptions'],['finder','Symptom finder'],['checker','Overlap checker'],['practice','Practice'],['primer','Pharmacy 101']];
  const isRx = !!RXD[tab], isDrug = !!DRUG[tab] && !isRx;
  ctx.root.innerHTML = `
    <section id="ph-top" data-rail="Pharmacy">
      <h2>The pharmacy</h2>
      <p class="lede-2">The ${DRUGS.length} major nonprescription medicines on the shelves of a Schnucks pharmacy or a Walgreens, and ${RX.length} of the most commonly filled prescriptions behind the counter: what each one is, how it works, how it is taken, what to watch for, and how it is sold.</p>
      <div class="ph-warn"><b>For learning, not medical advice.</b> OTC directions summarize typical U.S. Drug Facts labels for adults and children 12+, and your package is the authority; prescription pages give no doses, since your prescriber sets them. Ask a pharmacist before combining medicines or if you are pregnant, take prescriptions, or have health conditions. Poison Control: <a href="tel:18002221222">1-800-222-1222</a>. Emergency: 911.</div>
      <div class="tabs" role="tablist">${tabs.map(([k,l]) => `<a class="tabs-a" href="#pharmacy${k==='guide'?'':'/'+k}" role="tab" aria-selected="${tab===k || (isDrug && k==='guide') || (isRx && k==='rx')}">${l}</a>`).join('')}</div>
    </section>
    <div id="ph-body"></div>`;
  const body = ctx.root.querySelector('#ph-body');
  if(isRx) return rxPage(body, RXD[tab], ctx);
  if(isDrug) return drugPage(body, DRUG[tab], ctx);
  (({ guide, rx:rxGuide, finder, checker, practice, primer })[tab] || guide)(body, ctx);
}

/* ---------- guide ---------- */
let GUIDE_STATE = { q:'', cat:'' };
function guide(el, ctx){
  el.innerHTML = `<section id="ph-guide" data-rail="Drug guide">
    <div class="ph-tools"><input type="search" id="ph-q" class="search" placeholder="Search a brand, drug or symptom \u2014 Tylenol, Chloraseptic, heartburn\u2026" value="${esc(GUIDE_STATE.q)}">
      <span class="fine" id="ph-count"></span></div>
    <div class="ph-cats"><button data-c="" aria-pressed="${!GUIDE_STATE.cat}">All</button>${PHARM_CATS.map(([k,t,c]) => `<button data-c="${k}" style="--cc:${c}" aria-pressed="${GUIDE_STATE.cat===k}">${t}</button>`).join('')}</div>
    <div class="ph-grid" id="ph-grid"></div></section>`;
  const paint = () => {
    const q = GUIDE_STATE.q.toLowerCase().trim();
    const list = DRUGS.filter(d => (!GUIDE_STATE.cat || d.cat === GUIDE_STATE.cat) &&
      (!q || [d.name, d.brands, d.uses, d.cls, d.ingr.join(' '), d.sym.map(s => (SYMPTOMS.find(x=>x[0]===s)||[])[1]).join(' ')].join(' ').toLowerCase().includes(q)));
    el.querySelector('#ph-count').textContent = `${list.length} of ${DRUGS.length}`;
    el.querySelector('#ph-grid').innerHTML = list.length ? PHARM_CATS.map(([k,t,c]) => {
      const items = list.filter(d => d.cat === k); if(!items.length) return '';
      return `<div class="ph-group"><h3 class="sub" style="--cc:${c}"><i class="dot-c"></i>${t}</h3><div class="ph-cards">${items.map(d => card(d, ctx)).join('')}</div></div>`;
    }).join('') : `<p class="fine">Nothing matches. Try the generic name (e.g. "ibuprofen"), a symptom, or the Symptom finder.</p>`;
  };
  el.querySelector('#ph-q').oninput = e => { GUIDE_STATE.q = e.target.value; paint(); };
  el.querySelectorAll('.ph-cats button').forEach(b => b.onclick = () => {
    GUIDE_STATE.cat = b.dataset.c; el.querySelectorAll('.ph-cats button').forEach(x => x.setAttribute('aria-pressed', x === b)); paint(); });
  paint();
}
function card(d, ctx){
  return `<a class="ph-card" href="#pharmacy/${d.id}" style="--cc:${CAT[d.cat].c}">
    <span class="ph-brand">${esc(d.brands.split(/[\u00b7]/)[0].trim())}</span>
    <b>${esc(d.name)}</b>
    <span class="ph-cls">${esc(d.cls)}</span>
    <span class="ph-use">${esc(d.uses)}</span>
    ${ctx.isMet(pharmKey(d.id)) ? '<span class="ph-seen">studied</span>' : ''}</a>`;
}

/* ---------- drug page ---------- */
function drugPage(el, d, ctx){
  ctx.open(d.id);
  const c = CAT[d.cat];
  const others = DRUGS.filter(x => x.id !== d.id && x.ingr.some(i => d.ingr.includes(i)));
  const inProducts = PRODUCTS.filter(([,ing]) => ing.some(i => d.ingr.includes(i))).map(([p]) => p);
  const idx = DRUGS.indexOf(d), prev = DRUGS[idx-1], next = DRUGS[idx+1];
  const sec = (id, rail, h, inner) => `<section id="${id}" data-rail="${rail}"><h3 class="sub">${h}</h3>${inner}</section>`;
  el.innerHTML = `
    <div class="crumbs"><a href="#pharmacy">Pharmacy</a> / ${esc(c.t)} / ${esc(d.name)}</div>
    <article class="lesson ph-drug" style="--c:${c.c}">
      <header class="lesson-h"><span class="code">${esc(c.t)} \u00b7 ${esc(d.cls)}</span>
        <h2>${esc(d.name)}</h2><p class="sub">${esc(d.brands)}</p>
        <div class="ph-ingr">${d.ingr.map(i => `<span>${esc(i)}</span>`).join('')}</div></header>
      ${sec('ph-uses','What it\u2019s for','What it\u2019s for',`<p>${esc(d.uses)}</p>`)}
      ${sec('ph-how','How it works','How it works',`<p>${esc(d.how)}</p>`)}
      ${sec('ph-dose','Directions','Typical label directions (adults & 12+)',`<div class="ph-dose"><p>${esc(d.dose)}</p><p class="ph-onset"><b>How fast:</b> ${esc(d.onset)}</p><p class="fine">Strengths vary by product. Follow the Drug Facts label on your package.</p></div>`)}
      ${sec('ph-warn','Warnings','Warnings',`<ul class="ph-list warn">${d.warn.map(w => `<li>${esc(w)}</li>`).join('')}</ul>`)}
      ${sec('ph-avoid','Don\u2019t combine','Don\u2019t combine with',`<ul class="ph-list">${d.avoid.map(w => `<li>${esc(w)}</li>`).join('')}</ul>`)}
      ${sec('ph-ask','Ask first','Ask a doctor or pharmacist first if\u2026',`<p>${esc(d.ask)}</p>`)}
      ${sec('ph-kids','Children','Children',`<p>${esc(d.kids)}</p>`)}
      ${sec('ph-store','In the store','In the store',`<div class="ph-store"><p><b>Where it sits.</b> ${esc(d.shelf)}</p><p><b>Store brand.</b> ${esc(d.store)}</p></div>
        <aside class="ask"><span class="k">Did you know</span><p>${esc(d.fact)}</p></aside>`)}
      ${others.length || inProducts.length ? sec('ph-also','Same ingredient','Also contains this ingredient',
        `${others.length ? `<div class="ph-chips">${others.map(x => `<a href="#pharmacy/${x.id}">${esc(x.name)}</a>`).join('')}</div>` : ''}
         ${inProducts.length ? `<p class="fine">Products in the overlap checker with ${d.ingr.length>1?'these ingredients':'this ingredient'}: ${inProducts.map(esc).join(' \u00b7 ')}</p>` : ''}`) : ''}
      ${sec('ph-src','Look it up','Look it up',`<ul class="readings"><li><a href="${dailymed(d.ref)}" target="_blank" rel="noopener">DailyMed: official labels for \u201c${esc(d.ref)}\u201d</a> <span>\u2014 National Library of Medicine</span></li>
        <li><a href="${medline(d.name)}" target="_blank" rel="noopener">MedlinePlus: ${esc(d.name)}</a> <span>\u2014 National Library of Medicine</span></li></ul>
        <button class="btn ghost" id="ph-keep">Keep a note in my field notebook</button> <span class="ok" id="ph-keep-ok"></span>`)}
    </article>
    <nav class="pager">${prev ? `<a href="#pharmacy/${prev.id}">\u2190 ${esc(prev.name)}</a>` : '<span></span>'}${next ? `<a href="#pharmacy/${next.id}">${esc(next.name)} \u2192</a>` : '<span></span>'}</nav>`;
  el.querySelector('#ph-keep').onclick = () => {
    ctx.addNote(`Pharmacy: ${d.name}`, `${d.brands}\nFor: ${d.uses}\nKey warning: ${d.warn[0]}\nIn the store: ${d.shelf}`, 'Pharmacy');
    el.querySelector('#ph-keep-ok').textContent = 'Kept.';
  };
}

/* ---------- symptom finder ---------- */
function finder(el){
  el.innerHTML = `<section id="ph-finder" data-rail="Symptom finder">
    <p class="lede-2">Pick a symptom to see which medicines in the aisle are labeled for it. This shows options to learn about, not a recommendation \u2014 a pharmacist can help you choose.</p>
    <div class="ph-cats" id="ph-syms">${SYMPTOMS.map(([k,t]) => `<button data-s="${k}">${esc(t)}</button>`).join('')}</div>
    <div id="ph-sym-out"></div></section>`;
  const out = el.querySelector('#ph-sym-out');
  el.querySelectorAll('#ph-syms button').forEach(b => b.onclick = () => {
    el.querySelectorAll('#ph-syms button').forEach(x => x.setAttribute('aria-pressed', x === b));
    const list = DRUGS.filter(d => d.sym.includes(b.dataset.s));
    const singles = list.filter(d => d.cat !== 'combo'), combos = list.filter(d => d.cat === 'combo');
    out.innerHTML = `<h3 class="sub">${esc(b.textContent)}</h3>
      ${redFlag(b.dataset.s)}
      <div class="ph-rows">${singles.map(row).join('')}</div>
      ${combos.length ? `<h3 class="sub">Combination products that also treat it</h3><p class="fine">Combos treat several symptoms at once. Pharmacists often suggest a single-ingredient product if you only have one symptom.</p><div class="ph-rows">${combos.map(row).join('')}</div>` : ''}`;
  });
}
const row = d => `<a class="ph-row" href="#pharmacy/${d.id}" style="--cc:${CAT[d.cat].c}"><b>${esc(d.name)}</b><span>${esc(d.brands.split(/[\u00b7]/)[0].trim())}</span><em>${esc(d.cls)}</em></a>`;
const RED = {
  headache:'Get care right away for the worst headache of your life, a headache with fever and stiff neck, confusion, weakness, or after a head injury.',
  fever:'For a baby under 3 months with a fever of 100.4\u00b0F (38\u00b0C) or higher, call a doctor right away. Seek care for a fever above 103\u00b0F, lasting more than 3 days, or with a stiff neck or rash.',
  throat:'A severe sore throat, one with high fever, a rash, trouble swallowing or breathing, or lasting more than 2 days needs a doctor (strep needs antibiotics).',
  drycough:'A cough lasting more than a week, with fever, shortness of breath, chest pain, or coughing up blood needs a doctor.',
  wetcough:'Thick green or bloody mucus with fever, shortness of breath, or a cough lasting more than a week needs a doctor.',
  heartburn:'Chest pain spreading to the arm, jaw or neck, with sweating or shortness of breath, can be a heart attack: call 911.',
  diarrhea:'Bloody or black stool, high fever, signs of dehydration, or diarrhea lasting more than 2 days needs a doctor.',
  urinary:'Fever, back or side pain, blood in the urine, or pregnancy with UTI symptoms needs prompt care; OTC products don\u2019t cure a UTI.',
  overdose:'Call 911 first. Give naloxone, and stay with the person.',
  itchyeyes:'Eye pain, vision changes, light sensitivity, or one very red eye with discharge needs a doctor.',
};
const redFlag = s => RED[s] ? `<div class="ph-warn red"><b>When not to self-treat.</b> ${RED[s]}</div>` : '';

/* ---------- overlap checker ---------- */
let PICKED = [];
function checker(el){
  el.innerHTML = `<section id="ph-checker" data-rail="Overlap checker">
    <p class="lede-2">Add the medicines someone is taking together. The checker lists every active ingredient and flags duplicates \u2014 the most common way people accidentally take too much. It covers ingredients only; it is not a full drug-interaction check.</p>
    <div class="ph-tools"><select id="ph-add"><option value="">Add a product\u2026</option>${PRODUCTS.map(([p],i) => `<option value="${i}">${esc(p)}</option>`).join('')}</select>
      <button class="btn ghost" id="ph-clear">Clear</button></div>
    <div id="ph-picked"></div><div id="ph-result"></div></section>`;
  const paint = () => {
    el.querySelector('#ph-picked').innerHTML = PICKED.length ? `<div class="ph-chips">${PICKED.map((i,j) => `<button data-j="${j}">${esc(PRODUCTS[i][0])} \u00d7</button>`).join('')}</div>` : '<p class="fine">No products added yet. Try NyQuil + Tylenol, or Advil PM + Benadryl.</p>';
    el.querySelectorAll('#ph-picked button').forEach(b => b.onclick = () => { PICKED.splice(+b.dataset.j, 1); paint(); });
    const count = {};
    PICKED.forEach(i => PRODUCTS[i][1].forEach(g => (count[g] ||= []).push(PRODUCTS[i][0])));
    const dups = Object.entries(count).filter(([,v]) => v.length > 1);
    const classHits = CLASS_RULES.map(r => ({ r, hit:r.ingr.filter(g => count[g]) })).filter(x => x.hit.length > 1);
    const ingrList = Object.entries(count).map(([g,v]) => `<tr class="${v.length>1?'dup':''}"><td>${DRUG_FOR_INGR[g] ? `<a href="#pharmacy/${DRUG_FOR_INGR[g]}">${esc(g)}</a>` : esc(g)}</td><td>${v.map(esc).join(', ')}</td></tr>`).join('');
    el.querySelector('#ph-result').innerHTML = !PICKED.length ? '' : `
      ${dups.length ? dups.map(([g,v]) => `<div class="ph-warn red"><b>Duplicate: ${esc(g)}.</b> It appears in ${v.map(esc).join(' and ')}. ${g==='acetaminophen' ? 'Total acetaminophen from all products must stay under the label maximum (adult ceiling 4,000 mg a day; many labels set 3,000 mg) \u2014 overdose can cause liver failure.' : 'Taking two products with the same active ingredient doubles the dose.'}</div>`).join('') : ''}
      ${classHits.map(({r,hit}) => `<div class="ph-warn"><b>${esc(r.name)}:</b> ${hit.map(esc).join(', ')}. ${esc(r.why)}</div>`).join('')}
      ${!dups.length && !classHits.length ? `<div class="ph-warn ok"><b>No ingredient duplicates found</b> among these products. That doesn\u2019t rule out other interactions \u2014 especially with prescription medicines. Ask a pharmacist.</div>` : ''}
      <div class="scroller" style="margin-top:12px"><table><tr><th>Active ingredient</th><th>Found in</th></tr>${ingrList}</table></div>`;
  };
  el.querySelector('#ph-add').onchange = e => { if(e.target.value !== ''){ PICKED.push(+e.target.value); e.target.value = ''; paint(); } };
  el.querySelector('#ph-clear').onclick = () => { PICKED = []; paint(); };
  paint();
}

/* ---------- practice ---------- */
function practice(el, ctx){
  const all = pharmQuestions();
  const seen = all.filter(q => ctx.isMet(q.uk));
  const pool = seen.length >= 10 ? seen : all;
  const set = shuffle(pool).slice(0, 10);
  el.innerHTML = `<section id="ph-practice" data-rail="Practice">
    <p class="lede-2">Ten questions ${seen.length >= 10 ? 'from the drugs you have studied' : 'from across the OTC aisle and the prescription counter (open more drug pages to focus this on what you\u2019ve studied)'}. Misses go into your daily-question retry queue. Pharmacy questions also appear in the question of the day once you open a drug\u2019s page.</p>
    ${set.map((q,i) => `<div class="q" data-i="${i}"><p class="qt">${i+1}. ${q.q}</p>${q.o.map((o,j) => `<label><input type="radio" name="phq${i}" value="${j}">${o}</label>`).join('')}<div class="why">${q.why} <a href="#pharmacy/${q.uk.slice(6)}">Read the drug page</a></div></div>`).join('')}
    <div class="quiz-foot"><button class="btn" id="ph-grade">Grade</button><a class="btn ghost" href="#pharmacy/practice" id="ph-again">New set</a><span class="score" id="ph-score"></span></div></section>`;
  el.querySelector('#ph-again').onclick = e => { e.preventDefault(); practice(el, ctx); };
  el.querySelector('#ph-grade').onclick = () => {
    let s = 0;
    set.forEach((q,i) => {
      const box = el.querySelector(`.q[data-i="${i}"]`); box.classList.add('graded');
      box.querySelectorAll('label').forEach((L,j) => { const inp = L.querySelector('input'); L.classList.remove('right','wrong');
        if(j === q.a) L.classList.add('right'); if(inp.checked && j !== q.a) L.classList.add('wrong'); if(inp.checked && j === q.a) s++; });
      const chosen = box.querySelector('input:checked');
      if(chosen && +chosen.value !== q.a) ctx.missQ(q.id);
    });
    const sc = el.querySelector('#ph-score'); sc.textContent = `${s} / ${set.length}`;
    sc.style.color = s >= set.length ? 'var(--green)' : s >= set.length*0.6 ? 'var(--amber)' : 'var(--red)';
  };
}
const shuffle = a => { a = a.slice(); for(let i=a.length-1;i>0;i--){ const j=Math.floor(Math.random()*(i+1)); [a[i],a[j]]=[a[j],a[i]]; } return a; };

/* ---------- primer ---------- */
function primer(el){
  el.innerHTML = `<section id="ph-primer" data-rail="Pharmacy 101">
    <h3 class="sub" style="border:0;margin-top:0;padding-top:0">The OTC aisle</h3>
    ${PRIMER.map(p => `<div class="card ph-primer"><h4>${esc(p.h)}</h4><p>${p.b}</p></div>`).join('')}
    <h3 class="sub">The prescription counter</h3>
    ${RX_PRIMER.map(p => `<div class="card ph-primer"><h4>${esc(p.h)}</h4><p>${p.b}</p></div>`).join('')}
    <h3 class="sub">Sources</h3><ul class="readings">${PHARM_SRC.map(([t,u]) => `<li><a href="${u}" target="_blank" rel="noopener">${esc(t)}</a></li>`).join('')}</ul></section>`;
}

/* ============================================================
   PRESCRIPTIONS
   ============================================================ */
let RX_STATE = { q:'', cat:'' };
function rxGuide(el, ctx){
  el.innerHTML = `<section id="rx-guide" data-rail="Prescriptions">
    <div class="ph-warn"><b>Prescription drugs are dosed by a prescriber for one person.</b> These pages explain what each medicine is and how it is used in general; they don\u2019t give doses. Never start, stop or change a prescription without talking to the prescriber or pharmacist.</div>
    <div class="ph-tools"><input type="search" id="rx-q" class="search" placeholder="Search a brand, generic or condition \u2014 Lipitor, metformin, blood pressure\u2026" value="${esc(RX_STATE.q)}">
      <span class="fine" id="rx-count"></span></div>
    <div class="ph-cats"><button data-c="" aria-pressed="${!RX_STATE.cat}">All</button>${RX_CATS.map(([k,t,c]) => `<button data-c="${k}" style="--cc:${c}" aria-pressed="${RX_STATE.cat===k}">${t}</button>`).join('')}</div>
    <div class="ph-grid" id="rx-grid"></div></section>`;
  const paint = () => {
    const q = RX_STATE.q.toLowerCase().trim();
    const list = RX.filter(d => (!RX_STATE.cat || d.cat === RX_STATE.cat) && (!q || [d.name, d.brands, d.uses, d.cls, RXCAT[d.cat].t].join(' ').toLowerCase().includes(q)));
    el.querySelector('#rx-count').textContent = `${list.length} of ${RX.length}`;
    el.querySelector('#rx-grid').innerHTML = list.length ? RX_CATS.map(([k,t,c]) => {
      const items = list.filter(d => d.cat === k); if(!items.length) return '';
      return `<div class="ph-group"><h3 class="sub" style="--cc:${c}"><i class="dot-c"></i>${t}</h3><div class="ph-cards">${items.map(d => `
        <a class="ph-card" href="#pharmacy/${d.id}" style="--cc:${c}">
          <span class="ph-brand rx">${esc(firstBrand(d.brands) || 'Rx')}</span>${d.sched ? `<span class="ph-sched">${esc(d.sched.match(/Schedule [IV]+/)?.[0] || 'Controlled')}</span>` : ''}
          <b>${esc(d.name)}</b><span class="ph-cls">${esc(d.cls)}</span><span class="ph-use">${esc(d.uses)}</span>
          ${ctx.isMet(pharmKey(d.id)) ? '<span class="ph-seen">studied</span>' : ''}</a>`).join('')}</div></div>`;
    }).join('') : `<p class="fine">Nothing matches. Try the generic name, a brand, or a condition.</p>`;
  };
  el.querySelector('#rx-q').oninput = e => { RX_STATE.q = e.target.value; paint(); };
  el.querySelectorAll('.ph-cats button').forEach(b => b.onclick = () => {
    RX_STATE.cat = b.dataset.c; el.querySelectorAll('.ph-cats button').forEach(x => x.setAttribute('aria-pressed', x === b)); paint(); });
  paint();
}

function rxPage(el, d, ctx){
  ctx.open(d.id);
  const c = RXCAT[d.cat];
  const same = RX.filter(x => x.cat === d.cat && x.id !== d.id);
  const idx = RX.indexOf(d), prev = RX[idx-1], next = RX[idx+1];
  const sec = (id, rail, h, inner) => `<section id="${id}" data-rail="${rail}"><h3 class="sub">${h}</h3>${inner}</section>`;
  el.innerHTML = `
    <div class="crumbs"><a href="#pharmacy/rx">Prescriptions</a> / ${esc(c.t)} / ${esc(d.name)}</div>
    <article class="lesson ph-drug" style="--c:${c.c}">
      <header class="lesson-h"><span class="code">Prescription \u00b7 ${esc(c.t)} \u00b7 ${esc(d.cls)}</span>
        <h2>${esc(d.name)}</h2><p class="sub">${esc(d.brands)}</p>
        <div class="ph-ingr"><span>Rx only</span>${d.sched ? `<span class="sched">${esc(d.sched)}</span>` : ''}<span class="gen">Generic: ${esc(d.generic)}</span></div></header>
      ${d.boxed ? `<div class="ph-boxed"><span class="k">FDA boxed warning</span><p>${esc(d.boxed)}</p></div>` : ''}
      ${sec('rx-uses','What it\u2019s for','What it\u2019s for',`<p>${esc(d.uses)}</p>`)}
      ${sec('rx-how','How it works','How it works',`<p>${esc(d.how)}</p>`)}
      ${sec('rx-taken','How it\u2019s taken','How it\u2019s usually taken',`<div class="ph-dose"><p>${esc(d.taken)}</p><p class="fine">Your prescription label and your prescriber\u2019s instructions come first.</p></div>`)}
      ${sec('rx-side','Side effects','Common side effects',`<ul class="ph-list">${d.side.map(w => `<li>${esc(w)}</li>`).join('')}</ul>`)}
      ${sec('rx-warn','Warnings','Important warnings',`<ul class="ph-list warn">${d.warn.map(w => `<li>${esc(w)}</li>`).join('')}</ul>${d.boxed === false ? '<p class="fine">No FDA boxed warning on the label.</p>' : ''}`)}
      ${sec('rx-avoid','Interactions','Interactions to know',`<ul class="ph-list">${d.avoid.map(w => `<li>${esc(w)}</li>`).join('')}</ul>`)}
      ${sec('rx-monitor','Monitoring','What gets monitored',`<p>${esc(d.monitor)}</p>`)}
      ${sec('rx-counter','At the counter','At the pharmacy counter',`<div class="ph-store"><p>${esc(d.counter)}</p></div>
        <aside class="ask"><span class="k">Did you know</span><p>${esc(d.fact)}</p></aside>`)}
      ${same.length ? sec('rx-same','Same group',`Also in ${esc(c.t)}`,`<div class="ph-chips">${same.map(x => `<a href="#pharmacy/${x.id}">${esc(x.name)}</a>`).join('')}</div>`) : ''}
      ${sec('rx-src','Look it up','Look it up',`<ul class="readings"><li><a href="${dailymed(d.ref)}" target="_blank" rel="noopener">DailyMed: prescribing information for \u201c${esc(d.ref)}\u201d</a> <span>\u2014 National Library of Medicine</span></li>
        <li><a href="${medline(d.name)}" target="_blank" rel="noopener">MedlinePlus: ${esc(d.name)}</a> <span>\u2014 National Library of Medicine</span></li></ul>
        <button class="btn ghost" id="rx-keep">Keep a note in my field notebook</button> <span class="ok" id="rx-keep-ok"></span>`)}
    </article>
    <nav class="pager">${prev ? `<a href="#pharmacy/${prev.id}">\u2190 ${esc(prev.name)}</a>` : '<span></span>'}${next ? `<a href="#pharmacy/${next.id}">${esc(next.name)} \u2192</a>` : '<span></span>'}</nav>`;
  el.querySelector('#rx-keep').onclick = () => {
    ctx.addNote(`Prescription: ${d.name}`, `${d.brands}\nFor: ${d.uses}\n${d.boxed ? 'Boxed warning: ' + d.boxed + '\n' : ''}Key interaction: ${d.avoid[0]}\nAt the counter: ${d.counter}`, 'Pharmacy');
    el.querySelector('#rx-keep-ok').textContent = 'Kept.';
  };
}
