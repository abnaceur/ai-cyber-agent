// Run through the API container against an operator-selected recovery database.
const {Client} = require('pg');
const {createHash} = require('node:crypto');
const {S3Client, GetObjectCommand, PutObjectCommand, HeadBucketCommand, CreateBucketCommand} = require('@aws-sdk/client-s3');

async function verify() {
  const database = process.argv[2];
  // A separate recovery database, or the live database of a freshly restored installation (scripts/recovery.py).
  if (!/^aegis_recovery_[a-z0-9_]{1,44}$/.test(database || '') && database !== 'aegis') throw Error('Expected a recovery database');
  const url = new URL(process.env.DATABASE_URL);
  url.pathname = '/' + database;
  const pg = new Client({connectionString: url.toString()});
  const storage = new S3Client({region: 'us-east-1', endpoint: 'http://object-storage:8333', forcePathStyle: true,
    credentials: {accessKeyId: 'aegis-storage', secretAccessKey: process.env.OBJECT_PASSWORD}, maxAttempts: 2});
  const bucket = {Bucket: 'aegis-evidence'};
  const writeMissing = process.argv[3] === '--restore-missing';
  let checked = 0, restored = 0;
  await pg.connect();
  try {
    try { await storage.send(new HeadBucketCommand(bucket)); }
    catch (error) {
      if (!writeMissing || error.$metadata?.httpStatusCode !== 404) throw error;
      await storage.send(new CreateBucketCommand(bucket));
    }
    const tenants = await pg.query('SELECT id FROM organization ORDER BY id');
    for (const {id} of tenants.rows) {
      await pg.query('BEGIN READ ONLY');
      await pg.query("SELECT set_config('aegis.org',$1,true)", [id]);
      const artifacts = await pg.query(`SELECT e.id, s.body, s.sha256, a.object_key FROM evidence e
        JOIN snapshot s ON e.snapshot_id=s.id LEFT JOIN evidence_artifact a ON e.id=a.evidence_id ORDER BY e.id`);
      for (const row of artifacts.rows) {
        const body = Buffer.from(row.body, 'utf8');
        const digest = createHash('sha256').update(body).digest('hex');
        const key = id + '/' + row.id + '/' + digest + '.json';
        if (digest !== row.sha256 || (row.object_key && key !== row.object_key)) throw Error('Restored artifact metadata mismatch');
        const location = {...bucket, Key: key};
        let object;
        try { object = await storage.send(new GetObjectCommand(location)); }
        catch (error) {
          if (!writeMissing || error.$metadata?.httpStatusCode !== 404) throw error;
          await storage.send(new PutObjectCommand({...location, Body: body, IfNoneMatch: '*', ContentType: 'application/json', Metadata: {sha256: digest}}));
          object = await storage.send(new GetObjectCommand(location));
          restored++;
        }
        if (Number(object.ContentLength) !== body.length || !body.equals(Buffer.from(await object.Body.transformToByteArray()))) throw Error('Archived bytes differ from recovery database');
        checked++;
      }
      await pg.query('COMMIT');
    }
    console.log(JSON.stringify({database, checked, restored}));
  } finally { await pg.end(); storage.destroy(); }
}
verify().catch(error => { console.error('Artifact recovery failed:', error.name, error.$metadata?.httpStatusCode || 'Check database, archive and credentials'); process.exitCode = 1; });
