import Database from 'better-sqlite3';
import { ipcMain } from 'electron';
import path from 'path';
import { app } from 'electron';

export interface User {
  id: number;
  name: string;
  email: string;
  created_at: string;
}

let db: Database.Database | null = null;

export function getDb(): Database.Database {
  if (!db) throw new Error('Database not initialized');
  return db;
}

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

  // --- Read ---
  ipcMain.handle('db:getUsers', (): User[] => {
    return getDb().prepare('SELECT * FROM users ORDER BY id DESC').all() as User[];
  });

  // --- Create ---
  ipcMain.handle('db:addUser', (_event, name: string, email: string) => {
    const stmt = getDb().prepare('INSERT INTO users (name, email) VALUES (?, ?)');
    return stmt.run(name, email);
  });

  // --- Update ---
  ipcMain.handle('db:updateUser', (_event, id: number, name: string, email: string) => {
    const stmt = getDb().prepare('UPDATE users SET name = ?, email = ? WHERE id = ?');
    return stmt.run(name, email, id);
  });

  // --- Delete ---
  ipcMain.handle('db:deleteUser', (_event, id: number) => {
    const stmt = getDb().prepare('DELETE FROM users WHERE id = ?');
    return stmt.run(id);
  });

  // --- Delete All ---
  ipcMain.handle('db:deleteAllUsers', () => {
    getDb().exec('DELETE FROM users');
  });
}

export function closeDatabase(): void {
  if (db) {
    db.close();
    db = null;
  }
}
