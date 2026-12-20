//! Moteur de synchro : journal de modifications chiffré, rejoué sur les autres appareils.
//!
//! Disposition du stockage partagé :
//!
//! ```text
//! carnet-sync/<espace>/
//!   space.json                       sel, paramètres Argon2, témoin chiffré (en clair : le nom)
//!   devices/<appareil>.cjd           nom de l'appareil et dernière synchro (chiffré)
//!   journal/<appareil>/<n°>.cjl      lots de modifications, numérotés (chiffrés)
//!   blobs/<fichier>                  images et pièces jointes (chiffrées)
//! ```
//!
//! À chaque synchro, l'appareil compare son coffre à l'état connu lors de la dernière
//! synchro (empreinte de chaque ligne) : les différences deviennent un nouveau lot. Puis
//! il rejoue les lots des autres appareils qu'il n'a pas encore lus.
//!
//! Conflits : chaque modification porte une horloge hybride (`ts`) et l'horloge de la
//! version qu'elle remplace (`prev`). Si la ligne a aussi changé ici entre-temps, la plus
//! récente gagne partout ; le contenu perdant d'une page est rangé dans son historique.

use super::rows::{self, Row, TableInfo};
use super::transport::Transport;
use crate::crypto::{self, Key, KdfParams};
use crate::error::{AppError, Result};
use crate::util::now_ms;
use crate::vault::Vault;
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeSet, HashMap};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};

pub const ROOT: &str = "carnet-sync";
const FORMAT: u32 = 1;
const CHECK: &[u8] = b"carnet-sync-v1";

/// Tables dont les conflits sont signalés à l'utilisateur.
const VISIBLE: &[&str] = &["pages", "page_content", "tasks", "events"];

// ---------- Espace partagé ----------

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SpaceMeta {
    pub format: u32,
    pub id: String,
    pub name: String,
    pub created_at: i64,
    pub salt: String,
    pub m_cost: u32,
    pub t_cost: u32,
    pub p_cost: u32,
    /// Témoin chiffré : vérifie la phrase secrète sans rien déchiffrer d'autre.
    pub check: String,
}

fn space_dir(id: &str) -> String {
    format!("{ROOT}/{id}")
}

fn aad(space: &str, what: &str) -> Vec<u8> {
    format!("carnet-sync:{space}:{what}").into_bytes()
}

/// Espaces présents dans le stockage partagé (pour « rejoindre » depuis un autre appareil).
pub fn list_spaces(t: &dyn Transport) -> Result<Vec<SpaceMeta>> {
    let mut out = Vec::new();
    for id in t.list(ROOT)? {
        if let Some(b) = t.read(&format!("{}/space.json", space_dir(&id)))? {
            if let Ok(m) = serde_json::from_slice::<SpaceMeta>(&b) {
                out.push(m);
            }
        }
    }
    Ok(out)
}

/// Crée un espace chiffré par la phrase secrète. Renvoie la clé dérivée.
pub fn create_space(t: &dyn Transport, id: &str, name: &str, passphrase: &str, kdf: KdfParams) -> Result<Key> {
    check_passphrase(passphrase)?;
    let path = format!("{}/space.json", space_dir(id));
    if t.exists(&path)? {
        return Err(AppError::Invalid("Cet espace de synchro existe déjà : rejoins-le plutôt".into()));
    }
    let salt = crypto::random_bytes(crypto::SALT_LEN);
    let key = crypto::derive(passphrase, &salt, kdf)?;
    let meta = SpaceMeta {
        format: FORMAT,
        id: id.into(),
        name: name.into(),
        created_at: now_ms(),
        salt: hex::encode(&salt),
        m_cost: kdf.m_cost_kib,
        t_cost: kdf.t_cost,
        p_cost: kdf.p_cost,
        check: hex::encode(crypto::seal(&key, CHECK, &aad(id, "check"))?),
    };
    t.write(&path, &serde_json::to_vec_pretty(&meta)?)?;
    Ok(key)
}

/// Vérifie la phrase secrète d'un espace existant et renvoie la clé.
pub fn join_space(t: &dyn Transport, id: &str, passphrase: &str) -> Result<Key> {
    let raw = t
        .read(&format!("{}/space.json", space_dir(id)))?
        .ok_or_else(|| AppError::NotFound("espace de synchro".into()))?;
    let m: SpaceMeta = serde_json::from_slice(&raw)?;
    if m.format > FORMAT {
        return Err(AppError::Invalid("Cet espace vient d'une version plus récente de Carnet".into()));
    }
    let salt = hex::decode(&m.salt).map_err(|_| AppError::Invalid("space.json abîmé".into()))?;
    let key = crypto::derive(passphrase, &salt, KdfParams { m_cost_kib: m.m_cost, t_cost: m.t_cost, p_cost: m.p_cost })?;
    let check = hex::decode(&m.check).map_err(|_| AppError::Invalid("space.json abîmé".into()))?;
    match crypto::open(&key, &check, &aad(id, "check")) {
        Ok(p) if &p[..] == CHECK => Ok(key),
        _ => Err(AppError::Invalid("Phrase secrète incorrecte".into())),
    }
}

fn check_passphrase(p: &str) -> Result<()> {
    if p.chars().count() < 8 {
        return Err(AppError::Invalid("La phrase secrète doit faire au moins 8 caractères".into()));
    }
    Ok(())
}

pub fn key_from_hex(h: &str) -> Result<Key> {
    let b = hex::decode(h).map_err(|_| AppError::Invalid("Clé de synchro abîmée".into()))?;
    Key::from_bytes(&b)
}

// ---------- État local (un fichier SQLite par coffre et par appareil) ----------

pub struct Local {
    pub conn: Connection,
    pub device: String,
    pub space: String,
}

const LOCAL_SCHEMA: &str = "
CREATE TABLE IF NOT EXISTS base (tbl TEXT NOT NULL, key TEXT NOT NULL, hash TEXT NOT NULL, ts TEXT NOT NULL,
  PRIMARY KEY (tbl, key));
CREATE TABLE IF NOT EXISTS cursors (device TEXT PRIMARY KEY, seq INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS blobs (id TEXT PRIMARY KEY);
CREATE TABLE IF NOT EXISTS conflicts (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL,
  tbl TEXT NOT NULL, key TEXT NOT NULL, label TEXT NOT NULL, kept TEXT NOT NULL, other TEXT NOT NULL);
";

impl Local {
    pub fn open(path: &Path, device: &str, space: &str) -> Result<Local> {
        if let Some(d) = path.parent() {
            std::fs::create_dir_all(d)?;
        }
        let conn = Connection::open(path)?;
        conn.execute_batch("PRAGMA journal_mode = WAL;")?;
        conn.execute_batch(LOCAL_SCHEMA)?;
        let l = Local { conn, device: device.into(), space: space.into() };
        // Un état créé pour un autre espace ne vaut rien ici.
        match l.meta("space")? {
            Some(s) if s == space => {}
            Some(_) => {
                l.conn.execute_batch("DELETE FROM base; DELETE FROM cursors; DELETE FROM blobs; DELETE FROM meta;")?;
                l.set_meta("space", space)?;
            }
            None => l.set_meta("space", space)?,
        }
        Ok(l)
    }

    fn meta(&self, k: &str) -> Result<Option<String>> {
        Ok(self.conn.query_row("SELECT v FROM meta WHERE k = ?1", [k], |r| r.get(0)).optional()?)
    }

    fn set_meta(&self, k: &str, v: &str) -> Result<()> {
        self.conn.execute("INSERT OR REPLACE INTO meta (k, v) VALUES (?1, ?2)", params![k, v])?;
        Ok(())
    }

    fn next_seq(&self) -> Result<u64> {
        Ok(self.meta("seq")?.and_then(|s| s.parse().ok()).unwrap_or(0) + 1)
    }

    /// Horloge hybride : millisecondes, compteur, appareil. Comparable comme une chaîne.
    fn tick(&self) -> Result<String> {
        let last = self.meta("hlc")?.unwrap_or_default();
        let (lm, lc) = parse_ts(&last);
        let now = now_ms();
        let (m, c) = if now > lm { (now, 0) } else { (lm, lc + 1) };
        let ts = format!("{m:013}-{c:06}-{}", self.device);
        self.set_meta("hlc", &ts)?;
        Ok(ts)
    }

    fn observe(&self, ts: &str) -> Result<()> {
        let last = self.meta("hlc")?.unwrap_or_default();
        if parse_ts(ts) > parse_ts(&last) {
            let (m, c) = parse_ts(ts);
            self.set_meta("hlc", &format!("{m:013}-{c:06}-{}", self.device))?;
        }
        Ok(())
    }

    fn base(&self, tbl: &str) -> Result<HashMap<String, (String, String)>> {
        let mut st = self.conn.prepare("SELECT key, hash, ts FROM base WHERE tbl = ?1")?;
        let rows = st.query_map([tbl], |r| Ok((r.get::<_, String>(0)?, (r.get(1)?, r.get(2)?))))?;
        Ok(rows.collect::<rusqlite::Result<_>>()?)
    }

    fn base_one(&self, tbl: &str, key: &str) -> Result<Option<(String, String)>> {
        Ok(self
            .conn
            .query_row("SELECT hash, ts FROM base WHERE tbl = ?1 AND key = ?2", [tbl, key], |r| Ok((r.get(0)?, r.get(1)?)))
            .optional()?)
    }

    pub fn conflicts(&self, limit: i64) -> Result<Vec<Conflict>> {
        let mut st = self.conn.prepare("SELECT at, tbl, label, kept, other FROM conflicts ORDER BY id DESC LIMIT ?1")?;
        let rows = st.query_map([limit], |r| {
            Ok(Conflict { at: r.get(0)?, table: r.get(1)?, label: r.get(2)?, kept: r.get(3)?, other: r.get(4)? })
        })?;
        Ok(rows.collect::<rusqlite::Result<_>>()?)
    }

    pub fn clear_conflicts(&self) -> Result<()> {
        self.conn.execute("DELETE FROM conflicts", [])?;
        Ok(())
    }
}

fn parse_ts(ts: &str) -> (i64, u32) {
    let mut it = ts.splitn(3, '-');
    let m = it.next().and_then(|s| s.parse().ok()).unwrap_or(0);
    let c = it.next().and_then(|s| s.parse().ok()).unwrap_or(0);
    (m, c)
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Conflict {
    pub at: i64,
    pub table: String,
    pub label: String,
    /// "local" : la version de cet appareil a été gardée ; "remote" : celle de l'autre.
    pub kept: String,
    pub other: String,
}

// ---------- Lots ----------

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Op {
    pub t: String,
    pub k: String,
    pub ts: String,
    #[serde(default)]
    pub prev: Option<String>,
    /// `None` : ligne supprimée.
    pub row: Option<Row>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Batch {
    pub format: u32,
    pub device: String,
    pub seq: u64,
    pub schema: i64,
    pub created_at: i64,
    pub ops: Vec<Op>,
}

fn seal_json<T: Serialize>(key: &Key, v: &T, aad: &[u8]) -> Result<Vec<u8>> {
    let mut enc = flate2::write::DeflateEncoder::new(Vec::new(), flate2::Compression::default());
    enc.write_all(&serde_json::to_vec(v)?)?;
    crypto::seal(key, &enc.finish()?, aad)
}

fn open_json<T: for<'de> Deserialize<'de>>(key: &Key, blob: &[u8], aad: &[u8]) -> Result<T> {
    let plain = crypto::open(key, blob, aad)?;
    let mut out = Vec::new();
    flate2::read::DeflateDecoder::new(&plain[..]).read_to_end(&mut out)?;
    Ok(serde_json::from_slice(&out)?)
}

fn batch_path(space: &str, device: &str, seq: u64) -> String {
    format!("{}/journal/{device}/{seq:010}.cjl", space_dir(space))
}

// ---------- Envoi ----------

/// Ce que cet appareil doit envoyer : le lot et les nouvelles empreintes à retenir.
pub struct Outgoing {
    pub batch: Option<Batch>,
    base: Vec<(String, String, String, Option<String>)>, // tbl, key, ts, hash (None = supprimée)
    blobs: Vec<(String, PathBuf)>,
}

/// Compare le coffre à l'état connu et prépare le lot des différences.
pub fn collect(vault: &Vault, local: &Local) -> Result<Outgoing> {
    let mut ops = Vec::new();
    let mut base_updates = Vec::new();
    let mut blobs = Vec::new();
    for t in rows::tables(&vault.conn)? {
        let current = rows::snapshot(&vault.conn, &t)?;
        let known = local.base(&t.name)?;
        for (k, (hash, row)) in &current {
            let prev = known.get(k);
            if prev.map(|p| &p.0) == Some(hash) {
                continue;
            }
            let ts = local.tick()?;
            if let Some(p) = blob_path(vault, &t.name, row) {
                blobs.push(p);
            }
            ops.push(Op { t: t.name.clone(), k: k.clone(), ts: ts.clone(), prev: prev.map(|p| p.1.clone()), row: Some(row.clone()) });
            base_updates.push((t.name.clone(), k.clone(), ts, Some(hash.clone())));
        }
        for (k, (_, pts)) in &known {
            if !current.contains_key(k) {
                let ts = local.tick()?;
                ops.push(Op { t: t.name.clone(), k: k.clone(), ts: ts.clone(), prev: Some(pts.clone()), row: None });
                base_updates.push((t.name.clone(), k.clone(), ts, None));
            }
        }
    }
    let batch = if ops.is_empty() {
        None
    } else {
        Some(Batch {
            format: FORMAT,
            device: local.device.clone(),
            seq: local.next_seq()?,
            schema: crate::db::schema_version(&vault.conn)?,
            created_at: now_ms(),
            ops,
        })
    };
    Ok(Outgoing { batch, base: base_updates, blobs })
}

/// Fichier sur disque d'une ligne `files` ou `locked_files`.
fn blob_path(vault: &Vault, table: &str, row: &Row) -> Option<(String, PathBuf)> {
    let id = rows::text(row, "id")?;
    match table {
        "files" => {
            let cat = rows::text(row, "category")?;
            let ext = rows::text(row, "ext")?;
            if !safe_name(id) || !safe_name(cat) || !safe_name(ext) {
                return None;
            }
            Some((id.into(), vault.files_dir().join(cat).join(format!("{id}.{ext}"))))
        }
        "locked_files" if safe_name(id) => Some((id.into(), vault.files_dir().join("attachments").join(format!("{id}.bin")))),
        _ => None,
    }
}

fn safe_name(s: &str) -> bool {
    !s.is_empty() && s.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
}

/// Envoie les fichiers puis le lot, et retient le nouvel état. Sans verrou sur le coffre.
pub fn push(t: &dyn Transport, key: &Key, local: &Local, out: Outgoing) -> Result<usize> {
    let space = local.space.clone();
    for (id, path) in &out.blobs {
        let known: bool = local.conn.query_row("SELECT 1 FROM blobs WHERE id = ?1", [id], |_| Ok(true)).optional()?.is_some();
        let remote = format!("{}/blobs/{id}", space_dir(&space));
        if known || t.exists(&remote)? {
            local.conn.execute("INSERT OR IGNORE INTO blobs (id) VALUES (?1)", [id])?;
            continue;
        }
        let Ok(bytes) = std::fs::read(path) else { continue };
        t.write(&remote, &crypto::seal(key, &bytes, &aad(&space, &format!("blob:{id}")))?)?;
        local.conn.execute("INSERT OR IGNORE INTO blobs (id) VALUES (?1)", [id])?;
    }
    let Some(batch) = out.batch else { return Ok(0) };
    let n = batch.ops.len();
    let what = format!("batch:{}:{}", batch.device, batch.seq);
    t.write(&batch_path(&space, &batch.device, batch.seq), &seal_json(key, &batch, &aad(&space, &what))?)?;
    let tx = local.conn.unchecked_transaction()?;
    for (tbl, k, ts, hash) in out.base {
        match hash {
            Some(h) => tx.execute("INSERT OR REPLACE INTO base (tbl, key, hash, ts) VALUES (?1, ?2, ?3, ?4)", params![tbl, k, h, ts])?,
            None => tx.execute("DELETE FROM base WHERE tbl = ?1 AND key = ?2", params![tbl, k])?,
        };
    }
    tx.execute("INSERT OR REPLACE INTO meta (k, v) VALUES ('seq', ?1)", [batch.seq.to_string()])?;
    tx.commit()?;
    Ok(n)
}

// ---------- Appareils ----------

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeviceInfo {
    pub id: String,
    pub name: String,
    pub last_sync: i64,
    #[serde(default)]
    pub platform: String,
}

pub fn announce(t: &dyn Transport, key: &Key, local: &Local, name: &str) -> Result<()> {
    let info = DeviceInfo { id: local.device.clone(), name: name.into(), last_sync: now_ms(), platform: std::env::consts::OS.into() };
    let what = format!("device:{}", local.device);
    t.write(
        &format!("{}/devices/{}.cjd", space_dir(&local.space), local.device),
        &seal_json(key, &info, &aad(&local.space, &what))?,
    )
}

pub fn devices(t: &dyn Transport, key: &Key, space: &str) -> Result<Vec<DeviceInfo>> {
    let mut out = Vec::new();
    for f in t.list(&format!("{}/devices", space_dir(space)))? {
        let Some(id) = f.strip_suffix(".cjd") else { continue };
        let Some(b) = t.read(&format!("{}/devices/{f}", space_dir(space)))? else { continue };
        if let Ok(d) = open_json::<DeviceInfo>(key, &b, &aad(space, &format!("device:{id}"))) {
            if d.id == id {
                out.push(d);
            }
        }
    }
    out.sort_by(|a, b| b.last_sync.cmp(&a.last_sync));
    Ok(out)
}

// ---------- Réception ----------

/// Lit les lots des autres appareils pas encore rejoués, dans l'ordre, sans trou.
/// Un lot illisible (pas encore arrivé en entier) arrête la lecture de cet appareil.
pub fn fetch(t: &dyn Transport, key: &Key, local: &Local) -> Result<Vec<Batch>> {
    let space = &local.space;
    let mut out = Vec::new();
    for dev in t.list(&format!("{}/journal", space_dir(space)))? {
        if dev == local.device || !safe_name(&dev) {
            continue;
        }
        let cursor: u64 = local
            .conn
            .query_row("SELECT seq FROM cursors WHERE device = ?1", [&dev], |r| r.get::<_, i64>(0))
            .optional()?
            .unwrap_or(0) as u64;
        let mut seqs: Vec<u64> = t
            .list(&format!("{}/journal/{dev}", space_dir(space)))?
            .iter()
            .filter_map(|n| n.strip_suffix(".cjl")?.parse().ok())
            .filter(|s| *s > cursor)
            .collect();
        seqs.sort();
        let mut expect = cursor + 1;
        for s in seqs {
            if s != expect {
                break;
            }
            let Some(bytes) = t.read(&batch_path(space, &dev, s))? else { break };
            match open_json::<Batch>(key, &bytes, &aad(space, &format!("batch:{dev}:{s}"))) {
                Ok(b) if b.device == dev && b.seq == s => out.push(b),
                _ => break,
            }
            expect += 1;
        }
    }
    Ok(out)
}

/// Télécharge les fichiers référencés par le coffre qui manquent sur cet appareil.
pub fn fetch_missing_blobs(t: &dyn Transport, key: &Key, space: &str, vault: &Vault) -> Result<usize> {
    let mut missing = Vec::new();
    for table in ["files", "locked_files"] {
        let Some(info) = rows::table_info(&vault.conn, table)? else { continue };
        for (_, (_, row)) in rows::snapshot(&vault.conn, &info)? {
            if let Some((id, path)) = blob_path(vault, table, &row) {
                if !path.exists() {
                    missing.push((id, path));
                }
            }
        }
    }
    let mut n = 0;
    for (id, path) in missing {
        let Some(sealed) = t.read(&format!("{}/blobs/{id}", space_dir(space)))? else { continue };
        let Ok(bytes) = crypto::open(key, &sealed, &aad(space, &format!("blob:{id}"))) else { continue };
        if let Some(d) = path.parent() {
            std::fs::create_dir_all(d)?;
        }
        let tmp = path.with_extension("synctmp");
        std::fs::write(&tmp, &bytes[..])?;
        std::fs::rename(&tmp, &path)?;
        n += 1;
    }
    Ok(n)
}

#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ApplyReport {
    pub applied: usize,
    pub conflicts: usize,
    /// Pages dont le contenu ou les propriétés ont changé (pour recharger l'interface).
    pub pages: Vec<String>,
}

/// Rejoue les lots reçus dans le coffre.
pub fn apply(vault: &mut Vault, local: &Local, batches: &[Batch]) -> Result<ApplyReport> {
    let mut report = ApplyReport::default();
    if batches.is_empty() {
        return Ok(report);
    }
    let schema = crate::db::schema_version(&vault.conn)?;
    if let Some(b) = batches.iter().find(|b| b.schema > schema) {
        let _ = b;
        return Err(AppError::Invalid(
            "Un autre appareil utilise une version plus récente de Carnet : mets cette application à jour pour synchroniser".into(),
        ));
    }
    let infos: HashMap<String, TableInfo> = rows::tables(&vault.conn)?.into_iter().map(|t| (t.name.clone(), t)).collect();
    let names = device_names(local);
    let mut touched: BTreeSet<(String, String)> = BTreeSet::new();
    let mut new_ts: HashMap<(String, String), String> = HashMap::new();
    let mut pages_touched: BTreeSet<String> = BTreeSet::new();

    vault.conn.execute_batch("PRAGMA foreign_keys = OFF;")?;
    let res = (|| -> Result<()> {
        let tx = vault.conn.unchecked_transaction()?;
        for b in batches {
            let other = names.get(&b.device).cloned().unwrap_or_else(|| "un autre appareil".into());
            for op in &b.ops {
                local.observe(&op.ts)?;
                let Some(t) = infos.get(&op.t) else { continue };
                let k = (op.t.clone(), op.k.clone());
                let (base_hash, base_ts) = match new_ts.get(&k) {
                    Some(ts) => (None, Some(ts.clone())),
                    None => match local.base_one(&op.t, &op.k)? {
                        Some((h, ts)) => (Some(h), Some(ts)),
                        None => (None, None),
                    },
                };
                let current = rows::get(&tx, t, &op.k)?;
                let cur_hash = current.as_ref().map(rows::row_hash);
                // Modifiée ici depuis la dernière synchro (et pas par un rejeu de cette passe) ?
                let dirty = !new_ts.contains_key(&k) && cur_hash != base_hash;
                if cur_hash.is_some() && cur_hash == op.row.as_ref().map(rows::row_hash) {
                    // Déjà identique : on retient seulement l'horloge la plus récente.
                    if base_ts.as_deref().is_none_or(|b| op.ts.as_str() > b) {
                        new_ts.insert(k.clone(), op.ts.clone());
                        touched.insert(k);
                    }
                    continue;
                }
                let concurrent = dirty || op.prev != base_ts;
                let remote_wins = if !concurrent {
                    true
                } else if dirty {
                    false // la modification locale, pas encore envoyée, est la plus récente
                } else {
                    base_ts.as_deref().is_none_or(|b| op.ts.as_str() > b)
                };
                // Vrai conflit : les deux côtés ont changé depuis un état commun déjà synchronisé
                // (et non un simple rejeu dans le désordre lors de l'arrivée d'un appareil).
                let diverged = dirty || (base_ts.is_some() && !new_ts.contains_key(&k));
                if concurrent && diverged && VISIBLE.contains(&op.t.as_str()) {
                    let (loser, kept) = if remote_wins { (current.as_ref(), "remote") } else { (op.row.as_ref(), "local") };
                    let label = label_for(&tx, &op.t, op.row.as_ref().or(current.as_ref()));
                    if op.t == "page_content" {
                        if let Some(l) = loser {
                            keep_as_version(&tx, l)?;
                        }
                    }
                    local.conn.execute(
                        "INSERT INTO conflicts (at, tbl, key, label, kept, other) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
                        params![now_ms(), op.t, op.k, label, kept, other],
                    )?;
                    report.conflicts += 1;
                }
                if !remote_wins {
                    continue;
                }
                rows::put(&tx, t, &op.k, op.row.as_ref())?;
                report.applied += 1;
                if matches!(op.t.as_str(), "pages" | "page_content") {
                    if let Ok(v) = serde_json::from_str::<Vec<serde_json::Value>>(&op.k) {
                        if let Some(id) = v.first().and_then(|x| x.as_str()) {
                            pages_touched.insert(id.into());
                        }
                    }
                } else if let Some(id) = op.row.as_ref().and_then(|r| rows::text(r, "page_id")) {
                    pages_touched.insert(id.into());
                }
                new_ts.insert(k.clone(), op.ts.clone());
                touched.insert(k);
            }
        }
        for id in &pages_touched {
            reindex(&tx, id)?;
        }
        tx.commit()?;
        Ok(())
    })();
    vault.conn.execute_batch("PRAGMA foreign_keys = ON;")?;
    res?;

    // État connu : relu depuis la base, pour que la prochaine comparaison ne renvoie rien.
    let ltx = local.conn.unchecked_transaction()?;
    for b in batches {
        ltx.execute("INSERT OR REPLACE INTO cursors (device, seq) VALUES (?1, ?2)", params![b.device, b.seq as i64])?;
    }
    for (tbl, key) in &touched {
        let Some(t) = infos.get(tbl) else { continue };
        let ts = &new_ts[&(tbl.clone(), key.clone())];
        match rows::get(&vault.conn, t, key)? {
            Some(r) => ltx.execute(
                "INSERT OR REPLACE INTO base (tbl, key, hash, ts) VALUES (?1, ?2, ?3, ?4)",
                params![tbl, key, rows::row_hash(&r), ts],
            )?,
            None => ltx.execute("DELETE FROM base WHERE tbl = ?1 AND key = ?2", params![tbl, key])?,
        };
    }
    ltx.commit()?;
    report.pages = pages_touched.into_iter().collect();
    Ok(report)
}

fn device_names(local: &Local) -> HashMap<String, String> {
    local
        .meta("device_names")
        .ok()
        .flatten()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

pub fn remember_devices(local: &Local, devices: &[DeviceInfo]) -> Result<()> {
    let m: HashMap<&str, &str> = devices.iter().map(|d| (d.id.as_str(), d.name.as_str())).collect();
    local.set_meta("device_names", &serde_json::to_string(&m)?)
}

fn label_for(conn: &Connection, table: &str, row: Option<&Row>) -> String {
    let Some(row) = row else { return String::new() };
    match table {
        "page_content" => rows::text(row, "page_id")
            .and_then(|id| conn.query_row("SELECT title FROM pages WHERE id = ?1", [id], |r| r.get::<_, String>(0)).ok())
            .unwrap_or_default(),
        _ => rows::text(row, "title").unwrap_or_default().to_string(),
    }
}

/// Range le contenu perdant d'un conflit dans l'historique de la page.
fn keep_as_version(conn: &Connection, row: &Row) -> Result<()> {
    let (Some(page), Some(format), Some(data)) = (rows::text(row, "page_id"), rows::text(row, "format"), rows::blob(row, "data")) else {
        return Ok(());
    };
    if format == "encrypted" {
        return Ok(()); // une page verrouillée n'a pas d'historique en clair
    }
    let title: String = conn.query_row("SELECT title FROM pages WHERE id = ?1", [page], |r| r.get(0)).unwrap_or_default();
    let words = rows::text(row, "text").map(|t| t.split_whitespace().count() as i64).unwrap_or(0);
    conn.execute(
        "INSERT INTO page_versions (page_id, created_at, title, format, data, words) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        params![page, now_ms(), format!("{title} (conflit de synchro)"), format, data, words],
    )?;
    Ok(())
}

/// Reconstruit l'entrée plein texte d'une page après rejeu.
fn reindex(conn: &Connection, page_id: &str) -> Result<()> {
    conn.execute("DELETE FROM pages_fts WHERE page_id = ?1", [page_id])?;
    let row: Option<(String, i64, Option<String>)> = conn
        .query_row(
            "SELECT p.title, p.is_locked, c.text FROM pages p LEFT JOIN page_content c ON c.page_id = p.id WHERE p.id = ?1",
            [page_id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )
        .optional()?;
    if let Some((title, locked, text)) = row {
        let text = if locked != 0 { String::new() } else { text.unwrap_or_default() };
        conn.execute("INSERT INTO pages_fts (title, text, page_id) VALUES (?1, ?2, ?3)", params![title, text, page_id])?;
    }
    Ok(())
}

/// Une synchro complète, d'un seul tenant (tests et appareils sans interface).
pub fn sync_vault(vault: &mut Vault, local: &Local, t: &dyn Transport, key: &Key, device_name: &str) -> Result<SyncReport> {
    let out = collect(vault, local)?;
    let sent = push(t, key, local, out)?;
    let batches = fetch(t, key, local)?;
    let devs = devices(t, key, &local.space)?;
    remember_devices(local, &devs)?;
    let applied = apply(vault, local, &batches)?;
    let blobs = fetch_missing_blobs(t, key, &local.space, vault)?;
    announce(t, key, local, device_name)?;
    Ok(SyncReport { sent, received: applied.applied, conflicts: applied.conflicts, files: blobs, pages: applied.pages, at: now_ms() })
}

#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncReport {
    pub sent: usize,
    pub received: usize,
    pub conflicts: usize,
    pub files: usize,
    pub pages: Vec<String>,
    pub at: i64,
}
