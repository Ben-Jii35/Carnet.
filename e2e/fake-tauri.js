// Faux cœur Rust pour les tests de bout en bout : l'interface tourne dans un navigateur
// normal, les commandes Tauri sont servies en mémoire. Injecté avant le chargement de la page.
// `window.__CARNET_SEED__ = { pages: 5000 }` crée un gros coffre pour les mesures.
(() => {
  const seed = window.__CARNET_SEED__ || {};
  const now = () => Date.now();
  let n = 0;
  const id = () => `00000000-0000-7000-8000-${String(++n).padStart(12, "0")}`;
  const vault = {
    id: "vault-e2e",
    name: "Coffre de test",
    path: "/tmp/coffre-e2e",
    settings: {
      backup: { enabled: false, intervalMinutes: 60, onClose: false, directory: null, keep: 10 },
      security: { autoLockMinutes: 10 },
    },
  };
  // `seed.firstRun` : premier lancement, aucun coffre connu.
  const config = seed.firstRun
    ? { vaults: [], lastVault: null, theme: "light" }
    : { vaults: [{ path: vault.path, name: vault.name, lastOpened: now() }], lastVault: vault.path, theme: "light" };
  if (seed.backupFailure) config.backupFailure = { vaultPath: vault.path, message: seed.backupFailure, at: 1 };
  if (seed.backupFailure) vault.settings.backup.enabled = true;
  let current = seed.firstRun ? null : vault;
  const known = (v) => {
    config.vaults = [{ path: v.path, name: v.name, lastOpened: now() }, ...config.vaults.filter((k) => k.path !== v.path)];
    config.lastVault = v.path;
  };
  const pages = new Map();
  const isBox = (p) => p.kind === "folder" || p.kind === "database";
  const content = new Map();
  const tasks = (seed.tasks || []).map((t) => ({ id: id(), notes: "", done: false, priority: 0, parentId: null, pageId: null, rrule: null, position: 0, createdAt: now(), updatedAt: now(), ...t }));
  const databases = new Map();
  let noteLock = null;
  const secrets = new Map();
  const chats = new Map(Object.entries(seed.chats || {}));
  const starter = () => ({
    files: [
      { path: "index.html", content: '<!doctype html>\n<link rel="stylesheet" href="style.css">\n<h1>Bonjour !</h1>\n<button id="compteur">0 clic</button>\n<script src="script.js"></script>\n' },
      { path: "style.css", content: "h1 {\n  color: teal;\n}\n" },
      { path: "script.js", content: 'let n = 0;\ndocument.querySelector("#compteur").onclick = (e) => (e.target.textContent = `${++n} clic`);\n' },
    ],
  });
  const emptyDoc = (kind) =>
    kind === "code" ? starter() : kind === "drawing" ? { elements: [], appState: {}, files: {} } : kind === "mindmap" ? { root: { id: "root", text: "", children: [] } } : { type: "doc", content: [{ type: "paragraph" }] };
  const textOf = (node) => {
    if (!node || typeof node !== "object") return "";
    let s = typeof node.text === "string" ? node.text : "";
    for (const c of node.content || []) s += textOf(c) + " ";
    return s;
  };
  // Copie d'une page, ou d'une base avec ses colonnes, ses vues et ses fiches.
  function copyPage(from, parentId, title) {
    const src = pages.get(from);
    const p = create(parentId, title, src.kind);
    p.icon = src.icon;
    p.coverFile = src.coverFile;
    assign.page[p.id] = [...(assign.page[from] ?? [])];
    content.set(p.id, structuredClone(content.get(from)));
    // Une fiche garde ses valeurs dans sa base.
    const base = databases.get(src.parentId);
    const row = parentId === src.parentId && base?.rows.find((r) => r.page.id === from);
    if (row) base.rows.push({ page: p, values: { ...row.values } });
    const db = databases.get(from);
    if (db) {
      const rows = db.rows.map((r) => ({ page: create(p.id, r.page.title), values: { ...r.values } }));
      databases.set(p.id, { ...structuredClone(db), page: p, rows });
    }
    return { ...p };
  }
  function create(parentId, title, kind = "document") {
    const siblings = [...pages.values()].filter((p) => p.parentId === parentId);
    const p = {
      id: id(),
      parentId,
      kind,
      title,
      icon: null,
      position: siblings.length + 1,
      isFavorite: false,
      isLocked: false,
      isTemplate: false,
      coverFile: null,
      createdAt: now(),
      updatedAt: now(),
      trashedAt: null,
    };
    pages.set(p.id, p);
    content.set(p.id, emptyDoc(kind));
    return p;
  }
  const count = seed.pages || 0;
  let parent = null;
  for (let i = 0; i < count; i++) {
    const p = create(i % 10 === 0 ? null : parent, `Page ${i}`);
    if (i % 10 === 0) parent = p.id;
    content.set(p.id, { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: `Note ${i} sur les abeilles et le jardin.` }] }] });
  }
  // `seed.rows` : une base « Grosse base » de N lignes (Prix, Ville, Date).
  if (seed.rows) {
    const base = create(null, "Grosse base", "database");
    const cols = [["Prix", "number"], ["Ville", "text"], ["Date", "date"]].map(([name, type], position) => ({ id: id(), databaseId: base.id, name, type, options: {}, position }));
    const rows = Array.from({ length: seed.rows }, (_, i) => ({
      page: create(base.id, `Ligne ${i}`),
      values: { [cols[0].id]: i, [cols[1].id]: i === 700 ? "Saint-Remy-en-Bouzemont-Saint-Genest" : `Ville ${i % 50}`, [cols[2].id]: `2026-01-0${1 + (i % 9)}` },
    }));
    databases.set(base.id, { page: base, properties: cols, views: ["table", "board", "list", "gallery"].map((type, position) => ({ id: id(), databaseId: base.id, name: type, type, config: {}, position })), rows });
  }
  const events = [...(seed.events || [])];
  const cats = [...(seed.categories || [])];
  const props = [];
  const values = {};
  const assign = { page: {}, task: { ...seed.assign?.task }, event: { ...seed.assign?.event } };
  for (const p of pages.values()) if (seed.assign?.page?.[p.title]) assign.page[p.id] = seed.assign.page[p.title];
  for (const p of pages.values()) if (seed.icons?.[p.title]) p.icon = seed.icons[p.title];
  const touch = (pid, patch) => {
    const p = pages.get(pid);
    if (!p) throw `page ${pid} introuvable`;
    Object.assign(p, patch, { updatedAt: now() });
    return { ...p };
  };
  /** Une page et toutes ses sous-pages. */
  const family = (pid) => [pages.get(pid), ...[...pages.values()].filter((p) => p.parentId === pid).flatMap((p) => family(p.id))];
  const listeners = new Map();
  let cb = 0;
  const callbacks = new Map();

  const columnsNamed = (name) => [...databases.values()].flatMap((d) => d.properties).filter((c) => c.name === name && c.options.choices);

  const handlers = {
    bootstrap: () => ({ config: { ...config }, vault: current, error: null }),
    vault_open: ({ path }) => {
      current = { ...vault, path };
      known(current);
      return current;
    },
    vault_create: ({ parent, name }) => {
      current = { ...vault, name, path: `${parent}/${name}` };
      known(current);
      return current;
    },
    vault_close: () => {
      current = null;
      config.lastVault = null;
    },
    vault_forget: ({ path }) => (config.vaults = config.vaults.filter((v) => v.path !== path)),
    vault_is_valid: ({ path }) => !String(path).includes("introuvable"),
    "plugin:path|resolve_directory": () => "/home/test/Documents",
    pages_list: () => [...pages.values()].map((p) => ({ ...p })),
    page_create: ({ parentId, title, kind }) => {
      const p = create(parentId ?? null, title ?? "", kind ?? "document");
      // Ce qui arrive dans un dossier verrouillé l'est aussitôt.
      if (pages.get(parentId)?.sharedLock && isBox(pages.get(parentId))) Object.assign(p, { isLocked: true, sharedLock: true });
      return { ...p };
    },
    page_rename: ({ id, title }) => touch(id, { title }),
    page_set_icon: ({ id, icon }) => touch(id, { icon }),
    page_set_favorite: ({ id, favorite }) => touch(id, { isFavorite: favorite }),
    page_set_template: ({ id, template }) => touch(id, { isTemplate: template }),
    page_set_cover: ({ id, fileId }) => touch(id, { coverFile: fileId }),
    page_move: ({ id, parentId }) => touch(id, { parentId }),
    page_reorder: ({ parentId, ids }) => ids.forEach((k, i) => pages.get(k)?.parentId === parentId && (pages.get(k).position = i + 1)),
    page_trash: ({ id }) => {
      const at = now();
      for (const p of family(id)) p.trashedAt ??= at;
    },
    page_restore: ({ id }) => {
      const at = pages.get(id).trashedAt;
      for (const p of family(id)) if (p.trashedAt === at) p.trashedAt = null;
      return { ...pages.get(id) };
    },
    page_get_content: ({ id }) => ({ pageId: id, format: "tiptap-json", data: content.get(id) ?? emptyDoc("document") }),
    // `__carnetDiskFull` : le disque refuse les écritures.
    page_save_content: ({ id, doc }) => {
      if (window.__carnetDiskFull) throw "Disque plein";
      const was = content.get(id);
      content.set(id, was?.link ? { ...was, files: doc.files, folders: doc.folders ?? [] } : doc);
      touch(id, {});
    },
    file_import_bytes: (bytes) => ({ id: id(), size: bytes.length, ext: "bin", mime: "application/octet-stream", originalName: null }),
    page_duplicate: ({ id }) => copyPage(id, pages.get(id).parentId, `${pages.get(id).title} (copie)`),
    page_from_template: ({ id, parentId, title }) => copyPage(id, parentId ?? null, title),
    events_search: ({ query }) => {
      const q = query.toLowerCase();
      return events.filter((e) => e.title.toLowerCase().includes(q)).map((e) => ({ eventId: e.id, calendarId: e.calendarId, title: e.title, location: "", start: e.start, end: e.end, allDay: e.allDay, recurring: !!e.rrule, readOnly: false, color: "#3b72c4", pageId: null }));
    },
    // `seed.versions` : contenus gardés dans l'historique de chaque page.
    versions_list: ({ pageId }) => (seed.versions || []).map((_, i) => ({ id: i + 1, pageId, createdAt: now(), title: pages.get(pageId).title, words: 0 })),
    ai_chat_get: ({ pageId }) => chats.get(pageId) ?? null,
    ai_chat_set: ({ pageId, data }) => void (data ? chats.set(pageId, data) : chats.delete(pageId)),
    ai_chats_clear: () => {
      const n = chats.size;
      chats.clear();
      return n;
    },
    version_get: ({ id: v }) => ({ pageId: "", format: "", data: seed.versions[v - 1] }),
    search: ({ query, filters }) => {
      const q = String(query).toLowerCase();
      const hits = [];
      for (const p of pages.values()) {
        if (p.trashedAt || (filters?.kind && p.kind !== filters.kind)) continue;
        const t = textOf(content.get(p.id));
        if (p.title.toLowerCase().includes(q) || t.toLowerCase().includes(q)) hits.push({ pageId: p.id, title: p.title, icon: p.icon, snippet: t.slice(0, 80) });
        if (hits.length >= 30) break;
      }
      return hits;
    },
    trash_list: () => ({ pages: [...pages.values()].filter((p) => p.trashedAt), files: [] }),
    tasks_list: () => tasks,
    page_checkboxes: () => window.__CARNET_SEED__?.checkboxes ?? [],
    task_create: ({ task }) => {
      const t = { id: id(), parentId: null, position: tasks.length, createdAt: now(), updatedAt: now(), doneAt: null, ...task };
      tasks.push(t);
      return t;
    },
    backup_now: () => {
      config.backupFailure = null;
      return { fileName: "carnet.zip", path: "/tmp/carnet.zip", size: 1, createdAt: now() };
    },
    backup_protect: ({ password }) => {
      current = { ...current, backupProtected: password !== null };
      return current;
    },
    backup_needs_password: ({ path }) => path.includes("ailleurs"),
    backup_pages_open: ({ path, password }) => {
      if (path.includes("ailleurs") && password !== "cheval pile agrafe") throw "Mot de passe incorrect";
      return [
        { id: "b1", title: "Recette perdue", icon: null, kind: "document", parents: ["Cuisine"], updatedAt: now(), state: "missing" },
        { id: "b2", title: "Courses", icon: null, kind: "mindmap", parents: [], updatedAt: now(), state: "changed" },
      ];
    },
    backup_page_content: ({ id: pid }) => ({
      pageId: pid,
      format: "",
      data: pid === "b2" ? { root: { id: "root", text: "Courses", children: [{ id: "x", text: "Lait", children: [] }] } } : { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Trois œufs" }] }] },
    }),
    backup_page_restore: () => create(null, "Recette perdue"),
    backup_pages_close: () => null,
    backup_restore: ({ path, password }) => {
      if (path.includes("ailleurs") && password !== "cheval pile agrafe") throw "Mot de passe incorrect";
      return current;
    },
    backup_settings_set: ({ settings }) => {
      current.settings.backup = settings;
      return current;
    },
    lock_status: () => ({ unlocked: [], autoLockMinutes: 10 }),
    lock_hint: ({ id }) => (pages.get(id)?.sharedLock ? noteLock?.hint ?? null : null),
    // Mot de passe commun : sans chiffrement, mais avec les mêmes refus et la même portée.
    lock_share: ({ id }) => {
      if (!noteLock?.open) throw "Verrouillé : entre d'abord le mot de passe commun";
      const p = pages.get(id);
      for (const x of isBox(p) ? family(id) : [p]) Object.assign(x, { isLocked: true, sharedLock: true });
      return { ...p };
    },
    lock_unlock: ({ id, password }) => {
      if (!pages.get(id).sharedLock) return;
      if (noteLock?.password !== password) throw "Mot de passe incorrect";
      noteLock.open = true;
    },
    lock_touch: () => true,
    lock_disable: ({ id, password }) => {
      const p = pages.get(id);
      if (p.sharedLock && noteLock?.password !== password) throw "Mot de passe incorrect";
      for (const x of isBox(p) ? family(id) : [p]) Object.assign(x, { isLocked: false, sharedLock: false });
      return { ...p };
    },
    task_update: ({ id: tid, task }) => {
      const t = tasks.find((x) => x.id === tid);
      return Object.assign(t, task, t.notesLocked && { notes: "" });
    },
    task_delete: ({ id: tid }) => {
      const gone = tasks.filter((t) => t.id === tid || t.parentId === tid).sort((a, b) => Number(b.id === tid) - Number(a.id === tid));
      for (const t of gone) tasks.splice(tasks.indexOf(t), 1);
      return gone.map((t) => ({ ...t, secret: secrets.get(t.id) ?? null }));
    },
    task_restore: ({ tasks: back }) => void tasks.push(...back.map(({ secret: _, ...t }) => t)),
    // Notes de tâche verrouillées : sans chiffrement ici, mais avec les mêmes refus.
    note_lock_status: () => ({ defined: !!noteLock, hint: noteLock?.hint ?? null, locked: tasks.filter((t) => t.notesLocked).length, pages: [...pages.values()].filter((p) => p.sharedLock).length }),
    note_lock_set: ({ old, password, hint }) => {
      if (noteLock && noteLock.password !== old) throw "Mot de passe incorrect";
      noteLock = { password, hint, open: true };
    },
    note_lock_unlock: ({ password }) => {
      if (noteLock?.password !== password) throw "Mot de passe incorrect";
      noteLock.open = true;
    },
    lock_lock: () => void (noteLock && (noteLock.open = false)),
    task_notes_lock: ({ id: tid, locked }) => {
      if (!noteLock?.open) throw "Notes verrouillées : entre d'abord le mot de passe";
      const t = tasks.find((x) => x.id === tid);
      if (locked) secrets.set(tid, t.notes);
      Object.assign(t, { notesLocked: locked, notes: locked ? "" : secrets.get(tid) });
      return t;
    },
    task_notes_read: ({ id: tid }) => {
      if (!noteLock?.open) throw "Notes verrouillées : entre d'abord le mot de passe";
      return secrets.get(tid) ?? "";
    },
    task_notes_write: ({ id: tid, notes }) => {
      if (!noteLock?.open) throw "Notes verrouillées : entre d'abord le mot de passe";
      secrets.set(tid, notes);
    },
    // `seed.categories`, `seed.events`, `seed.calendars`, `seed.assign` ({ page: { titre: [ids] }, event: { id: [ids] } }).
    // `seed.classics` : le coffre accepte les catégories et propriétés classiques au premier passage.
    categories_list: () => cats.map((c) => ({ ...c, pages: Object.values(assign.page).filter((l) => l.includes(c.id)).length })),
    category_create: ({ name, color, icon }) => {
      const c = { id: id(), name, color, icon: icon ?? null, pages: 0, tasks: 0, events: 0 };
      cats.push(c);
      return c;
    },
    category_update: ({ id: cid, name, color, icon }) => Object.assign(cats.find((c) => c.id === cid), { name, color, icon }),
    classics_add: ({ classics, force }) => {
      if (!force && !seed.classics) return 0;
      seed.classics = false;
      const newCats = classics.categories.filter((c) => !cats.some((x) => x.name === c.name));
      const newProps = classics.properties.filter((p) => !props.some((x) => x.name === p.name));
      newCats.forEach((c) => handlers.category_create(c));
      newProps.forEach((p) => props.push({ id: id(), used: 0, ...p }));
      return newCats.length + newProps.length;
    },
    page_properties_list: () => props.map((p) => ({ ...p, missing: (p.options.choices || []).map((c) => c.name).filter((n) => columnsNamed(p.name).some((c) => !c.options.choices.some((y) => y.name === n))) })),
    page_property_create: ({ name, kind, options }) => {
      const p = { id: id(), name, type: kind, options, used: 0 };
      props.push(p);
      return p;
    },
    page_property_update: ({ id: pid, name, kind, options }) => Object.assign(props.find((p) => p.id === pid), { name, type: kind, options }),
    page_property_push: ({ id: pid }) => {
      const p = props.find((x) => x.id === pid);
      for (const c of columnsNamed(p.name))
        for (const x of p.options.choices) if (!c.options.choices.some((y) => y.name === x.name)) c.options.choices.push({ ...x, id: id() });
      return p;
    },
    page_property_set: ({ pageId, propertyId, value }) => {
      const v = (values[pageId] ||= {});
      if (value === null) delete v[propertyId];
      else v[propertyId] = value;
    },
    calendars_list: () => seed.calendars || [],
    categories_assignments: ({ itemType }) => assign[itemType],
    item_categories_set: ({ itemType, itemId, ids }) => void (assign[itemType][itemId] = ids),
    event_get: ({ id: eid }) => events.find((e) => e.id === eid),
    event_delete: ({ id: eid }) => void events.splice(events.findIndex((e) => e.id === eid), 1),
    event_restore: ({ event, categories }) => {
      const i = events.findIndex((e) => e.id === event.id);
      events.splice(i < 0 ? events.length : i, i < 0 ? 0 : 1, event);
      assign.event[event.id] = categories;
      return event;
    },
    // Seules les séries « chaque semaine » sont dépliées.
    agenda_range: ({ from, to }) => {
      const shift = (d, days) => new Date(Date.parse(`${d.slice(0, 10)}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10) + d.slice(10);
      return events
        .flatMap((e) => Array.from({ length: e.rrule === "FREQ=WEEKLY" ? 60 : 1 }, (_, i) => ({ e, start: shift(e.start, 7 * i), end: e.end && shift(e.end, 7 * i) })))
        .filter(({ e, start }) => start.slice(0, 10) >= from && start.slice(0, 10) < to && !e.exdates.includes(start))
        .map(({ e, start, end }) => ({ eventId: e.id, calendarId: e.calendarId, title: e.title, location: e.location ?? "", start, end, allDay: e.allDay, recurring: !!e.rrule, readOnly: false, color: "#3b72c4", pageId: null }));
    },
    event_create: ({ event }) => {
      const e = { id: id(), uid: id(), recurrenceId: "", exdates: [], ...event };
      events.push(e);
      return e;
    },
    event_update: ({ id: eid, event }) => Object.assign(events.find((e) => e.id === eid), event),
    event_skip_occurrence: ({ id: eid, occurrence }) => {
      const i = events.findIndex((e) => e.id === eid);
      return (events[i] = { ...events[i], exdates: [...events[i].exdates, occurrence] });
    },
    event_detach: ({ id: eid, occurrence, event }) => {
      handlers.event_skip_occurrence({ id: eid, occurrence });
      return handlers.event_create({ event: { ...event, rrule: null } });
    },
    // Dossier de l'ordinateur : `window.__elsewhere` joue l'autre programme.
    code_link_create: ({ parentId, path }) => {
      const p = create(parentId ?? null, path.split(/[\\/]/).pop(), "code");
      content.set(p.id, { files: seed.linked ?? [], folders: [], link: path, hidden: 0 });
      return { ...p };
    },
    code_link_choose: ({ id: pid, path }) => void content.set(pid, { files: seed.linked ?? [], folders: [], link: path, hidden: 0 }),
    code_link_check: ({ id: pid }) => {
      const found = window.__elsewhere;
      window.__elsewhere = null;
      if (found?.doc) content.set(pid, { ...content.get(pid), ...found.doc });
      return found ?? { doc: null, notices: [] };
    },
    code_link_adopt: () => {},
    code_link_show: () => {},
    code_link_import: ({ id: pid }) => {
      const { files, folders } = content.get(pid);
      content.set(pid, { files, folders });
    },
    code_paths: ({ id: pid }) => ({ files: content.get(pid).files.map((f) => f.path), folders: content.get(pid).folders ?? [] }),
    code_open: ({ path }) => void (window.__carnetBrowser = path),
    code_export: ({ id: pid, dir, name }) => ({ folder: `${dir}/${name}`, files: content.get(pid).files.length }),
    // `seed.web` : contenu de toutes les pages web.
    web_fetch: ({ url }) => ({ url, html: seed.web ?? "" }),
    markdown_export_vault: ({ entries }) => {
      window.__carnetExport = entries;
      return entries.length;
    },
    // `seed.aiReplies` : réponses successives du modèle ; les requêtes reçues sont dans `__carnetAi`.
    ai_providers: () =>
      seed.aiReplies
        ? { providers: [{ id: "p", kind: "ollama", name: "Ollama", baseUrl: "", model: "test", hasKey: false, needsKey: false, local: true }], active: "p" }
        : { providers: [], active: null },
    // Pages proches d'une demande : la page affichée, puis les autres.
    ai_pages: ({ current: c }) => [c, ...pages.keys()].filter((p, i, all) => p && all.indexOf(p) === i && !pages.get(p).isLocked && !pages.get(p).trashedAt).slice(0, 8),
    ai_run: ({ request }) => {
      (window.__carnetAi ||= []).push(request);
      const reply = seed.aiReplies.shift() ?? "";
      // `seed.aiHold` : la réponse attend `__carnetAiRelease()`, ou un arrêt.
      if (!seed.aiHold) return reply;
      return new Promise((resolve, reject) => {
        window.__carnetAiRelease = () => resolve(reply);
        window.__carnetAiCancel = () => reject("Annulé");
      });
    },
    ai_cancel: () => window.__carnetAiCancel?.(),
    db_create: ({ parentId, title }) => {
      const page = create(parentId ?? null, title ?? "", "database");
      const choice = (name, color) => ({ id: id(), name, color });
      const status = { id: id(), databaseId: page.id, name: "Statut", type: "select", position: 1, options: { choices: [choice("À faire", "gray"), choice("En cours", "blue"), choice("Terminé", "green")] } };
      databases.set(page.id, { page, properties: [status], views: [{ id: id(), databaseId: page.id, name: "Tableau", type: "table", config: {}, position: 1 }], rows: [] });
      return databases.get(page.id);
    },
    db_get: ({ id: did }) => {
      const d = databases.get(did);
      const alive = (x) => x.rows.map((r) => ({ ...r, page: pages.get(r.page.id) })).filter((r) => r.page.trashedAt === null);
      const target = (p) => p?.options.databaseId;
      const ids = new Set(d.properties.map((p) => (p.type === "reverse" ? target(p) : p.type === "rollup" ? target(d.properties.find((r) => r.id === p.options.relationId)) : null)));
      return {
        ...d,
        rows: alive(d).filter((r) => !r.page.isTemplate),
        templates: alive(d).filter((r) => r.page.isTemplate).map((r) => r.page),
        linked: [...ids].filter((x) => x && x !== did && databases.has(x)).map((x) => ({ page: pages.get(x), properties: databases.get(x).properties, rows: alive(databases.get(x)).filter((r) => !r.page.isTemplate), views: [] })),
      };
    },
    db_add_property: ({ databaseId, name, kind, options }) => {
      const d = databases.get(databaseId);
      const p = { id: id(), databaseId, name, type: kind, options, position: d.properties.length + 1 };
      d.properties.push(p);
      return p;
    },
    db_update_property: ({ id: pid, name, kind, options }) => {
      for (const d of databases.values()) for (const p of d.properties) if (p.id === pid) Object.assign(p, { name, type: kind, options });
    },
    db_move_property: ({ id: pid, position }) => {
      for (const d of databases.values()) for (const p of d.properties) if (p.id === pid) p.position = position;
      for (const d of databases.values()) d.properties.sort((a, b) => a.position - b.position);
    },
    db_move_view: ({ id: vid, position }) => {
      for (const d of databases.values()) for (const v of d.views) if (v.id === vid) v.position = position;
      for (const d of databases.values()) d.views.sort((a, b) => a.position - b.position);
    },
    db_add_view: ({ databaseId, name, kind, config: c }) => {
      const v = { id: id(), databaseId, name, type: kind, config: c, position: databases.get(databaseId).views.length + 1 };
      databases.get(databaseId).views.push(v);
      return v;
    },
    db_update_view: ({ id: vid, name, kind, config: c }) => {
      for (const d of databases.values()) for (const v of d.views) if (v.id === vid) Object.assign(v, { name, type: kind, config: c });
    },
    db_add_row: ({ databaseId, title, values }) => {
      const row = { page: create(databaseId, title), values };
      databases.get(databaseId).rows.push(row);
      return row;
    },
    db_set_value: ({ pageId, propertyId, value }) => {
      for (const d of databases.values()) for (const r of d.rows) if (r.page.id === pageId) r.values[propertyId] = value;
    },
    db_set_values: ({ propertyId, values }) => {
      for (const d of databases.values()) for (const r of d.rows) if (r.page.id in values) r.values[propertyId] = values[r.page.id] ?? undefined;
    },
    db_delete_property: ({ id: pid }) => {
      for (const d of databases.values()) {
        if (!d.properties.some((p) => p.id === pid)) continue;
        d.properties = d.properties.filter((p) => p.id !== pid);
        for (const r of d.rows) delete r.values[pid];
      }
    },
    db_restore_property: ({ property: p, values }) => {
      const d = databases.get(p.databaseId);
      d.properties = [...d.properties.filter((x) => x.id !== p.id), p].sort((a, b) => a.position - b.position);
      for (const r of d.rows) r.values[p.id] = values[r.page.id];
    },
    db_row_of: ({ pageId }) => {
      for (const d of databases.values()) for (const row of d.rows) if (row.page.id === pageId) return { properties: d.properties, row };
      return null;
    },
    db_dates: ({ from, to }) =>
      [...databases.values()].flatMap((d) =>
        d.properties
          .filter((c) => c.type === "date")
          .flatMap((c) =>
            d.rows
              .filter((r) => !r.page.trashedAt && r.values[c.id] >= from && r.values[c.id] < to)
              .map((r) => ({ pageId: r.page.id, title: pages.get(r.page.id).title, databaseId: d.page.id, databaseTitle: pages.get(d.page.id).title, propertyId: c.id, propertyName: c.name, date: r.values[c.id] })),
          ),
      ),
    db_date_columns: () => [...databases.values()].flatMap((d) => d.properties.filter((c) => c.type === "date")),
    autostart_get: () => !!config.autostart,
    autostart_set: ({ on }) => (config.autostart = on),
    page_property_values: ({ pageId }) => values[pageId] ?? {},
    clipper_status: () => false,
    update_check: () => seed.update ?? null,
    // Mini-dictionnaire : seuls ces mots sont faux.
    spell_check: ({ words }) => words.filter((w) => ["collones", "propiété"].includes(w) && !(config.spellWords || []).includes(w)),
    spell_suggest: ({ word }) => (word === "collones" ? ["colonnes", "collines"] : []),
    spell_word_add: ({ word }) => (config.spellWords = [...(config.spellWords || []), word]),
    spell_word_remove: ({ word }) => (config.spellWords = (config.spellWords || []).filter((w) => w !== word)),
    "plugin:event|listen": ({ event, handler }) => {
      listeners.set(event, [...(listeners.get(event) || []), handler]);
      return listeners.size;
    },
    "plugin:event|unlisten": () => null,
    "plugin:dialog|open": () => seed.archive ?? null,
    "plugin:dialog|save": () => seed.saveTo ?? null,
    zip_write: ({ dest, parts }) => void (window.__zip = { dest, parts }),
    xlsx_read: () => seed.sheets ?? [],
    "plugin:notification|is_permission_granted": () => false,
  };
  const LISTS = new Set("pages_list page_backlinks page_unlinked_mentions page_links_all versions_list ai_models tasks_list calendars_list agenda_range categories_list page_properties_list search backup_list".split(" "));
  const calls = [];
  window.__carnetCalls = calls;
  // Fichier d'un dossier de code, pour servir l'aperçu (voir `helpers.ts`).
  window.__carnetFile = (pid, path) => content.get(pid)?.files?.find((f) => f.path === path)?.content ?? null;
  window.__carnetAgenda = { events, assign };
  window.__TAURI_INTERNALS__ = {
    metadata: { currentWindow: { label: "main" }, currentWebview: { windowLabel: "main", label: "main" } },
    plugins: {},
    convertFileSrc: (path, protocol = "asset") => `http://${protocol}.localhost/${path}`,
    transformCallback: (fn, once) => {
      const k = ++cb;
      callbacks.set(k, fn);
      window[`_${k}`] = (x) => {
        fn(x);
        if (once) delete window[`_${k}`];
      };
      return k;
    },
    unregisterCallback: (k) => callbacks.delete(k),
    invoke: async (cmd, args = {}) => {
      // `seed.slow` : { commande: ms }, pour jouer un disque lent.
      if (seed.slow?.[cmd]) await new Promise((r) => setTimeout(r, seed.slow[cmd]));
      calls.push(cmd);
      const h = handlers[cmd];
      if (h) return structuredClone((await h(args)) ?? null);
      if (LISTS.has(cmd)) return [];
      return null;
    },
  };
  // Simule un évènement émis par le cœur (ex. « tauri://close-requested »).
  window.__carnetEmit = (event, payload = null) => {
    for (const id of listeners.get(event) || []) window[`_${id}`]?.({ event, id, payload });
  };
  window.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener: () => {} };
})();
