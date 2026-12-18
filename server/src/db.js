const fs = require('fs');
const path = require('path');
const initSqlJs = require('sql.js');

const DB_DIR = path.join(__dirname, '..', 'data');
const DB_FILE = path.join(DB_DIR, 'cricpulse.db');

class DatabaseStore {
  constructor() {
    this.db = null;
    this.ready = false;
  }

  async init() {
    fs.mkdirSync(DB_DIR, { recursive: true });
    const SQL = await initSqlJs();

    if (fs.existsSync(DB_FILE)) {
      const fileBuffer = fs.readFileSync(DB_FILE);
      this.db = new SQL.Database(fileBuffer);
    } else {
      this.db = new SQL.Database();
    }

    this.db.run(`
      CREATE TABLE IF NOT EXISTS match_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        match_id TEXT NOT NULL,
        ball_index INTEGER NOT NULL,
        over_ball TEXT NOT NULL,
        innings INTEGER NOT NULL,
        runs_scored INTEGER NOT NULL,
        wickets_lost INTEGER NOT NULL,
        event_type TEXT NOT NULL,
        win_prob_a REAL NOT NULL,
        win_prob_b REAL NOT NULL,
        momentum_score REAL NOT NULL,
        commentary TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS whatif_simulations (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        match_id TEXT NOT NULL,
        from_ball_index INTEGER NOT NULL,
        from_over_ball TEXT NOT NULL,
        scenario_name TEXT NOT NULL,
        actual_prob_a REAL NOT NULL,
        simulated_prob_a REAL NOT NULL,
        delta_a REAL NOT NULL,
        payload_json TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
    `);

    this._persist();
    this.ready = true;
    console.log(`[SQLite] Initialized database at ${DB_FILE}`);
  }

  _persist() {
    if (!this.db) return;
    const data = this.db.export();
    fs.writeFileSync(DB_FILE, Buffer.from(data));
  }

  recordBallEvent(matchId, ball) {
    if (!this.ready) return;
    this.db.run(
      `INSERT INTO match_events (
        match_id, ball_index, over_ball, innings, runs_scored, wickets_lost,
        event_type, win_prob_a, win_prob_b, momentum_score, commentary, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        matchId,
        ball.ballIndex,
        ball.overBall,
        ball.innings,
        ball.runsScored,
        ball.wicketsLost,
        ball.eventType,
        ball.ml.win_prob_team_a,
        ball.ml.win_prob_team_b,
        ball.ml.momentum_score,
        ball.commentary,
        new Date().toISOString(),
      ]
    );
    // Persist periodically on milestone/over boundary or every 6 balls to reduce disk I/O
    if (ball.ballIndex % 6 === 0 || ball.isWicket) {
      this._persist();
    }
  }

  saveSimulation(record) {
    if (!this.ready) return null;
    const createdAt = new Date().toISOString();
    this.db.run(
      `INSERT INTO whatif_simulations (
        match_id, from_ball_index, from_over_ball, scenario_name,
        actual_prob_a, simulated_prob_a, delta_a, payload_json, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        record.matchId,
        record.fromBallIndex,
        record.fromOverBall,
        record.scenarioName,
        record.actualProbA,
        record.simulatedProbA,
        record.deltaA,
        JSON.stringify(record.payload),
        createdAt,
      ]
    );
    this._persist();
    const res = this.db.exec('SELECT last_insert_rowid() AS id');
    const id = res[0]?.values?.[0]?.[0] || Date.now();
    return { id, ...record, createdAt };
  }

  getSimulations(matchId, limit = 15) {
    if (!this.ready) return [];
    const stmt = this.db.prepare(
      `SELECT id, match_id, from_ball_index, from_over_ball, scenario_name,
              actual_prob_a, simulated_prob_a, delta_a, payload_json, created_at
       FROM whatif_simulations
       WHERE match_id = ?
       ORDER BY id DESC
       LIMIT ?`
    );
    stmt.bind([matchId, limit]);
    const rows = [];
    while (stmt.step()) {
      const row = stmt.getAsObject();
      rows.push({
        id: row.id,
        matchId: row.match_id,
        fromBallIndex: row.from_ball_index,
        fromOverBall: row.from_over_ball,
        scenarioName: row.scenario_name,
        actualProbA: row.actual_prob_a,
        simulatedProbA: row.simulated_prob_a,
        deltaA: row.delta_a,
        payload: JSON.parse(row.payload_json || '{}'),
        createdAt: row.created_at,
      });
    }
    stmt.free();
    return rows;
  }

  getRecentMatchEvents(matchId, limit = 20) {
    if (!this.ready) return [];
    const stmt = this.db.prepare(
      `SELECT * FROM match_events WHERE match_id = ? ORDER BY id DESC LIMIT ?`
    );
    stmt.bind([matchId, limit]);
    const rows = [];
    while (stmt.step()) {
      rows.push(stmt.getAsObject());
    }
    stmt.free();
    return rows;
  }
}

module.exports = { DatabaseStore };
