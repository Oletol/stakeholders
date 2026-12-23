// Assessment: seven graded tasks (100 points), team submission links and individual scores.
// Database branches:
//   assessment/gN/links/<task>/<id>  links attached by the team
//   grades/<uid>/<task>              score of one student (written only by the teacher)
//   gradeNotes/gN/<task>             teacher's comment for the team, visible to its students once grades are published
//   config/gradesOpen                true = every student can see their own scores
import { initGroup, status, esc, GROUPS } from "./group.js";
import { uid, todayISO, formatDate } from "./db.js";

const TASKS = [
  { key: "expertise", title: "Course Expertise", short: "Course Expertise", max: 30, link: true,
    what: `Carry out a peer expertise of a course with the <a href="https://oletol.github.io/expert_examination/" target="_blank" rel="noopener">Expert Examination tool</a>. Attach a link to the document with your completed expertise.` },
  { key: "stakeholders", title: "Stakeholder Map & Customer Profile", short: "Stakeholder Map & Customer Profile", max: 10, page: "cna.html",
    what: `Complete the client profile (Task 1) and the stakeholder map (Task 3) on the <a href="cna.html">Comprehensive Needs Analysis</a> page.` },
  { key: "cna", title: "Comprehensive Needs Analysis", short: "Needs Analysis", max: 15, page: "cna.html",
    what: `Complete the other tasks of Components 1.1–1.4 on the <a href="cna.html">Comprehensive Needs Analysis</a> page.` },
  { key: "experts", title: "Working with Experts", short: "Working with Experts", max: 5, page: "experts.html",
    what: `Complete the team tasks on the <a href="experts.html">Working with Experts</a> page.` },
  { key: "minutes", title: "Minutes", short: "Minutes", max: 10, link: true,
    what: "Attach a link to the document with your meeting minutes." },
  { key: "coursemap", title: "Course Map", short: "Course Map", max: 15, page: "coursemap.html",
    what: `Build the map on the <a href="coursemap.html">Course Map</a> page.` },
  { key: "commissioned", title: "Commissioned Course", short: "Commissioned Course", max: 15, link: true,
    what: "Attach a link to a folder (for example, Google Drive) with sample materials of the course you developed for the client." }
];
const LINK_TASKS = TASKS.filter(t => t.link);
const MAX_TOTAL = TASKS.reduce((a, t) => a + t.max, 0);
const byKey = Object.fromEntries(TASKS.map(t => [t.key, t]));

/* ---------------- task overview ---------------- */
document.getElementById("taskRows").innerHTML = TASKS.map((t, i) => `
  <tr><td class="num">${i + 1}</td><td><b>${esc(t.title)}</b></td><td>${t.what}</td>
  <td>${t.link ? "Link to your work" : "Work on this website"}</td><td class="pts">${t.max}</td></tr>`).join("")
  + `<tr class="sum"><td></td><td colspan="3"><b>Total</b></td><td class="pts">${MAX_TOTAL}</td></tr>`;

/* ---------------- session ---------------- */
let started = false;
const G = await initGroup({ profile: false, onChange: g => { if (started) showGroup(g); } });
const db = G.db;
const host = document.getElementById("teams");
const shown = G.isAdmin ? GROUPS : [G.ownGroup];

let members = {}, admins = {}, grades = {}, notes = {}, companies = {}, links = {}, gradesOpen = false;

const fmt = n => String(Math.round(n * 100) / 100);
const total = rec => TASKS.reduce((a, t) => a + (Number(rec?.[t.key]) || 0), 0);
const missing = rec => TASKS.filter(t => rec?.[t.key] == null).length;
const totalHTML = rec => `<b>${fmt(total(rec))}</b> / ${MAX_TOTAL}` +
  (missing(rec) ? `<small>${missing(rec)} not graded</small>` : `<small>all graded</small>`);
const students = g => Object.entries(members["g" + g] || {}).filter(([id]) => !admins[id])
  .map(([id, name]) => ({ id, name: String(name || "").trim() || "Student" })).sort((a, b) => a.name.localeCompare(b.name));

host.innerHTML = shown.map(g => `
  <section class="card team" id="team-${g}" data-g="${g}">
    <div class="team-head"><h2>Group ${g}<span data-company></span></h2><p data-names></p></div>
    <h3>Grades</h3><div data-grades></div>
    ${G.isAdmin ? "" : `<div data-comments></div>`}
    <h3>Submitted links</h3><div class="subs">${LINK_TASKS.map(t => `
      <div class="sub" data-sub="${t.key}">
        <div class="sub-title">${esc(t.title)}</div>
        <ul data-list></ul>
        <form data-add novalidate><input type="url" placeholder="https://…" aria-label="Link for ${esc(t.title)}, Group ${g}" maxlength="1500"><button class="btn small" type="submit">Attach link</button></form>
        <div class="form-msg" role="alert"></div>
      </div>`).join("")}</div>
    ${G.isAdmin ? `<details class="notes"><summary>Comments for students · the team sees them when grades are published</summary><div class="notes-body">${TASKS.map(t => `
      <label><span class="field-label">${esc(t.title)}</span><textarea rows="2" data-note="${t.key}" maxlength="4000"></textarea></label>`).join("")}</div></details>` : ""}
  </section>`).join("");
const card = g => document.getElementById("team-" + g);

function showGroup(g) { card(g)?.scrollIntoView({ behavior: "smooth", block: "start" }); }

/* ---------------- grades ---------------- */
function renderHead(g) {
  const c = card(g);
  c.querySelector("[data-company]").textContent = companies["g" + g]?.company ? " · " + companies["g" + g].company : "";
  c.querySelector("[data-names]").textContent = students(g).map(s => s.name).join(", ") || "No members yet";
}

function renderGrades(g) {
  const box = card(g).querySelector("[data-grades]");
  if (!G.isAdmin && !gradesOpen) {
    box.innerHTML = `<p class="ws-empty">Your grades will appear here when the teacher publishes them.</p>`;
    box.dataset.sig = "";
    return;
  }
  const list = G.isAdmin ? students(g) : [{ id: G.user.uid, name: G.name }];
  if (!list.length) { box.innerHTML = `<p class="ws-empty">No students in this team yet.</p>`; box.dataset.sig = ""; return; }
  const sig = list.map(s => s.id + s.name).join("|");
  // the table is rebuilt only when the list of students changes, so typing is never interrupted
  if (box.dataset.sig !== sig) {
    box.dataset.sig = sig;
    box.innerHTML = `<div class="scroll"><table class="grades"><thead><tr><th>Student</th>${TASKS.map(t =>
      `<th>${G.isAdmin && t.page ? `<a href="${t.page}?group=${g}" title="Open the work of Group ${g}">${esc(t.short)}</a>` : esc(t.short)}<small>max ${t.max}</small></th>`).join("")}<th>Final grade</th></tr></thead><tbody>${list.map(s => `
      <tr data-uid="${esc(s.id)}"><th scope="row">${esc(s.name)}</th>${TASKS.map(t => `<td>${G.isAdmin
        ? `<input type="number" min="0" max="${t.max}" step="0.5" inputmode="decimal" data-score="${t.key}" aria-label="${esc(t.title)}, ${esc(s.name)}, maximum ${t.max}">`
        : `<span data-score="${t.key}"></span>`}</td>`).join("")}<td class="total" data-total></td></tr>`).join("")}</tbody></table></div>`;
  }
  box.querySelectorAll("tr[data-uid]").forEach(tr => {
    const rec = grades[tr.dataset.uid] || {};
    tr.querySelectorAll("[data-score]").forEach(el => {
      const v = rec[el.dataset.score];
      if (el.tagName === "INPUT") {
        if (document.activeElement !== el && !el.dataset.dirty) el.value = v ?? "";
      } else el.textContent = v ?? "–";
    });
    tr.querySelector("[data-total]").innerHTML = totalHTML(rec);
  });
}

if (G.isAdmin) {
  host.addEventListener("input", e => {
    const inp = e.target.closest("input[data-score]");
    if (inp) return editScore(inp);
    const note = e.target.closest("textarea[data-note]");
    if (note) editNote(note);
  });
  // the mouse wheel must not change a score by accident
  host.addEventListener("wheel", e => { if (e.target.matches("input[data-score]")) e.target.blur(); }, { passive: true });
}

function editScore(inp) {
  const id = inp.closest("tr").dataset.uid, key = inp.dataset.score, max = byKey[key].max;
  clearTimeout(inp._t);
  const raw = inp.value.trim();
  const v = raw === "" ? null : Number(raw);
  const bad = inp.validity.badInput || (v !== null && !(v >= 0 && v <= max));
  inp.classList.toggle("bad", bad);
  inp.title = bad ? `Enter a number from 0 to ${max}` : "";
  inp.dataset.dirty = "1";
  if (bad) { status.error(`Not saved: enter a number from 0 to ${max}`); return; }
  grades[id] = { ...(grades[id] || {}), [key]: v };
  inp.closest("tr").querySelector("[data-total]").innerHTML = totalHTML(grades[id]);
  status.saving();
  inp._t = setTimeout(async () => {
    try { await db.set(`grades/${id}/${key}`, v); status.saved(); }
    catch (err) { status.error("Unable to save the score"); console.error(err); }
    delete inp.dataset.dirty;
  }, 450);
}

function editNote(el) {
  const g = el.closest(".team").dataset.g;
  el.dataset.dirty = "1";
  status.saving();
  clearTimeout(el._t);
  el._t = setTimeout(async () => {
    try { await db.set(`gradeNotes/g${g}/${el.dataset.note}`, el.value.trim() ? el.value : null); status.saved(); }
    catch (err) { status.error("Unable to save the comment"); console.error(err); }
    delete el.dataset.dirty;
  }, 500);
}

// students: the teacher's comments of their own team, under the grades
function renderComments() {
  if (G.isAdmin) return;
  const box = card(G.ownGroup).querySelector("[data-comments]");
  const rec = gradesOpen ? notes["g" + G.ownGroup] || {} : {};
  const list = TASKS.filter(t => String(rec[t.key] || "").trim());
  const mine = grades[G.user.uid] || {};
  box.innerHTML = list.length ? `<h3>Teacher's comments</h3><div class="comments">${list.map(t => `
    <article class="comment"><header><b>${esc(t.title)}</b><span>${mine[t.key] == null ? "not graded yet" : `${esc(fmt(mine[t.key]))} / ${t.max}`}</span></header>
    <p>${esc(String(rec[t.key]).trim())}</p></article>`).join("")}</div>` : "";
}

function renderNotes() {
  host.querySelectorAll("textarea[data-note]").forEach(el => {
    if (document.activeElement === el || el.dataset.dirty) return;
    el.value = notes["g" + el.closest(".team").dataset.g]?.[el.dataset.note] || "";
  });
}

/* ---------------- links ---------------- */
function cleanUrl(text) {
  let t = String(text || "").trim();
  if (t && !/^[a-z][a-z0-9+.-]*:/i.test(t)) t = "https://" + t;
  try { const u = new URL(t); return /^https?:$/.test(u.protocol) && u.hostname.includes(".") ? u.href : null; }
  catch (e) { return null; }
}

function renderLinks(g) {
  LINK_TASKS.forEach(t => {
    const items = Object.entries(links[g]?.[t.key] || {}).filter(([, x]) => x && cleanUrl(x.url))
      .sort((a, b) => String(a[1].at).localeCompare(String(b[1].at)) || a[0].localeCompare(b[0]));
    card(g).querySelector(`[data-sub="${t.key}"] [data-list]`).innerHTML = items.length ? items.map(([id, x]) => `
      <li><a href="${esc(cleanUrl(x.url))}" target="_blank" rel="noopener noreferrer">${esc(x.url)}</a>
      <span class="by">${esc(x.by || "")}${x.at ? " · " + esc(formatDate(x.at)) : ""}</span>
      <button type="button" class="row-del" data-del="${esc(id)}" title="Remove link" aria-label="Remove link">×</button></li>`).join("")
      : `<li class="none">No link attached yet</li>`;
  });
}

host.addEventListener("submit", async e => {
  const f = e.target.closest("form[data-add]");
  if (!f) return;
  e.preventDefault();
  const sub = f.closest("[data-sub]"), g = f.closest(".team").dataset.g, msg = sub.querySelector(".form-msg");
  const inp = f.querySelector("input"), url = cleanUrl(inp.value);
  if (!url) { msg.textContent = "Paste a full web address, for example https://drive.google.com/…"; return; }
  msg.textContent = "";
  status.saving();
  try {
    await db.set(`assessment/g${g}/links/${sub.dataset.sub}/${uid()}`, { url, by: String(G.name).slice(0, 80), at: todayISO() });
    inp.value = "";
    status.saved();
  } catch (err) { msg.textContent = "The link was not saved. Please try again."; status.error("Unable to save"); console.error(err); }
});
host.addEventListener("click", async e => {
  const b = e.target.closest("[data-del]");
  if (!b || !confirm("Remove this link?")) return;
  const g = b.closest(".team").dataset.g, key = b.closest("[data-sub]").dataset.sub;
  try { await db.remove(`assessment/g${g}/links/${key}/${b.dataset.del}`); status.saved(); }
  catch (err) { status.error("Unable to remove the link"); console.error(err); }
});

/* ---------------- teacher tools ---------------- */
const denied = err => { status.error("Publish the new database rules"); console.error(err); };

if (G.isAdmin) {
  const tools = document.getElementById("teacherTools");
  tools.hidden = false;
  const openBtn = document.getElementById("openBtn"), openState = document.getElementById("openState");
  openBtn.addEventListener("click", async () => {
    try { await db.set("config/gradesOpen", gradesOpen ? null : true); status.saved(); } catch (err) { denied(err); }
  });
  db.sub("config/gradesOpen", v => {
    gradesOpen = v === true;
    openState.textContent = gradesOpen ? "Published: each student sees their own grades" : "Hidden from students";
    openState.className = "share-state " + (gradesOpen ? "on" : "off");
    openBtn.textContent = gradesOpen ? "Hide grades" : "Publish grades";
  }, denied);

  /* Suggested scores: {scores: {uid: {task: n}}, notes: {gN: {task: text}}}. Only empty cells are filled. */
  const note = document.getElementById("loadNote");
  const say = (ok, t) => { note.className = "note " + (ok ? "ok" : "err"); note.textContent = t; };
  document.getElementById("loadBtn").addEventListener("click", async () => {
    const file = document.getElementById("loadFile").files[0];
    if (!file) return say(false, "Choose the file first.");
    let data;
    try { data = JSON.parse(await file.text()); if (!data.scores) throw new Error("format"); }
    catch (err) { return say(false, "This file does not contain suggested scores."); }
    let n = 0, kept = 0;
    try {
      const known = new Set(GROUPS.flatMap(g => students(g).map(s => s.id)));
      const freshGrades = (await db.get("grades")) || {}, freshNotes = (await db.get("gradeNotes")) || {};
      for (const [id, rec] of Object.entries(data.scores)) {
        if (!known.has(id)) continue;
        const upd = {};
        for (const [k, v] of Object.entries(rec)) {
          if (!byKey[k] || typeof v !== "number" || v < 0 || v > byKey[k].max) continue;
          if (freshGrades[id]?.[k] != null) { kept++; continue; }
          upd[k] = v; n++;
        }
        if (Object.keys(upd).length) await db.update(`grades/${id}`, upd);
      }
      for (const [g, rec] of Object.entries(data.notes || {})) {
        const upd = {};
        for (const [k, v] of Object.entries(rec)) if (byKey[k] && !freshNotes[g]?.[k]) upd[k] = String(v);
        if (/^g[1-5]$/.test(g) && Object.keys(upd).length) await db.update(`gradeNotes/${g}`, upd);
      }
      say(true, `Scores added: ${n}. Existing scores kept: ${kept}.`);
    } catch (err) { say(false, "Not loaded: publish the new database rules first."); console.error(err); }
  });

  db.sub("admins", v => { admins = v || {}; GROUPS.forEach(g => { renderHead(g); renderGrades(g); }); }, denied);
  db.sub("members", v => { members = v || {}; GROUPS.forEach(g => { renderHead(g); renderGrades(g); }); }, denied);
  db.sub("grades", v => { grades = v || {}; GROUPS.forEach(renderGrades); }, denied);
  db.sub("gradeNotes", v => { notes = v || {}; renderNotes(); }, denied);
} else {
  G.onMembers(v => { members = { ["g" + G.ownGroup]: v }; renderHead(G.ownGroup); });
  members = { ["g" + G.ownGroup]: G.members };
  let stops = [];
  db.sub("config/gradesOpen", v => {
    gradesOpen = v === true;
    stops.forEach(f => f && f());
    stops = [];
    if (gradesOpen) stops = [
      db.sub(`grades/${G.user.uid}`, x => { grades = { [G.user.uid]: x || {} }; renderGrades(G.ownGroup); renderComments(); }, err => console.error(err)),
      db.sub(`gradeNotes/g${G.ownGroup}`, x => { notes = { ["g" + G.ownGroup]: x || {} }; renderComments(); }, err => console.error(err))
    ];
    renderGrades(G.ownGroup);
    renderComments();
  }, err => console.error(err));
}

db.sub("config/groups", v => { companies = v || {}; shown.forEach(renderHead); }, err => console.error(err));
shown.forEach(g => {
  renderHead(g); renderGrades(g); renderLinks(g);
  db.sub(`assessment/g${g}/links`, v => { links[g] = v || {}; renderLinks(g); }, G.isAdmin ? denied : err => console.error(err));
});
started = true;
if (G.isAdmin && new URLSearchParams(location.search).has("group") && G.group !== "1") showGroup(G.group);
