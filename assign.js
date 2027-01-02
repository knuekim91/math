// 과제 부여 기능 (index.html 의 전역 함수·변수를 그대로 씁니다: db, $, esc, ITEMS, examCard, setSelected 등)
// - 관리자: [과제 부여] 학생·과제(NCS/고1/고2/고3)·단원(시험)·문항·기한을 골라 과제를 냅니다.
//           [과제 결과] 과제별로 학생마다 기한까지 푼 문항·못 푼 문항을 봅니다.
// - 학생:   [내 과제] 받은 과제를 열어 풉니다. 과제에서 푼 답은 원래 문항의 풀이 기록(student_attempts)으로 저장됩니다.
// DB: assignments, assignment_targets 테이블과 admin_list_students, admin_create_assignment,
//     admin_delete_assignment, admin_assignment_report, my_assignments 함수.
(function () {
  const ASG_PREFIX = { NCS: 'NCS-%', '고1': 'EXAM-1G-%', '고2': 'EXAM-2G-%', '고3': 'EXAM-3G-%' };
  const ASG_LABEL = { NCS: 'NCS 실전문제', '고1': '고1 전국연합', '고2': '고2 전국연합', '고3': '고3 전국연합' };

  const css = document.createElement('style');
  css.textContent = `
    .asg-step { background:#fff; border:1px solid var(--line); border-radius:12px; padding:14px 16px; margin-bottom:12px; }
    .asg-step-head { display:flex; align-items:center; gap:10px; flex-wrap:wrap; }
    .asg-step-head .exam-chip { font-size:14px; }
    .asg-sum { color:var(--muted); font-size:13px; }
    .asg-wrap { display:flex; flex-wrap:wrap; gap:6px; margin-top:10px; }
    .asg-wrap .exam-chip:disabled { opacity:.45; cursor:default; }
    .asg-search { padding:7px 10px; border:1px solid #cbd5e1; border-radius:8px; font-size:14px; min-width:160px; }
    .asg-num { min-width:44px; }
    .asg-go { background:var(--main); color:#fff; border:none; border-radius:10px; padding:11px 22px; font-size:15px; font-weight:bold; cursor:pointer; }
    .asg-go:disabled { opacity:.5; cursor:default; }
    .asg-card { background:#fff; border:1px solid var(--line); border-radius:12px; padding:14px 16px; margin-bottom:12px; }
    .asg-card h3 { margin:0 0 4px; font-size:16px; }
    .asg-meta { font-size:13px; color:var(--muted); }
    .asg-tag { display:inline-block; border-radius:6px; padding:2px 7px; margin:2px; font-size:12px; font-weight:bold; }
    .asg-ok { background:#dcfce7; color:#166534; }
    .asg-ng { background:#fee2e2; color:#991b1b; }
    .asg-late { background:#ffedd5; color:#9a3412; }
    .asg-none { background:#f1f5f9; color:#475569; }
    .asg-banner.asg-done { background:#f0fdf4; border-color:#86efac; color:#166534; }
    .asg-banner { background:#fff7ed; border:1px solid #fdba74; border-radius:12px; padding:10px 14px; margin-bottom:12px; display:flex; gap:10px; align-items:center; flex-wrap:wrap; font-size:14px; }
    .asg-bar { height:8px; background:#e5e7eb; border-radius:999px; overflow:hidden; margin-top:6px; }
    .asg-bar > span { display:block; height:100%; background:var(--main); }
    .asg-table td { text-align:left !important; vertical-align:top; }
    .asg-table td:first-child, .asg-table td:nth-child(2) { white-space:nowrap; }
  `;
  document.head.appendChild(css);

  // 왼쪽 메뉴 '내 학습' 줄에 버튼을 붙입니다.
  const row = document.getElementById('progressBtn')?.parentElement;
  if (!row) return;
  const mk = (id, label) => { const b = document.createElement('button'); b.className = 'side-btn progress-btn'; b.id = id; b.textContent = label; b.hidden = true; row.appendChild(b); return b; };
  const myBtn = mk('myAsgBtn', '내 과제');
  const giveBtn = mk('asgGiveBtn', '과제 부여');
  const repBtn = mk('asgRepBtn', '과제 결과');

  const isAdminUser = (u) => u?.app_metadata?.role === 'admin';
  const kst = (t) => new Date(t).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', weekday: 'short', hour: '2-digit', minute: '2-digit' });
  const numOf = (id) => ITEMS[id]?.number ?? Number(String(id).split('-').pop());
  const unitKey = (src) => { const m = /(\d+)단원/.exec(src); return m ? Number(m[1]) : 999; };

  async function rpc(name, body) {
    const token = await currentToken();
    if (!token) throw new Error('로그인한 뒤 볼 수 있습니다.');
    const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, {
      method: 'POST',
      headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body || {})
    });
    const txt = await res.text();
    let data = null; try { data = txt ? JSON.parse(txt) : null; } catch (e) { data = txt; }
    if (!res.ok) throw new Error((data && data.message) || ('오류 ' + res.status));
    return data;
  }

  let IS_ADMIN = false;   // 지금 로그인한 사람이 관리자인지
  let ASG_VIEW = false;   // 과제 부여·과제 결과·과제 화면을 보고 있는지
  function enterView(btn, title, sub) {
    ASG_VIEW = true;
    setSelected(btn);
    const side = $('side');
    side.classList.remove('view-exam', 'view-concept');
    $('qFab').hidden = true;
    closeQSheet();
    $('examPanel').textContent = '';
    $('error').textContent = '';
    $('heading').textContent = title;
    $('sub').textContent = sub || '';
    $('items').innerHTML = '<div class="muted">불러오는 중…</div>';
  }

  // 로그인 상태에 따라 버튼과 과제 알림을 보입니다.
  let lastUid;
  let MY_LIST = null;   // 내 과제 목록(알림·진행도 계산용)
  async function syncButtons() {
    const { data } = await db.auth.getSession();
    const u = data?.session?.user || null;
    const adm = isAdminUser(u);
    IS_ADMIN = adm;
    myBtn.hidden = !u || adm;
    giveBtn.hidden = !adm;
    repBtn.hidden = !adm;
    const uid = u ? u.id : null;
    if (uid !== lastUid) {
      // 계정이 바뀌었는데 이전 계정의 과제 화면이 남아 있으면, 화면을 새로 불러와 이전 내용을 지웁니다.
      if (lastUid !== undefined && ASG_VIEW) { location.reload(); return; }
      lastUid = uid;
      if (u && !adm) showBanner(); else removeBanner();
    }
  }
  db.auth.onAuthStateChange(() => setTimeout(syncButtons, 0));
  syncButtons();

  // ───────── 학생: 과제 알림 ─────────
  function removeBanner() { const b = $('asgBanner'); if (b) b.remove(); }
  async function showBanner(list) {
    if (!list) { try { list = await rpc('my_assignments'); } catch (e) { return; } }
    MY_LIST = list;
    renderBanner(list);
  }
  // 남은 과제가 있으면 알림 띠를, 기한 안의 과제를 모두 풀었으면 '수고하셨습니다' 한 줄만 보여 줍니다.
  function renderBanner(list) {
    removeBanner();
    if (IS_ADMIN) return;
    const now = Date.now();
    const live = (list || []).filter(a => new Date(a.due_at).getTime() > now);
    const open = live.filter(a => (a.solved || []).length < a.item_ids.length);
    if (!live.length) return;
    const div = document.createElement('div');
    div.id = 'asgBanner';
    if (open.length) {
      const next = open[0];
      div.className = 'asg-banner';
      div.innerHTML = `<strong>📌 해야 할 과제 ${open.length}개</strong><span>${esc(next.title)} · 기한 ${esc(kst(next.due_at))}</span><button class="exam-chip on" type="button">과제 열기</button>`;
      div.querySelector('button').onclick = () => (open.length === 1 ? openMyAssignment(next.id) : myBtn.click());
    } else {
      div.className = 'asg-banner asg-done';
      div.innerHTML = '<strong>✅ 과제 제출완료</strong><span>수고하셨습니다!</span>';
    }
    const main = document.querySelector('main');
    main.insertBefore(div, main.firstChild);
  }

  // ───────── 학생: 내 과제 목록 ─────────
  myBtn.onclick = () => showMyAssignments();
  async function showMyAssignments() {
    enterView(myBtn, '내 과제', '선생님이 낸 과제입니다. 과제에서 푼 문항은 원래 문항을 푼 것으로 기록됩니다.');
    let list;
    try { list = await rpc('my_assignments'); }
    catch (e) { $('items').innerHTML = `<div class="empty">과제를 불러오지 못했습니다. (${esc(e.message)})</div>`; return; }
    MY_LIST = list;
    renderBanner(list);
    if (!list.length) { $('items').innerHTML = '<div class="empty">받은 과제가 없습니다.</div>'; return; }
    const now = Date.now();
    const order = list.slice().sort((a, b) => {
      const ca = new Date(a.due_at) < now, cb = new Date(b.due_at) < now;
      return ca !== cb ? (ca ? 1 : -1) : (ca ? new Date(b.due_at) - new Date(a.due_at) : new Date(a.due_at) - new Date(b.due_at));
    });
    $('items').innerHTML = order.map(a => {
      const done = (a.solved || []).length, total = a.item_ids.length;
      const closed = new Date(a.due_at) < now;
      const state = done >= total ? '<span class="asg-tag asg-ok">과제 제출완료</span>' : closed ? '<span class="asg-tag asg-none">마감</span>' : '<span class="asg-tag asg-late">진행 중</span>';
      return `<div class="asg-card">
        <h3>${esc(a.title)} ${state}</h3>
        <div class="asg-meta">기한 ${esc(kst(a.due_at))} · ${done}/${total}문항 풀이</div>
        <div class="asg-bar"><span style="width:${total ? Math.round(done / total * 100) : 0}%"></span></div>
        <div style="margin-top:10px"><button class="exam-chip on" onclick="openMyAssignment('${a.id}')">과제 풀기</button></div>
      </div>`;
    }).join('');
  }

  // ───────── 학생: 과제 페이지 (원래 문항 카드 그대로) ─────────
  let CUR_ASG = null;
  window.openMyAssignment = async (id) => {
    enterView(myBtn, '과제', '');
    let list;
    try { list = await rpc('my_assignments'); }
    catch (e) { $('items').innerHTML = `<div class="empty">과제를 불러오지 못했습니다. (${esc(e.message)})</div>`; return; }
    const a = (list || []).find(x => x.id === id);
    if (!a) { $('items').innerHTML = '<div class="empty">이 과제를 찾을 수 없습니다.</div>'; return; }
    CUR_ASG = a;
    MY_LIST = list;
    renderBanner(list);
    const { data, error } = await db.from('items')
      .select('id, source, number, points, image_url, answer, difficulty_level, solution_steps, alt_solutions, question_text, choices, difficulty')
      .in('id', a.item_ids);
    if (error) return showError(error.message);
    data.forEach(it => { ITEMS[it.id] = it; it.alt_solutions = []; });
    const altRes = await db.from('alt_solutions').select('id, item_id, author_id, author_name, text, image_url, created_at').in('item_id', a.item_ids).order('created_at');
    (altRes.data || []).forEach(r => { if (ITEMS[r.item_id]) ITEMS[r.item_id].alt_solutions.push(r); });
    const items = a.item_ids.map(i => data.find(d => d.id === i)).filter(Boolean);
    $('side').classList.add('view-exam');
    $('heading').innerHTML = `<div class="exam-head"><span>${esc(a.title)}</span><span class="exam-grades"><button class="exam-grade" onclick="document.getElementById('myAsgBtn').click()">내 과제</button></span></div>`;
    renderAsgSub();
    $('items').innerHTML = `<span id="asgPage" hidden></span><div id="examBody"><div class="exam-grid">${items.map(examCard).join('')}</div></div>`;
    const qnav = `<div class="qnav-title">과제 문항</div><div class="qnav-grid">${items.map(it =>
      `<button class="qnav-btn" id="asgq-${it.id}" onclick="jumpQ('${it.id}', this)">${it.number}</button>`).join('')}</div>`;
    $('examPanel').innerHTML = qnav;
    $('qSheetBody').innerHTML = qnav;
    $('qFab').hidden = false;
    paintNav();
    if (window.MathJax && MathJax.typesetPromise) MathJax.typesetPromise([$('examBody')]);
    items.forEach(it => loadRating(it.id));
    loadSolvers(); applyDeleteVisibility(); loadMyAnswers(); loadLikes(); loadCorrectRates();
  };
  function renderAsgSub() {
    const a = CUR_ASG; if (!a) return;
    const done = (a.solved || []).length, total = a.item_ids.length;
    const closed = new Date(a.due_at) < Date.now();
    if (done >= total && !closed) { $('sub').innerHTML = `<strong style="color:#166534">✅ 과제 제출완료 · 수고하셨습니다!</strong> · 기한 ${esc(kst(a.due_at))}`; return; }
    $('sub').innerHTML = `기한 <strong>${esc(kst(a.due_at))}</strong>${closed ? ' (마감됨: 지금 푼 문항은 기한 뒤 풀이로 표시됩니다)' : ''} · 푼 문항 <strong id="asgDone">${done}</strong>/${total} · 문항마다 [응시]를 눌러 답을 내면 원래 문항을 푼 것으로 기록됩니다.`;
  }
  function paintNav() {
    const a = CUR_ASG; if (!a) return;
    a.item_ids.forEach(i => { const b = $('asgq-' + i); if (b) b.style.background = (a.solved || []).includes(i) ? '#dcfce7' : ''; });
  }
  // 답을 내면(showSignal) 과제 진행도를 바로 고칩니다. 기한 안에 낸 답만 셉니다.
  // 어느 화면(실전문제·전국연합·과제 화면)에서 답을 내든, 과제 문항이면 진행도와 위쪽 알림을 바로 고칩니다.
  const origSignal = window.showSignal;
  if (typeof origSignal === 'function') {
    window.showSignal = function (id, r) {
      origSignal.apply(this, arguments);
      const now = new Date();
      const hits = (MY_LIST || []).filter(a => a.item_ids.includes(id) && new Date(a.due_at) > now);
      if (!hits.length) return;
      hits.forEach(a => { if (!(a.solved || []).includes(id)) (a.solved ||= []).push(id); });
      const onPage = $('asgPage') && CUR_ASG && CUR_ASG.item_ids.includes(id);
      if (onPage) {
        if (!(CUR_ASG.solved || []).includes(id)) (CUR_ASG.solved ||= []).push(id);
        renderAsgSub(); paintNav();
      }
      renderBanner(MY_LIST);
    };
  }

  // ───────── 관리자: 과제 부여 ─────────
  const G = { students: [], picked: new Set(), cat: '', src: '', items: [], nums: new Set(), q: '', open: 'stu' };
  giveBtn.onclick = () => showGive();
  async function showGive() {
    enterView(giveBtn, '과제 부여', '관리자 전용 · 학생, 과제, 문항, 기한을 차례로 고르세요.');
    try { G.students = await rpc('admin_list_students'); }
    catch (e) { $('items').innerHTML = `<div class="empty">관리자만 볼 수 있습니다. (${esc(e.message)})</div>`; return; }
    G.picked = new Set(); G.cat = ''; G.src = ''; G.items = []; G.nums = new Set(); G.q = ''; G.open = 'stu';
    G.avail = {};
    await Promise.all(Object.keys(ASG_PREFIX).map(async k => {
      const { count } = await db.from('items').select('id', { count: 'exact', head: true }).like('id', ASG_PREFIX[k]);
      G.avail[k] = count || 0;
    }));
    renderGive();
  }
  function stepHead(key, label, summary) {
    return `<div class="asg-step-head"><button class="exam-chip${G.open === key ? ' on' : ''}" onclick="asgOpen('${key}')">${label}</button><span class="asg-sum">${summary}</span></div>`;
  }
  window.asgOpen = (k) => { G.open = G.open === k ? '' : k; renderGive(); };
  function renderGive() {
    const pickedNames = G.students.filter(s => G.picked.has(s.user_id)).map(s => s.name);
    const stuSum = pickedNames.length ? `${pickedNames.length}명: ${esc(pickedNames.join(', '))}` : '아직 고르지 않았습니다';
    const q = G.q.trim();
    const shown = G.students.filter(s => !q || s.name.includes(q) || (s.school || '').includes(q));
    const stuBody = G.open !== 'stu' ? '' : `
      <div class="asg-wrap" style="align-items:center">
        <input class="asg-search" id="asgSearch" placeholder="이름 검색" value="${esc(G.q)}" oninput="asgSearch(this.value)" />
        <button class="ghost" onclick="asgAllStu(true)">보이는 학생 모두 선택</button>
        <button class="ghost" onclick="asgAllStu(false)">선택 해제</button>
      </div>
      <div class="asg-wrap" id="asgStuList">${shown.map(s =>
        `<button class="exam-chip${G.picked.has(s.user_id) ? ' on' : ''}" title="${esc(s.school || '')}" onclick="asgToggleStu('${s.user_id}')">${esc(s.name)}</button>`).join('') || '<span class="muted">검색 결과가 없습니다.</span>'}</div>`;

    const catSum = G.cat ? `${esc(ASG_LABEL[G.cat])}${G.src ? ' · ' + esc(G.src) : ''}${G.nums.size ? ` · ${G.nums.size}문항` : ''}` : '아직 고르지 않았습니다';
    let catBody = '';
    if (G.open === 'cat') {
      catBody = `<div class="asg-wrap">${Object.keys(ASG_PREFIX).map(k =>
        `<button class="exam-chip${G.cat === k ? ' on' : ''}" ${G.avail[k] ? '' : 'disabled'} onclick="asgCat('${k}')">${k}${G.avail[k] ? '' : ' (준비 중)'}</button>`).join('')}</div>`;
      if (G.cat) {
        const srcs = [...new Set(G.items.map(i => i.source))].sort((a, b) => G.cat === 'NCS' ? unitKey(a) - unitKey(b) : a.localeCompare(b, 'ko', { numeric: true }));
        catBody += `<div class="asg-meta" style="margin-top:12px">${G.cat === 'NCS' ? '실전문제 단원' : '시험'}을 고르세요.</div>
          <div class="asg-wrap">${srcs.map(s => `<button class="exam-chip${G.src === s ? ' on' : ''}" data-src="${esc(s)}" onclick="asgSrc(this.dataset.src)">${esc(s.replace(/^NCS 실전 /, ''))} <span style="opacity:.7">(${G.items.filter(i => i.source === s).length})</span></button>`).join('')}</div>`;
      }
      if (G.src) {
        const list = G.items.filter(i => i.source === G.src).sort((a, b) => a.number - b.number);
        catBody += `<div class="asg-meta" style="margin-top:12px">문항 번호를 고르세요. <button class="ghost" onclick="asgAllNum(true)">전체 선택</button> <button class="ghost" onclick="asgAllNum(false)">선택 해제</button></div>
          <div class="asg-wrap">${list.map(i => `<button class="exam-chip asg-num${G.nums.has(i.id) ? ' on' : ''}" onclick="asgNum('${i.id}')">${i.number}</button>`).join('')}</div>`;
      }
    }
    const dueVal = G.due || '';
    const dueSum = dueVal ? esc(kst(new Date(dueVal))) : '아직 정하지 않았습니다';
    const dueBody = G.open !== 'due' ? '' : `<div class="asg-wrap" style="align-items:center">
        <input type="datetime-local" class="asg-search" id="asgDue" value="${esc(dueVal)}" onchange="asgDue(this.value)" />
        <button class="ghost" onclick="asgDueQuick(1)">내일 이 시각</button>
        <button class="ghost" onclick="asgDueQuick(7)">1주일 뒤</button>
      </div>`;
    const ready = G.picked.size && G.nums.size && G.due && new Date(G.due) > new Date();
    $('items').innerHTML = `
      <div class="asg-step">${stepHead('stu', '대상학생', stuSum)}${stuBody}</div>
      <div class="asg-step">${stepHead('cat', '과제', catSum)}${catBody}</div>
      <div class="asg-step">${stepHead('due', '기한', dueSum)}${dueBody}</div>
      <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">
        <button class="asg-go" ${ready ? '' : 'disabled'} onclick="asgSubmit()">과제 내기</button>
        <span class="asg-sum" id="asgMsg">${G.due && new Date(G.due) <= new Date() ? '기한은 지금보다 뒤여야 합니다.' : ''}</span>
      </div>`;
    if (G.open === 'stu' && G.focusSearch) { const s = $('asgSearch'); s.focus(); s.setSelectionRange(s.value.length, s.value.length); G.focusSearch = false; }
  }
  window.asgSearch = (v) => { G.q = v; G.focusSearch = true; renderGive(); };
  window.asgToggleStu = (id) => { G.picked.has(id) ? G.picked.delete(id) : G.picked.add(id); renderGive(); };
  window.asgAllStu = (on) => {
    const q = G.q.trim();
    G.students.filter(s => !q || s.name.includes(q) || (s.school || '').includes(q)).forEach(s => on ? G.picked.add(s.user_id) : G.picked.delete(s.user_id));
    if (!on && !q) G.picked.clear();
    renderGive();
  };
  window.asgCat = async (k) => {
    if (G.cat === k) return;
    G.cat = k; G.src = ''; G.nums = new Set(); G.items = [];
    renderGive();
    const { data, error } = await db.from('items').select('id, source, number').like('id', ASG_PREFIX[k]).order('id');
    if (error) return showError(error.message);
    G.items = data || [];
    renderGive();
  };
  window.asgSrc = (s) => { if (G.src !== s) { G.src = s; G.nums = new Set(); } renderGive(); };
  window.asgNum = (id) => { G.nums.has(id) ? G.nums.delete(id) : G.nums.add(id); renderGive(); };
  window.asgAllNum = (on) => { G.items.filter(i => i.source === G.src).forEach(i => on ? G.nums.add(i.id) : G.nums.delete(i.id)); renderGive(); };
  window.asgDue = (v) => { G.due = v; renderGive(); };
  window.asgDueQuick = (days) => {
    const d = new Date(Date.now() + days * 86400000); d.setSeconds(0, 0);
    const p = (n) => String(n).padStart(2, '0');
    G.due = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
    renderGive();
  };
  window.asgSubmit = async () => {
    const ids = G.items.filter(i => i.source === G.src && G.nums.has(i.id)).sort((a, b) => a.number - b.number).map(i => i.id);
    const nums = ids.map(i => G.items.find(x => x.id === i).number);
    const title = `${G.src.replace(/^NCS 실전 /, 'NCS ')} ${nums.length > 6 ? nums.length + '문항' : nums.join('·') + '번'}`;
    const btn = document.querySelector('.asg-go'); if (btn) btn.disabled = true;
    try {
      await rpc('admin_create_assignment', {
        p_title: title, p_category: G.cat, p_source: G.src, p_item_ids: ids,
        p_due: new Date(G.due).toISOString(), p_user_ids: [...G.picked]
      });
    } catch (e) { $('asgMsg').textContent = '과제를 내지 못했습니다: ' + e.message; if (btn) btn.disabled = false; return; }
    const n = G.picked.size;
    $('sub').textContent = '';   // 고르는 순서 안내문은 지우고 결과만 보입니다.
    $('items').innerHTML = `<div class="asg-card"><h3>과제를 냈습니다</h3>
      <div class="asg-meta">${esc(title)} · 학생 ${n}명 · 기한 ${esc(kst(new Date(G.due)))}</div>
      <div style="margin-top:10px;display:flex;gap:8px"><button class="exam-chip on" onclick="document.getElementById('asgGiveBtn').click()">과제 하나 더 내기</button><button class="exam-chip" onclick="document.getElementById('asgRepBtn').click()">과제 결과 보기</button></div></div>`;
  };

  // ───────── 관리자: 과제 결과 ─────────
  repBtn.onclick = () => showReport();
  async function showReport() {
    enterView(repBtn, '과제 결과', '관리자 전용 · 과제를 낸 뒤 기한까지 답을 낸 문항을 "푼 문항"으로 셉니다. 초록 = 정답, 빨강 = 오답, 주황 = 기한 뒤에 풂, 회색 = 못 푼 문항.');
    let list;
    try { list = await rpc('admin_assignment_report'); }
    catch (e) { $('items').innerHTML = `<div class="empty">관리자만 볼 수 있습니다. (${esc(e.message)})</div>`; return; }
    if (!list.length) { $('items').innerHTML = '<div class="empty">아직 낸 과제가 없습니다. [과제 부여]에서 과제를 내 보세요.</div>'; return; }
    const now = Date.now();
    const num = (id) => Number(String(id).split('-').pop());
    $('items').innerHTML = list.map(a => {
      const closed = new Date(a.due_at) < now;
      const total = a.item_ids.length;
      const rows = a.students.map(s => {
        const solved = new Map((s.solved || []).map(x => [x.id, x.ok]));
        const late = new Set(s.late || []);
        const okN = [...solved.values()].filter(Boolean).length;
        const solvedTags = a.item_ids.filter(i => solved.has(i)).map(i => `<span class="asg-tag ${solved.get(i) ? 'asg-ok' : 'asg-ng'}">${num(i)}</span>`).join('') || '<span class="muted">없음</span>';
        const missTags = a.item_ids.filter(i => !solved.has(i)).map(i => `<span class="asg-tag ${late.has(i) ? 'asg-late' : 'asg-none'}" title="${late.has(i) ? '기한 뒤에 풂' : '못 푼 문항'}">${num(i)}</span>`).join('') || '<span class="muted">없음</span>';
        return `<tr><td><strong>${esc(s.name)}</strong></td><td>${solved.size}/${total} <span class="muted">(정답 ${okN})</span></td><td>${solvedTags}</td><td>${missTags}</td></tr>`;
      }).join('');
      const doneAll = a.students.filter(s => (s.solved || []).length >= total).length;
      return `<div class="asg-card">
        <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;align-items:flex-start">
          <div><h3>${esc(a.title)} <span class="asg-tag ${closed ? 'asg-none' : 'asg-late'}">${closed ? '마감' : '진행 중'}</span></h3>
          <div class="asg-meta">${esc(ASG_LABEL[a.category] || a.category)} · ${esc(a.source)} · 낸 날 ${esc(kst(a.created_at))} · 기한 ${esc(kst(a.due_at))} · 모두 푼 학생 ${doneAll}/${a.students.length}명</div></div>
          <button class="ghost" onclick="asgDelete('${a.id}')">과제 삭제</button>
        </div>
        <table class="user-prog asg-table" style="margin-top:10px">
          <thead><tr><th>이름</th><th>푼 문항</th><th>기한까지 푼 문항</th><th>못 푼 문항</th></tr></thead>
          <tbody>${rows || '<tr><td colspan="4" class="muted">대상 학생이 없습니다.</td></tr>'}</tbody>
        </table></div>`;
    }).join('');
  }
  window.asgDelete = async (id) => {
    if (!confirm('이 과제를 삭제할까요? 학생들의 풀이 기록은 그대로 남습니다.')) return;
    try { await rpc('admin_delete_assignment', { p_id: id }); } catch (e) { return showError(e.message); }
    showReport();
  };

  // 주소로 바로 열기: index.html?view=assign (내 과제), ?view=assign&id=… (그 과제), ?view=asggive, ?view=asgreport
  (function openFromQuery() {
    const q = new URLSearchParams(location.search);
    const v = q.get('view');
    if (!['assign', 'asggive', 'asgreport'].includes(v)) return;
    setTimeout(async () => {
      await syncButtons();
      if (v === 'assign' && !lastUid) { openAuth('login'); return; }
      if (v === 'assign') { if (q.get('id')) openMyAssignment(q.get('id')); else myBtn.click(); }
      else if (v === 'asggive' && !giveBtn.hidden) giveBtn.click();
      else if (v === 'asgreport' && !repBtn.hidden) repBtn.click();
    }, 800);
  })();
})();
