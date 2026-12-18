import { Buffer } from 'node:buffer';

const initialized = new WeakSet();
const limits = { max_record_bytes: 2_000_000, max_changes: 100 };
const maxFile = 16 * 1024 * 1024;
const idPattern = /^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,159}$/;
const validId = value => typeof value === 'string' && idPattern.test(value) && !Object.hasOwn(Object.prototype, value);
const fail = (status, error) => Object.assign(new Error(error), { status });

function init(db) {
  if (initialized.has(db)) return;
  db.exec(`
    CREATE TABLE IF NOT EXISTS sync_records(
      account TEXT, tool TEXT, collection TEXT, id TEXT, rev INTEGER PRIMARY KEY AUTOINCREMENT,
      client_rev TEXT, deleted INTEGER, payload TEXT NOT NULL, UNIQUE(account,tool,collection,id));
    CREATE INDEX IF NOT EXISTS sync_cursor ON sync_records(account,tool,rev);
    CREATE TABLE IF NOT EXISTS sync_resume(account TEXT, tool TEXT, payload TEXT NOT NULL, PRIMARY KEY(account,tool));
    CREATE TABLE IF NOT EXISTS sync_media(account TEXT, id TEXT, tool TEXT, mime TEXT, size INTEGER, bytes BLOB, PRIMARY KEY(account,id));
  `);
  initialized.add(db);
}

function send(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

async function readBody(req, maximum) {
  if (Number(req.headers['content-length']) > maximum) throw fail(413, 'too_large');
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > maximum) throw fail(413, 'too_large');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

function payload(row) { return { ...JSON.parse(row.payload), rev: row.rev }; }

function push(db, account, plan, input) {
  if (!validId(input?.tool) || !Array.isArray(input.changes) || input.changes.length > limits.max_changes) throw fail(422, 'invalid_changes');
  const tool = input.tool;
  const results = [];
  db.exec('BEGIN IMMEDIATE');
  try {
    for (const c of input.changes) {
      if (!validId(c?.id) || !validId(c.collection) || !['put','delete'].includes(c.op) ||
          !validId(c.client_rev) || !(c.base_rev === null || Number.isSafeInteger(c.base_rev))) throw fail(422, 'invalid_change');
      const key = [account,tool,c.collection,c.id];
      const result = { collection: c.collection, id: c.id };
      results.push(result);
      const old = db.prepare('SELECT * FROM sync_records WHERE account=? AND tool=? AND collection=? AND id=?').get(...key);
      if (old && old.client_rev === c.client_rev) {
        Object.assign(result, { status: 'duplicate', rev: old.rev });
        continue;
      }
      if (old && old.rev !== c.base_rev) {
        Object.assign(result, { status: 'conflict', server: payload(old) });
        continue;
      }
      if (!old && c.base_rev !== null) throw fail(422, 'unknown_record');
      const deleted = c.op === 'delete';
      const item = { collection: c.collection, id: c.id, deleted, data: deleted ? null : c.data,
        name: String(c.name || '').slice(0,256), schema_version: Number(c.schema_version) || 0,
        created_at: old ? payload(old).created_at : c.created_at || new Date().toISOString(), updated_at: new Date().toISOString() };
      const encoded = JSON.stringify(item);
      if (Buffer.byteLength(encoded) > limits.max_record_bytes) {
        Object.assign(result, { status: 'rejected', error: 'too_large' });
        continue;
      }
      if (!deleted && (!old || old.deleted)) {
        const { count } = db.prepare('SELECT count(*) count FROM sync_records WHERE account=? AND tool=? AND collection=? AND deleted=0').get(account,tool,c.collection);
        if (count >= plan.records) {
          Object.assign(result, { status: 'rejected', error: 'limit' });
          continue;
        }
      }
      const written = db.prepare('INSERT OR REPLACE INTO sync_records(account,tool,collection,id,client_rev,deleted,payload) VALUES(?,?,?,?,?,?,?)').run(...key,c.client_rev,Number(deleted),encoded);
      Object.assign(result, { status: 'applied', rev: Number(written.lastInsertRowid) });
    }
    if (input.resume) {
      const saved = db.prepare('SELECT payload FROM sync_resume WHERE account=? AND tool=?').get(account,tool);
      const resume = saved ? JSON.parse(saved.payload) : {};
      for (const [k,v] of Object.entries(input.resume)) {
        if (!validId(k) || !(v === '' || validId(v))) throw fail(422,'invalid_resume');
        resume[k] = v;
      }
      db.prepare('INSERT OR REPLACE INTO sync_resume VALUES(?,?,?)').run(account,tool,JSON.stringify(resume));
    }
    db.exec('COMMIT');
    return { results, limits };
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export async function handleSync(req,res,url,db,account,session) {
  const route = url.pathname;
  if (!['/api/sync/pull','/api/sync/push','/api/media/file','/api/media/upload'].includes(route)) return false;
  try {
    if (!account?.id) throw fail(401,'auth_required');
    if (!session?.accountStorage || !Number.isSafeInteger(session.limits?.records) || !Number.isSafeInteger(session.limits?.library)) throw fail(403,'storage_unavailable');
    const id = account.id, plan = session.limits;
    if (req.headers.origin && req.headers.origin !== url.origin) throw fail(403,'invalid_origin');
    const reading = route.endsWith('/pull') || route.endsWith('/file');
    if (req.method !== (reading ? 'GET' : 'POST')) throw fail(405,'method_not_allowed');
    init(db);
    if (route.endsWith('/pull')) {
      const tool = url.searchParams.get('tool'), since = Number(url.searchParams.get('since') || 0);
      const limit = Number(url.searchParams.get('limit') || 100);
      if (!validId(tool) || !Number.isSafeInteger(since) || since < 0 || !Number.isInteger(limit) || limit < 1 || limit > 100) throw fail(422,'invalid_cursor');
      const rows = db.prepare('SELECT payload,rev FROM sync_records WHERE account=? AND tool=? AND rev>? ORDER BY rev LIMIT ?').all(id,tool,since,limit+1);
      const more = rows.length > limit;
      if (more) rows.pop();
      const resume = db.prepare('SELECT payload FROM sync_resume WHERE account=? AND tool=?').get(id,tool);
      send(res,200,{ records: rows.map(payload), next_since:rows.at(-1)?.rev ?? since, has_more:more, resume:resume ? JSON.parse(resume.payload) : {}, limits });
    } else if (route.endsWith('/push')) {
      if (!req.headers['content-type']?.startsWith('application/json')) throw fail(415,'json_required');
      const body = await readBody(req,4_000_000);
      let input;
      try { input = JSON.parse(body.toString()); } catch { throw fail(400,'invalid_json'); }
      send(res,200,push(db,id,plan,input));
    } else if (route.endsWith('/file')) {
      const media = db.prepare('SELECT mime,bytes FROM sync_media WHERE account=? AND id=?').get(id,url.searchParams.get('id'));
      if (!media) throw fail(404,'not_found');
      res.writeHead(200, { 'Content-Type':media.mime, 'Cache-Control':'private, no-store', 'X-Content-Type-Options':'nosniff', 'Content-Security-Policy':"sandbox; default-src 'none'" });
      res.end(media.bytes);
    } else {
      const type = req.headers['content-type'] || '';
      if (!type.startsWith('multipart/form-data;')) throw fail(415,'multipart_required');
      const bytes = await readBody(req,maxFile + 8192);
      let form;
      try { form = await new Response(bytes,{headers:{'content-type':type}}).formData(); } catch { throw fail(400,'invalid_upload'); }
      const file = form.get('file'), mediaId = form.get('media_id'), tool = form.get('tool');
      if (!validId(mediaId) || !validId(tool) || !(file instanceof Blob)) throw fail(422,'invalid_upload');
      if (!/^(?:image\/(?:png|jpeg|webp|gif|avif|bmp)|audio\/(?:mpeg|mp4|ogg|wav|webm)|video\/(?:mp4|webm|ogg)|application\/pdf)$/.test(file.type)) throw fail(422,'type-error');
      if (file.size > maxFile) throw fail(413,'size-error');
      const data = Buffer.from(await file.arrayBuffer());
      const old = db.prepare('SELECT mime,bytes FROM sync_media WHERE account=? AND id=?').get(id,mediaId);
      if (old) {
        if (old.mime !== file.type || !data.equals(old.bytes)) throw fail(409,'media_id_conflict');
      } else {
        const usage = db.prepare('SELECT count(*) count, coalesce(sum(size),0) bytes FROM sync_media WHERE account=? AND tool=?').get(id,tool);
        if (usage.count >= plan.library || usage.bytes + file.size > maxFile * plan.library) throw fail(422,'limit');
        db.prepare('INSERT INTO sync_media VALUES(?,?,?,?,?,?)').run(id,mediaId,tool,file.type,file.size,data);
      }
      send(res,200,{ok:true});
    }
  } catch (error) {
    const message = error.status ? error.message : 'sync_error';
    send(res,error.status || 500,{error:message,message_type:message});
  }
  return true;
}
