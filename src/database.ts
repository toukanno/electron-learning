import Database from 'better-sqlite3';
import { ipcMain } from 'electron';
import path from 'path';
import { app } from 'electron';

let db: Database.Database | null = null;

export function initDatabase(): void {
  const dbPath = path.join(app.getPath('userData'), 'learning.db');
  db = new Database(dbPath);

  // WAL モードで高速化
  db.pragma('journal_mode = WAL');

  // テーブル作成
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      created_at TEXT DEFAULT (datetime('now'))
    )
  `);

  // IPC ハンドラー登録
  ipcMain.handle('db:getUsers', () => {
    return db!.prepare('SELECT * FROM users ORDER BY id DESC').all();
  });

  ipcMain.handle('db:addUser', (_event, name: string, email: string) => {
    const stmt = db!.prepare('INSERT INTO users (name, email) VALUES (?, ?)');
    return stmt.run(name, email);
  });
}

export function closeDatabase(): void {
  if (db) {
    db.close();
    db = null;
  }
}
