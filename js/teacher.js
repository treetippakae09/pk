/* หน้าครู: วิชา → คะแนนย่อย → กรอกคะแนน, จัดการนักเรียน */
(() => {
  const TOKEN_KEY = 'scorecard_teacher_token';
  const S = { token: sessionStorage.getItem(TOKEN_KEY), students: [], subjects: [], current: null, editingStudent: null };

  /* ---------- ตัวช่วย ---------- */
  async function call(action, payload = {}) {
    try {
      return await API.call(action, Object.assign({ token: S.token }, payload));
    } catch (err) {
      if (err.code === 'AUTH') { logoutLocal(); toast(err.message, 'err'); }
      throw err;
    }
  }

  async function busy(btn, fn) {
    const html = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = '<span class="spin"></span> กำลังบันทึก';
    try { return await fn(); }
    catch (err) { if (err.code !== 'AUTH') toast(err.message, 'err'); }
    finally { if (btn.isConnected) { btn.disabled = false; btn.innerHTML = html; } }
  }

  const sortStudents = list => list.slice().sort((a, b) =>
    classKey(a.grade, a.room).localeCompare(classKey(b.grade, b.room), 'th', { numeric: true }) ||
    (Number(a.no) || 9999) - (Number(b.no) || 9999) ||
    a.student_id.localeCompare(b.student_id, 'th', { numeric: true }));

  function allClasses() {
    const set = new Set(S.students.map(s => classKey(s.grade, s.room)));
    S.subjects.forEach(s => s.classes.forEach(c => set.add(c)));
    return sortClasses([...set]);
  }
  const subjectById = id => S.subjects.find(s => s.id === id);
  const totalMax = s => s.items.reduce((x, i) => x + i.max_score, 0);

  /* ---------- ล็อกอิน ---------- */
  function showLogin() {
    $('#appView').classList.add('hidden');
    $('#loginView').classList.remove('hidden');
    $('#pw').focus();
  }

  function logoutLocal() {
    S.token = null;
    sessionStorage.removeItem(TOKEN_KEY);
    dirty.clear();
    showLogin();
  }

  $('#loginForm').addEventListener('submit', async e => {
    e.preventDefault();
    const btn = $('#loginBtn');
    btn.disabled = true;
    btn.innerHTML = '<span class="spin"></span> กำลังตรวจสอบ';
    try {
      const { token } = await API.call('login', { password: $('#pw').value });
      S.token = token;
      sessionStorage.setItem(TOKEN_KEY, token);
      $('#pw').value = '';
      await loadAll();
      toast('ยินดีต้อนรับคุณครู 👋');
    } catch (err) {
      toast(err.message, 'err');
      $('#loginForm').classList.remove('shake'); void $('#loginForm').offsetWidth; $('#loginForm').classList.add('shake');
    } finally {
      btn.disabled = false;
      btn.innerHTML = '🔑 เข้าสู่ระบบ';
    }
  });

  async function loadAll() {
    const data = await call('bootstrap');
    S.students = data.students;
    S.subjects = data.subjects;
    $('#loginView').classList.add('hidden');
    $('#appView').classList.remove('hidden');
    renderAll();
  }

  function renderAll() {
    renderDatalists();
    renderStudents();
    renderSubjects();
    (window.TeacherApp ? window.TeacherApp.onRender : []).forEach(fn => fn());
  }

  $('#refreshBtn').addEventListener('click', async () => {
    if (!confirmLeave()) return;
    try { await loadAll(); toast('โหลดข้อมูลล่าสุดแล้ว'); } catch (e) { if (e.code !== 'AUTH') toast(e.message, 'err'); }
  });

  /* ---------- แท็บ ---------- */
  $$('.tab').forEach(t => t.addEventListener('click', () => {
    if (t.dataset.tab !== 'subjects' && !confirmLeave()) return;
    if (t.dataset.tab !== 'subjects') dirty.clear();
    switchTab(t.dataset.tab);
  }));
  function switchTab(name) {
    $$('.tab').forEach(t => t.classList.toggle('active', t.dataset.tab === name));
    $$('.panel').forEach(p => p.classList.toggle('hidden', p.id !== 'tab-' + name));
  }

  function renderDatalists() {
    const grades = [...new Set(S.students.map(s => s.grade))];
    $('#gradeList').innerHTML = sortClasses(grades).map(g => `<option value="${esc(g)}">`).join('');
    const names = [...new Set(S.subjects.map(s => s.name))];
    $('#subjectList').innerHTML = names.map(n => `<option value="${esc(n)}">`).join('');
  }

  /* =====================================================
   * แท็บ: วิชาและคะแนน
   * ===================================================== */
  function showView(v) {
    $('#subjListView').classList.toggle('hidden', v !== 'list');
    $('#subjFormView').classList.toggle('hidden', v !== 'form');
    $('#subjDetailView').classList.toggle('hidden', v !== 'detail');
  }
  const inForm = () => !$('#subjFormView').classList.contains('hidden');

  function renderSubjects() {
    renderSubjGrid();
    if (inForm()) return; // กำลังกรอกฟอร์มวิชาอยู่ ไม่เปลี่ยนหน้า
    if (S.current && subjectById(S.current)) renderDetail();
    else { S.current = null; showView('list'); }
  }

  // ----- รายการวิชา -----
  function renderSubjGrid() {
    if (!S.subjects.length) {
      $('#subjGrid').innerHTML = `<div class="card empty" style="grid-column:1/-1">
        <div class="big">📚</div><h3>ยังไม่มีวิชา</h3>
        <p class="muted">เริ่มจากสร้างวิชา แล้วเพิ่มคะแนนย่อย เช่น งานชิ้นที่ 1, สอบกลางภาค</p>
        <button class="btn pink" type="button" data-new-subj>➕ สร้างวิชาแรก</button></div>`;
      return;
    }
    $('#subjGrid').innerHTML = S.subjects.map(s => `
      <button type="button" class="card subj-card" data-open="${esc(s.id)}">
        <div class="subj-card-head" style="background:${colorFor(s.name)}">
          <span class="ic">${iconFor(s.name)}</span>
          <h3>${esc(s.name)}</h3>
        </div>
        <div class="subj-card-body">
          <div class="chips">${sortClasses(s.classes).map(c => `<span class="chip">${esc(c)}</span>`).join('')}</div>
          <div class="muted small" style="margin-top:10px">🧩 ${s.items.length} คะแนนย่อย · เต็มรวม <b>${fmt(totalMax(s))}</b></div>
          <div class="subj-open">เปิดวิชา →</div>
        </div>
      </button>`).join('');
  }

  $('#newSubjBtn').addEventListener('click', () => openSubjForm(null));
  $('#subjGrid').addEventListener('click', e => {
    if (e.target.closest('[data-new-subj]')) return openSubjForm(null);
    const card = e.target.closest('[data-open]');
    if (card) openSubject(card.dataset.open);
  });

  function openSubject(id) {
    S.current = id;
    dirty.clear();
    renderDetail();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // ----- ฟอร์มวิชา -----
  function renderClassPicker(box, selected = []) {
    const classes = allClasses();
    if (!classes.length) {
      box.innerHTML = '<p class="muted small">ยังไม่มีห้องเรียน — เพิ่มนักเรียนที่แท็บ "นักเรียน" ก่อน แล้วห้องจะขึ้นมาให้เลือก</p>';
      return;
    }
    const byGrade = {};
    classes.forEach(c => { const g = c.slice(0, c.lastIndexOf('/')); (byGrade[g] = byGrade[g] || []).push(c); });
    box.innerHTML = Object.keys(byGrade).map(g => `
      <div class="class-group">
        <span class="gname">${esc(g)}</span>
        <button type="button" class="btn sm white" data-allgrade="${esc(g)}">เลือกทั้งชั้น</button>
        <div class="chips" style="margin-top:8px">
          ${byGrade[g].map(c => `<label class="chip check-chip"><input type="checkbox" value="${esc(c)}" data-grade="${esc(g)}" ${selected.includes(c) ? 'checked' : ''}>${esc(c)}</label>`).join('')}
        </div>
      </div>`).join('');
  }
  $('#sjClasses').addEventListener('click', e => {
    const b = e.target.closest('[data-allgrade]');
    if (!b) return;
    const boxes = $$('#sjClasses input').filter(i => i.dataset.grade === b.dataset.allgrade);
    const allOn = boxes.every(i => i.checked);
    boxes.forEach(i => { i.checked = !allOn; });
  });

  function openSubjForm(subject) {
    if (!confirmLeave()) return;
    dirty.clear();
    $('#sjForm').reset();
    $('#sjId').value = subject ? subject.id : '';
    $('#sjName').value = subject ? subject.name : '';
    $('#sjFormTitle').textContent = subject ? 'แก้ไขวิชา: ' + subject.name : 'สร้างวิชาใหม่';
    renderClassPicker($('#sjClasses'), subject ? subject.classes : []);
    showView('form');
    $('#sjName').focus();
  }

  $('#sjCancel').addEventListener('click', () => {
    if (S.current && subjectById(S.current)) renderDetail();
    else showView('list');
  });

  $('#sjForm').addEventListener('submit', async e => {
    e.preventDefault();
    const subject = { id: $('#sjId').value, name: $('#sjName').value.trim(), classes: $$('#sjClasses input:checked').map(i => i.value) };
    if (!subject.classes.length) return toast('เลือกห้องเรียนอย่างน้อย 1 ห้อง', 'err');
    await busy($('#sjSave'), async () => {
      const r = await call('saveSubject', { subject });
      S.subjects = r.subjects;
      S.current = r.id;
      showView('detail');
      renderAll();
      toast(subject.id ? 'แก้ไขวิชาแล้ว ✨' : 'สร้างวิชาแล้ว 🎉 เพิ่มคะแนนย่อยได้เลย');
      if (!subject.id && $('#itTitle')) $('#itTitle').focus();
    });
  });

  // ----- หน้าวิชา -----
  const dirty = new Set(); // key = "รหัสนักเรียน|รหัสคะแนนย่อย"
  const confirmLeave = () => !dirty.size || confirm('มีคะแนนที่ยังไม่ได้บันทึก ต้องการทิ้งการเปลี่ยนแปลงหรือไม่?');
  window.addEventListener('beforeunload', e => { if (dirty.size) { e.preventDefault(); e.returnValue = ''; } });
  let gridClass = '';

  function renderDetail() {
    const s = subjectById(S.current);
    if (!s) { S.current = null; showView('list'); return; }
    const classes = sortClasses(s.classes);
    if (!classes.includes(gridClass)) gridClass = classes[0] || '';
    showView('detail');

    $('#subjDetailView').innerHTML = `
      <div class="row" style="margin-bottom:14px">
        <button class="btn white sm" type="button" data-act="back">← วิชาทั้งหมด</button>
      </div>

      <div class="card subj-banner" style="--tint:${colorFor(s.name)}">
        <span class="ic">${iconFor(s.name)}</span>
        <div style="flex:1;min-width:0">
          <h2>${esc(s.name)}</h2>
          <div class="chips" style="margin-top:6px">${classes.map(c => `<span class="chip">${esc(c)}</span>`).join('')}</div>
        </div>
        <div class="row">
          <button class="btn white sm" type="button" data-act="edit-subj">✏️ แก้ไขวิชา</button>
          <button class="btn white sm" type="button" data-act="del-subj">🗑️ ลบวิชา</button>
        </div>
      </div>

      <div class="card">
        <div class="card-title"><span class="bubble">🧩</span> คะแนนย่อยในวิชา <span class="muted small" style="font-family:Mali;font-weight:600">· เต็มรวม ${fmt(totalMax(s))}</span></div>
        <div class="item-list">
          ${s.items.map((it, i) => `
            <div class="item-pill">
              <span class="n">${i + 1}</span>
              <span class="t">${esc(it.title)}</span>
              <span class="m">เต็ม ${fmt(it.max_score)}</span>
              <button type="button" class="mini" data-act="edit-item" data-id="${esc(it.id)}" title="แก้ไข">✏️</button>
              <button type="button" class="mini" data-act="del-item" data-id="${esc(it.id)}" title="ลบ">✕</button>
            </div>`).join('') || '<p class="muted" style="margin:0">ยังไม่มีคะแนนย่อย — เพิ่มด้านล่างได้เลย เช่น "งานชิ้นที่ 1" เต็ม 10</p>'}
        </div>
        <form id="itemForm" class="item-form">
          <input type="hidden" id="itId">
          <input id="itTitle" class="input" placeholder="ชื่อคะแนนย่อย เช่น สอบกลางภาค" required>
          <input id="itMax" class="input" type="number" min="0.01" step="any" placeholder="คะแนนเต็ม" required>
          <button class="btn mint" id="itSave" type="submit">➕ เพิ่มคะแนนย่อย</button>
          <button class="btn white hidden" id="itCancel" type="button">ยกเลิก</button>
        </form>
      </div>

      <div class="card">
        <div class="row" style="margin-bottom:12px">
          <div class="card-title" style="margin:0"><span class="bubble">✏️</span> กรอกคะแนน</div>
          <span class="spacer"></span>
          <label class="small" for="gridClass"><b>ห้อง</b></label>
          <select id="gridClass" class="input" style="width:auto">${classes.map(c => `<option ${c === gridClass ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
        </div>
        <div id="gridArea"></div>
      </div>`;
    loadGrid();
  }

  $('#subjDetailView').addEventListener('click', async e => {
    if (e.target.id === 'itCancel') {
      $('#itId').value = ''; $('#itemForm').reset();
      $('#itSave').innerHTML = '➕ เพิ่มคะแนนย่อย';
      e.target.classList.add('hidden');
      return;
    }
    if (e.target.closest('#scSave')) return saveGrid();
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const s = subjectById(S.current);
    const act = btn.dataset.act;
    if (act === 'back') {
      if (!confirmLeave()) return;
      dirty.clear(); S.current = null; showView('list');
    } else if (act === 'edit-subj') {
      openSubjForm(s);
    } else if (act === 'del-subj') {
      if (!confirm(`ลบวิชา "${s.name}"?\nคะแนนย่อย ${s.items.length} รายการ และคะแนนทั้งหมดในวิชานี้จะถูกลบ`)) return;
      await busy(btn, async () => {
        const r = await call('deleteSubject', { id: s.id });
        S.subjects = r.subjects; S.current = null; dirty.clear();
        showView('list'); renderAll();
        toast('ลบวิชาแล้ว');
      });
    } else if (act === 'edit-item') {
      const it = s.items.find(x => x.id === btn.dataset.id);
      $('#itId').value = it.id; $('#itTitle').value = it.title; $('#itMax').value = it.max_score;
      $('#itSave').innerHTML = '💾 บันทึกการแก้ไข';
      $('#itCancel').classList.remove('hidden');
      $('#itTitle').focus();
    } else if (act === 'del-item') {
      const it = s.items.find(x => x.id === btn.dataset.id);
      if (!confirm(`ลบคะแนนย่อย "${it.title}"?\nคะแนนที่กรอกไว้ในช่องนี้จะถูกลบทั้งหมด`)) return;
      if (!confirmLeave()) return;
      await busy(btn, async () => {
        const r = await call('deleteItem', { id: it.id });
        S.subjects = r.subjects; dirty.clear();
        renderAll();
        toast('ลบคะแนนย่อยแล้ว');
      });
    }
  });

  $('#subjDetailView').addEventListener('submit', async e => {
    if (e.target.id !== 'itemForm') return;
    e.preventDefault();
    if (!confirmLeave()) return;
    const item = { id: $('#itId').value, subject_id: S.current, title: $('#itTitle').value.trim(), max_score: Number($('#itMax').value) };
    await busy($('#itSave'), async () => {
      const r = await call('saveItem', { item });
      S.subjects = r.subjects; dirty.clear();
      renderAll();
      toast(item.id ? 'แก้ไขคะแนนย่อยแล้ว ✨' : `เพิ่ม "${item.title}" แล้ว 🎉`);
      if (!item.id && $('#itTitle')) $('#itTitle').focus();
    });
  });

  $('#subjDetailView').addEventListener('change', e => {
    if (e.target.id !== 'gridClass') return;
    if (!confirmLeave()) { e.target.value = gridClass; return; }
    dirty.clear();
    gridClass = e.target.value;
    loadGrid();
  });

  // ----- ตารางกรอกคะแนน (ทุกคะแนนย่อยของวิชาในตารางเดียว) -----
  async function loadGrid() {
    const s = subjectById(S.current);
    const area = $('#gridArea');
    if (!s || !area) return;
    if (!s.items.length) {
      area.innerHTML = '<div class="empty"><div class="big">🧩</div><p>เพิ่มคะแนนย่อยด้านบนก่อน แล้วตารางกรอกคะแนนจะขึ้นมาที่นี่</p></div>';
      return;
    }
    const cls = gridClass;
    const list = sortStudents(S.students.filter(st => classKey(st.grade, st.room) === cls));
    if (!list.length) {
      area.innerHTML = `<div class="empty"><div class="big">🐣</div><p>ห้อง ${esc(cls)} ยังไม่มีนักเรียน — เพิ่มที่แท็บ "นักเรียน"</p></div>`;
      return;
    }
    area.innerHTML = '<p class="center"><span class="spin" style="display:inline-block;width:22px;height:22px;border:3px solid var(--ink);border-top-color:transparent;border-radius:50%;animation:spin .7s linear infinite"></span></p>';
    let scores;
    try { scores = (await call('getScores', { subjectId: s.id })).scores || {}; }
    catch (err) { area.innerHTML = `<div class="alert">${esc(err.message)}</div>`; return; }
    if (S.current !== s.id || gridClass !== cls || !$('#gridArea')) return; // เปลี่ยนหน้าระหว่างโหลด
    dirty.clear();

    $('#gridArea').innerHTML = `
      <p class="muted small" style="margin-top:0">💡 กด Enter เพื่อลงไปช่องถัดไป · วางคะแนนทั้งคอลัมน์จาก Excel ลงช่องแรกได้ · เว้นว่าง = ยังไม่มีคะแนน · ช่องรวมคำนวณให้อัตโนมัติ</p>
      <div class="table-wrap"><table class="grid-table">
        <thead><tr>
          <th class="num">เลขที่</th><th>ชื่อ-สกุล</th>
          ${s.items.map(it => `<th class="center">${esc(it.title)}<div class="th-sub">เต็ม ${fmt(it.max_score)}</div></th>`).join('')}
          <th class="center">รวม<div class="th-sub">เต็ม ${fmt(totalMax(s))}</div></th>
        </tr></thead>
        <tbody>${list.map(st => {
          const sid = st.student_id;
          const mine = scores[sid] || {};
          return `<tr>
            <td class="num">${esc(st.no)}</td>
            <td><div class="nm">${esc(st.name)}</div><div class="muted small">${esc(sid)}</div></td>
            ${s.items.map(it => {
              const v = Object.prototype.hasOwnProperty.call(mine, it.id) ? mine[it.id] : '';
              return `<td class="center"><input class="score-input" type="number" inputmode="decimal" step="any" min="0" max="${it.max_score}"
                data-sid="${esc(sid)}" data-item="${esc(it.id)}" data-max="${it.max_score}" data-orig="${esc(v)}" value="${esc(v)}"
                aria-label="${esc(it.title)} ของ ${esc(st.name)}"></td>`;
            }).join('')}
            <td class="center total-cell">-</td>
          </tr>`;
        }).join('')}</tbody>
      </table></div>
      <div class="save-bar">
        <span id="scStats" class="small"></span>
        <span class="spacer"></span>
        <button class="btn mint" id="scSave" type="button">💾 บันทึกคะแนน</button>
      </div>`;
    $$('#gridArea tbody tr').forEach(updateTotal);
    updateStats();
  }

  const keyOf = inp => inp.dataset.sid + '|' + inp.dataset.item;

  function validate(inp) {
    const v = inp.value.trim();
    const max = Number(inp.dataset.max);
    const bad = v !== '' && (isNaN(Number(v)) || Number(v) < 0 || Number(v) > max);
    inp.classList.toggle('bad', bad);
    const changed = v !== String(inp.dataset.orig);
    inp.classList.toggle('dirty', changed && !bad);
    if (changed) dirty.add(keyOf(inp)); else dirty.delete(keyOf(inp));
    return !bad;
  }

  function rowTotal(tr) {
    const vals = $$('.score-input', tr).map(i => i.value.trim()).filter(v => v !== '' && !isNaN(Number(v))).map(Number);
    return vals.length ? vals.reduce((x, y) => x + y, 0) : null;
  }
  function updateTotal(tr) {
    const t = rowTotal(tr);
    $('.total-cell', tr).textContent = t === null ? '-' : fmt(t);
  }
  function updateStats() {
    const s = subjectById(S.current);
    const rows = $$('#gridArea tbody tr');
    const totals = rows.map(rowTotal).filter(t => t !== null);
    const avg = totals.length ? totals.reduce((x, y) => x + y, 0) / totals.length : null;
    const el = $('#scStats');
    if (el && s) el.innerHTML = `มีคะแนนแล้ว <b>${totals.length}/${rows.length}</b> คน · คะแนนรวมเฉลี่ย <b>${avg === null ? '-' : fmt(avg)}</b>/${fmt(totalMax(s))}` +
      (dirty.size ? ` · <b style="color:var(--c700)">ยังไม่บันทึก ${dirty.size} ช่อง</b>` : '');
  }

  const columnOf = inp => $$('#gridArea .score-input').filter(i => i.dataset.item === inp.dataset.item);

  $('#subjDetailView').addEventListener('input', e => {
    if (!e.target.classList.contains('score-input')) return;
    validate(e.target);
    updateTotal(e.target.closest('tr'));
    updateStats();
  });

  // Enter = ลงไปแถวถัดไปในคอลัมน์เดียวกัน (สุดคอลัมน์แล้วไปคอลัมน์ถัดไป)
  $('#subjDetailView').addEventListener('keydown', e => {
    if (e.key !== 'Enter' || !e.target.classList.contains('score-input')) return;
    e.preventDefault();
    const col = columnOf(e.target);
    let next = col[col.indexOf(e.target) + (e.shiftKey ? -1 : 1)];
    if (!next && !e.shiftKey) {
      const ids = [...new Set($$('#gridArea .score-input').map(i => i.dataset.item))];
      const nid = ids[ids.indexOf(e.target.dataset.item) + 1];
      if (nid) next = $$('#gridArea .score-input').find(i => i.dataset.item === nid);
    }
    if (next) { next.focus(); next.select(); } else $('#scSave').focus();
  });

  $('#subjDetailView').addEventListener('paste', e => {
    if (!e.target.classList.contains('score-input')) return;
    const text = (e.clipboardData || window.clipboardData).getData('text');
    const lines = text.split(/\r?\n/).map(l => l.split('\t')[0].trim());
    while (lines.length && lines[lines.length - 1] === '') lines.pop();
    if (lines.length < 2) return; // วางค่าเดียวตามปกติ
    e.preventDefault();
    const col = columnOf(e.target);
    let i = col.indexOf(e.target), n = 0;
    lines.forEach(v => { if (col[i]) { col[i].value = v; validate(col[i]); updateTotal(col[i].closest('tr')); i++; n++; } });
    updateStats();
    toast(`วางคะแนน ${n} ช่องแล้ว อย่าลืมกดบันทึก`);
  });

  async function saveGrid() {
    const s = subjectById(S.current);
    const inputs = $$('#gridArea .score-input');
    if (!inputs.map(validate).every(Boolean)) return toast('มีคะแนนที่ไม่ถูกต้อง (ช่องสีแดง) — ต้องไม่เกินคะแนนเต็มและไม่ติดลบ', 'err');
    if (!dirty.size) return toast('ไม่มีอะไรเปลี่ยนแปลง');
    const changes = inputs.filter(i => dirty.has(keyOf(i))).map(i => ({
      studentId: i.dataset.sid, itemId: i.dataset.item, score: i.value.trim() === '' ? '' : Number(i.value),
    }));
    await busy($('#scSave'), async () => {
      await call('saveScores', { subjectId: s.id, scores: changes });
      inputs.forEach(i => { i.dataset.orig = i.value.trim(); i.classList.remove('dirty'); });
      dirty.clear();
      updateStats();
      toast(`บันทึกคะแนน ${changes.length} ช่องแล้ว 🎉`);
    });
  }

  /* =====================================================
   * แท็บ: นักเรียน
   * ===================================================== */
  function renderStudents() {
    const classes = sortClasses([...new Set(S.students.map(s => classKey(s.grade, s.room)))]);
    const sel = $('#stFilter');
    const cur = sel.value;
    sel.innerHTML = `<option value="">ทุกห้อง (${S.students.length} คน)</option>` +
      classes.map(c => `<option value="${esc(c)}">${esc(c)} (${S.students.filter(s => classKey(s.grade, s.room) === c).length} คน)</option>`).join('');
    if (classes.includes(cur)) sel.value = cur;

    const q = $('#stSearch').value.trim().toLowerCase();
    const list = sortStudents(S.students).filter(s =>
      (!sel.value || classKey(s.grade, s.room) === sel.value) &&
      (!q || s.name.toLowerCase().includes(q) || s.student_id.toLowerCase().includes(q)));

    if (!S.students.length) {
      $('#stTable').innerHTML = `<div class="empty"><div class="big">🐣</div><p>ยังไม่มีนักเรียน เพิ่มนักเรียนจากฟอร์มด้านบนได้เลย</p></div>`;
      return;
    }
    $('#stTable').innerHTML = `
      <div class="table-wrap"><table>
        <thead><tr><th class="num">เลขที่</th><th>รหัส</th><th>ชื่อ-สกุล</th><th>ชั้น/ห้อง</th><th></th></tr></thead>
        <tbody>${list.map(s => `
          <tr>
            <td class="num">${esc(s.no)}</td>
            <td>${esc(s.student_id)}</td>
            <td>${esc(s.name)}</td>
            <td><span class="chip" style="background:${colorFor(s.grade)}">${esc(classKey(s.grade, s.room))}</span></td>
            <td class="act">
              <button class="btn sm white" data-edit="${esc(s.student_id)}" title="แก้ไข">✏️</button>
              <button class="btn sm white" data-del="${esc(s.student_id)}" title="ลบ">🗑️</button>
            </td>
          </tr>`).join('') || '<tr><td colspan="5" class="center muted">ไม่พบนักเรียนที่ค้นหา</td></tr>'}
        </tbody>
      </table></div>`;
  }

  $('#stFilter').addEventListener('change', renderStudents);
  $('#stSearch').addEventListener('input', renderStudents);

  $('#stTable').addEventListener('click', async e => {
    const edit = e.target.closest('[data-edit]');
    const del = e.target.closest('[data-del]');
    if (edit) {
      const s = S.students.find(x => x.student_id === edit.dataset.edit);
      if (!s) return;
      S.editingStudent = s.student_id;
      $('#stId').value = s.student_id; $('#stId').readOnly = true;
      $('#stName').value = s.name; $('#stGrade').value = s.grade; $('#stRoom').value = s.room; $('#stNo').value = s.no;
      $('#stFormTitle').textContent = 'แก้ไขข้อมูล ' + s.name;
      $('#stCancel').classList.remove('hidden');
      $('#stForm').scrollIntoView({ behavior: 'smooth', block: 'center' });
      $('#stName').focus();
    }
    if (del) {
      const s = S.students.find(x => x.student_id === del.dataset.del);
      if (!s || !confirm(`ลบ ${s.name} (${s.student_id}) ออกจากระบบ?\nคะแนนทั้งหมดของนักเรียนคนนี้จะถูกลบด้วย`)) return;
      await busy(del, async () => {
        const r = await call('deleteStudent', { studentId: s.student_id });
        S.students = r.students;
        renderAll();
        toast('ลบนักเรียนแล้ว');
      });
    }
  });

  function resetStudentForm() {
    S.editingStudent = null;
    $('#stForm').reset();
    $('#stId').readOnly = false;
    $('#stFormTitle').textContent = 'เพิ่มนักเรียนทีละคน';
    $('#stCancel').classList.add('hidden');
  }
  $('#stCancel').addEventListener('click', resetStudentForm);

  $('#stForm').addEventListener('submit', async e => {
    e.preventDefault();
    const s = {
      student_id: $('#stId').value.trim(), name: $('#stName').value.trim(),
      grade: $('#stGrade').value.trim(), room: $('#stRoom').value.trim(), no: $('#stNo').value.trim(),
    };
    const exists = S.students.some(x => x.student_id === s.student_id);
    if (!S.editingStudent && exists && !confirm(`รหัส ${s.student_id} มีอยู่แล้ว ต้องการแทนที่ข้อมูลเดิมหรือไม่?`)) return;
    await busy($('#stSave'), async () => {
      const r = await call('upsertStudents', { students: [s] });
      S.students = r.students;
      const wasEdit = !!S.editingStudent;
      resetStudentForm();
      if (!wasEdit) { $('#stGrade').value = s.grade; $('#stRoom').value = s.room; $('#stId').focus(); }
      renderAll();
      toast(wasEdit ? 'แก้ไขข้อมูลแล้ว ✨' : `เพิ่ม ${s.name} แล้ว 🎉`);
    });
  });

  // ----- เพิ่มหลายคน (วางจาก Excel) -----
  function parseBulk() {
    const grade = $('#bulkGrade').value.trim();
    const room = $('#bulkRoom').value.trim();
    return $('#bulkText').value.split(/\r?\n/).map(l => l.trim()).filter(Boolean).map(line => {
      const c = line.split(/\t|,|;/).map(x => x.trim()).filter(x => x !== '');
      let no = '', id, name;
      if (c.length >= 3) [no, id, name] = c;
      else [id, name] = c;
      return { student_id: id || '', name: name || '', grade, room, no };
    });
  }
  $('#bulkText').addEventListener('input', () => {
    const n = parseBulk().length;
    $('#bulkInfo').textContent = n ? `พบ ${n} คน` : '';
  });
  $('#bulkBtn').addEventListener('click', async () => {
    const list = parseBulk();
    if (!$('#bulkGrade').value.trim() || !$('#bulkRoom').value.trim()) return toast('กรุณาระบุชั้นและห้องก่อน', 'err');
    if (!list.length) return toast('ยังไม่ได้วางรายชื่อ', 'err');
    const bad = list.findIndex(s => !s.student_id || !s.name);
    if (bad >= 0) return toast(`บรรทัดที่ ${bad + 1} ข้อมูลไม่ครบ (ต้องมีรหัสและชื่อ)`, 'err');
    await busy($('#bulkBtn'), async () => {
      const r = await call('upsertStudents', { students: list });
      S.students = r.students;
      $('#bulkText').value = ''; $('#bulkInfo').textContent = '';
      renderAll();
      toast(`เพิ่มใหม่ ${r.added} คน · อัปเดต ${r.updated} คน 🎉`);
    });
  });

  /* =====================================================
   * แท็บ: ตั้งค่า
   * ===================================================== */
  $('#pwForm').addEventListener('submit', async e => {
    e.preventDefault();
    if ($('#pwNew').value !== $('#pwNew2').value) return toast('รหัสผ่านใหม่ทั้งสองช่องไม่ตรงกัน', 'err');
    await busy(e.submitter || $('#pwForm button'), async () => {
      await call('changePassword', { oldPassword: $('#pwOld').value, newPassword: $('#pwNew').value });
      $('#pwForm').reset();
      toast('เปลี่ยนรหัสผ่านแล้ว 🔒');
    });
  });

  $('#logoutBtn').addEventListener('click', async () => {
    if (!confirmLeave()) return;
    try { await API.call('logout', { token: S.token }); } catch (e) {}
    logoutLocal();
    toast('ออกจากระบบแล้ว แล้วพบกันใหม่ 👋');
  });

  if (IS_DEMO) {
    $('#demoResetBtn').classList.remove('hidden');
    $('#demoResetBtn').addEventListener('click', () => {
      if (!confirm('ล้างข้อมูลทดลองทั้งหมดและเริ่มใหม่?')) return;
      Demo.reset();
      sessionStorage.removeItem(TOKEN_KEY);
      location.reload();
    });
  }

  // ให้ไฟล์ js/import.js เรียกใช้ได้
  window.TeacherApp = { S, call, busy, renderAll, switchTab, onRender: [] };

  /* ---------- เริ่มต้น ---------- */
  if (S.token) loadAll().catch(err => { if (err.code !== 'AUTH') { toast(err.message, 'err'); showLogin(); } });
  else showLogin();
})();
