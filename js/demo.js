/* โหมดทดลอง: จำลองเซิร์ฟเวอร์ในเบราว์เซอร์ (ทำงานเหมือน apps-script/Code.gs) ใช้เมื่อยังไม่ได้ใส่ API_URL */
const Demo = (() => {
  const KEY = 'scorecard_demo_db_v3';

  function seed() {
    const names = ['ด.ช.กล้า ใจดี', 'ด.ญ.ขวัญใจ รักเรียน', 'ด.ช.คุณภัทร มีสุข', 'ด.ญ.จันทร์เพ็ญ สดใส', 'ด.ช.ชยพล ยิ้มแย้ม', 'ด.ญ.ณิชา แสงทอง'];
    const students = names.map((n, i) => ({
      student_id: String(10001 + i), name: n, grade: 'ป.4', room: i < 3 ? '1' : '2', no: String((i % 3) + 1),
    }));
    const t = i => new Date(Date.now() + i).toISOString();
    const both = ['ป.4/1', 'ป.4/2'];
    const subjects = [
      { id: 'S1', name: 'คณิตศาสตร์', classes: both, created_at: t(1) },
      { id: 'S2', name: 'วิทยาศาสตร์', classes: both, created_at: t(2) },
      { id: 'S3', name: 'ภาษาอังกฤษ', classes: ['ป.4/1'], created_at: t(3) },
      { id: 'S4', name: 'ภาษาไทย', classes: both, created_at: t(4) },
    ];
    const items = [
      { id: 'I1', subject_id: 'S1', title: 'แบบฝึกหัดบทที่ 1', max_score: 10 },
      { id: 'I2', subject_id: 'S1', title: 'สอบกลางภาค', max_score: 30 },
      { id: 'I3', subject_id: 'S1', title: 'งานกลุ่ม', max_score: 10 },
      { id: 'I4', subject_id: 'S2', title: 'โครงงานพืชผัก', max_score: 20 },
      { id: 'I5', subject_id: 'S2', title: 'สอบย่อย', max_score: 10 },
      { id: 'I6', subject_id: 'S3', title: 'สอบคำศัพท์', max_score: 10 },
      { id: 'I7', subject_id: 'S4', title: 'เขียนเรียงความ', max_score: 15 },
    ].map((x, i) => Object.assign(x, { created_at: t(10 + i) }));
    const raw = {
      10001: [9, 26, 8, 18, 7, 8, null], 10002: [7, 21, 9, 15, 6, 10, 12], 10003: [4, 13, 6, 11, 5, 5, 9],
      10004: [10, 28, 10, 19, 9, null, 14], 10005: [6, 17, 7, null, 4, null, 8], 10006: [8, 24, 8, 16, null, null, 11],
    };
    const scores = [];
    Object.keys(raw).forEach(sid => raw[sid].forEach((sc, i) => {
      if (sc !== null) scores.push({ student_id: sid, item_id: items[i].id, score: sc });
    }));
    return { students, subjects, items, scores, password: 'teacher1234', tokens: [] };
  }

  const load = () => { let db = null; try { db = JSON.parse(localStorage.getItem(KEY)); } catch (e) {} return db || seed(); };
  const save = db => localStorage.setItem(KEY, JSON.stringify(db));
  const clean = v => (v === null || v === undefined ? '' : String(v).trim());
  const blank = v => v === '' || v === null || v === undefined;
  const fail = (msg, code) => { const e = new Error(msg); e.code = code; throw e; };
  const newId = p => p + Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36);
  const subjectsOf = db => db.subjects.map(s => Object.assign({}, s, { items: db.items.filter(i => i.subject_id === s.id) }));

  function route(req, db) {
    const a = req.action;
    if (a === 'lookup') {
      const sid = clean(req.studentId);
      if (!sid) fail('กรุณากรอกรหัสประจำตัวนักเรียน');
      const st = db.students.find(s => s.student_id === sid);
      if (!st) fail('ไม่พบรหัสประจำตัวนี้ ลองตรวจสอบอีกครั้งนะ');
      const cls = `${st.grade}/${st.room}`;
      const mine = {};
      db.scores.forEach(r => { if (r.student_id === sid) mine[r.item_id] = r.score; });
      return {
        student: st,
        subjects: subjectsOf(db).filter(s => s.classes.includes(cls)).map(s => ({
          id: s.id, name: s.name,
          items: s.items.map(i => ({ id: i.id, title: i.title, max_score: i.max_score, score: i.id in mine ? mine[i.id] : null })),
        })),
      };
    }
    if (a === 'login') {
      if (String(req.password || '') !== db.password) fail('รหัสผ่านไม่ถูกต้อง');
      const token = Math.random().toString(36).slice(2) + Date.now().toString(36);
      db.tokens.push(token);
      return { token };
    }
    if (!db.tokens.includes(req.token)) fail('หมดเวลาการใช้งาน กรุณาเข้าสู่ระบบใหม่', 'AUTH');

    switch (a) {
      case 'logout': db.tokens = db.tokens.filter(t => t !== req.token); return true;
      case 'bootstrap': return { students: db.students, subjects: subjectsOf(db) };
      case 'upsertStudents': {
        const list = req.students || [];
        if (!list.length) fail('ไม่มีข้อมูลนักเรียน');
        let added = 0, updated = 0;
        list.forEach((raw, idx) => {
          const s = { student_id: clean(raw.student_id), name: clean(raw.name), grade: clean(raw.grade), room: clean(raw.room), no: clean(raw.no) };
          const where = list.length > 1 ? ` (แถวที่ ${idx + 1})` : '';
          if (!s.student_id) fail('ไม่มีรหัสประจำตัว' + where);
          if (!s.name) fail('ไม่มีชื่อนักเรียน' + where);
          if (!s.grade || !s.room) fail('ต้องระบุชั้นและห้อง' + where);
          const i = db.students.findIndex(x => x.student_id === s.student_id);
          if (i >= 0) { db.students[i] = s; updated++; } else { db.students.push(s); added++; }
        });
        return { added, updated, students: db.students };
      }
      case 'deleteStudent':
        db.students = db.students.filter(s => s.student_id !== req.studentId);
        db.scores = db.scores.filter(s => s.student_id !== req.studentId);
        return { students: db.students };
      case 'saveSubject': {
        const i = req.subject || {};
        const s = { id: clean(i.id), name: clean(i.name), classes: (i.classes || []).map(clean).filter(Boolean) };
        if (!s.name) fail('กรุณาระบุชื่อวิชา');
        if (!s.classes.length) fail('กรุณาเลือกห้องเรียนอย่างน้อย 1 ห้อง');
        const k = db.subjects.findIndex(x => x.id === s.id);
        if (k >= 0) { s.created_at = db.subjects[k].created_at; db.subjects[k] = s; }
        else { s.id = newId('S'); s.created_at = new Date().toISOString(); db.subjects.push(s); }
        return { subjects: subjectsOf(db), id: s.id };
      }
      case 'deleteSubject': {
        const ids = new Set(db.items.filter(i => i.subject_id === req.id).map(i => i.id));
        db.subjects = db.subjects.filter(s => s.id !== req.id);
        db.items = db.items.filter(i => i.subject_id !== req.id);
        db.scores = db.scores.filter(r => !ids.has(r.item_id));
        return { subjects: subjectsOf(db) };
      }
      case 'saveItem': {
        const i = req.item || {};
        const it = { id: clean(i.id), subject_id: clean(i.subject_id), title: clean(i.title), max_score: Number(i.max_score) };
        if (!db.subjects.some(s => s.id === it.subject_id)) fail('ไม่พบวิชานี้ (อาจถูกลบไปแล้ว)');
        if (!it.title) fail('กรุณาระบุชื่อคะแนนย่อย');
        if (!(it.max_score > 0)) fail('คะแนนเต็มต้องมากกว่า 0');
        const k = db.items.findIndex(x => x.id === it.id);
        if (k >= 0) {
          const over = db.scores.filter(r => r.item_id === it.id && r.score > it.max_score).length;
          if (over) fail(`มีนักเรียน ${over} คนได้คะแนนเกิน ${it.max_score} — แก้คะแนนก่อนลดคะแนนเต็ม`);
          it.created_at = db.items[k].created_at; it.subject_id = db.items[k].subject_id; db.items[k] = it;
        } else { it.id = newId('I'); it.created_at = new Date().toISOString(); db.items.push(it); }
        return { subjects: subjectsOf(db), id: it.id };
      }
      case 'deleteItem':
        db.items = db.items.filter(i => i.id !== req.id);
        db.scores = db.scores.filter(r => r.item_id !== req.id);
        return { subjects: subjectsOf(db) };
      case 'getScores': {
        const subj = subjectsOf(db).find(s => s.id === req.subjectId);
        if (!subj) fail('ไม่พบวิชานี้ (อาจถูกลบไปแล้ว)');
        const ids = new Set(subj.items.map(i => i.id));
        const map = {};
        db.scores.forEach(r => { if (ids.has(r.item_id)) (map[r.student_id] = map[r.student_id] || {})[r.item_id] = r.score; });
        return { scores: map };
      }
      case 'saveScores': {
        const subj = subjectsOf(db).find(s => s.id === req.subjectId);
        if (!subj) fail('ไม่พบวิชานี้ (อาจถูกลบไปแล้ว)');
        let saved = 0;
        (req.scores || []).forEach(x => {
          const it = subj.items.find(i => i.id === x.itemId);
          if (!it) fail(`ไม่พบคะแนนย่อยนี้ในวิชา ${subj.name} (อาจถูกลบไปแล้ว)`);
          const k = db.scores.findIndex(r => r.student_id === x.studentId && r.item_id === it.id);
          if (blank(x.score)) { if (k >= 0) db.scores.splice(k, 1); return; }
          const sc = Number(x.score);
          if (isNaN(sc) || sc < 0 || sc > it.max_score) fail(`คะแนน "${it.title}" ของรหัส ${x.studentId} ต้องอยู่ระหว่าง 0 ถึง ${it.max_score}`);
          const row = { student_id: x.studentId, item_id: it.id, score: sc };
          if (k >= 0) db.scores[k] = row; else db.scores.push(row);
          saved++;
        });
        return { saved };
      }
      case 'changePassword':
        if (String(req.oldPassword || '') !== db.password) fail('รหัสผ่านเดิมไม่ถูกต้อง');
        if (!req.newPassword || String(req.newPassword).length < 6) fail('รหัสผ่านใหม่ต้องยาวอย่างน้อย 6 ตัวอักษร');
        db.password = String(req.newPassword);
        return true;
    }
    fail('ไม่รู้จักคำสั่ง: ' + a);
  }

  return {
    handle(req) {
      return new Promise((resolve, reject) => setTimeout(() => {
        const db = load();
        try {
          const out = route(req, db);
          save(db);
          resolve(JSON.parse(JSON.stringify(out)));
        } catch (e) { reject(e); }
      }, 250));
    },
    reset() { localStorage.removeItem(KEY); },
  };
})();
