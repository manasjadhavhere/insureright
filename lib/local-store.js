const {DatabaseSync}=require('node:sqlite');
const path=require('node:path');
const {eventDate}=require('./store');

// Local venue only. Both tables are outside public/ and dist/.
module.exports=function localStore(file=path.join(__dirname,'../data/venue.sqlite')){
  const db=new DatabaseSync(file);
  db.exec(`
    PRAGMA busy_timeout=5000;
    PRAGMA synchronous=FULL;
    CREATE TABLE IF NOT EXISTS session (id INTEGER PRIMARY KEY, state TEXT NOT NULL);
    INSERT OR IGNORE INTO session VALUES(1,'null');
    CREATE TABLE IF NOT EXISTS question_pool (id INTEGER PRIMARY KEY, selection TEXT);
    INSERT OR IGNORE INTO question_pool VALUES(1,NULL);
    CREATE TABLE IF NOT EXISTS results (id TEXT PRIMARY KEY, day TEXT NOT NULL, data TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS by_day ON results(day);
  `);
  const read=db.prepare('SELECT state FROM session WHERE id=1');
  const pool=db.prepare('SELECT selection FROM question_pool WHERE id=1');
  const change=db.prepare('UPDATE question_pool SET selection=? WHERE id=1 AND selection IS ?');
  const swap=db.prepare('UPDATE session SET state=? WHERE id=1 AND state=?');
  const save=db.prepare('INSERT OR REPLACE INTO results VALUES(?,?,?)');
  const list=db.prepare('SELECT data FROM results WHERE day=?');
  return {
    readSelection:()=>pool.get().selection,
    saveSelection:(old,next)=>change.run(next,old).changes,
    read:()=>read.get().state,
    commit(old,next,row){
      db.exec('BEGIN IMMEDIATE');
      try{
        const {changes}=swap.run(next,old);
        if(changes && row)save.run(row.id,eventDate(row.startedAt),JSON.stringify(row));
        db.exec('COMMIT');
        return changes;
      }catch(error){
        db.exec('ROLLBACK');
        throw error;
      }
    },
    list:day=>list.all(day).map(row=>JSON.parse(row.data)),
    close:()=>db.close()
  };
};
