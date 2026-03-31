import { app, BrowserWindow, Menu, dialog } from 'electron';
import path from 'path';
import fs from 'fs';
import { initDatabase, closeDatabase, getDb, User } from './database';

let mainWindow: BrowserWindow | null = null;

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 800,
    height: 600,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
    },
  });

  mainWindow.loadFile(path.join(__dirname, '..', 'index.html'));
  createMenu(mainWindow);
}

function createMenu(win: BrowserWindow): void {
  const template: Electron.MenuItemConstructorOptions[] = [
    {
      label: 'ファイル',
      submenu: [
        {
          label: 'CSV エクスポート',
          accelerator: 'CmdOrCtrl+E',
          click: () => exportCSV(win),
        },
        {
          label: 'CSV インポート',
          accelerator: 'CmdOrCtrl+I',
          click: () => importCSV(win),
        },
        { type: 'separator' },
        {
          label: 'データ全消去',
          click: () => deleteAllData(win),
        },
        { type: 'separator' },
        {
          label: '終了',
          accelerator: 'CmdOrCtrl+Q',
          role: 'quit',
        },
      ],
    },
    {
      label: '編集',
      submenu: [
        { label: '元に戻す', role: 'undo' },
        { label: 'やり直し', role: 'redo' },
        { type: 'separator' },
        { label: '切り取り', role: 'cut' },
        { label: 'コピー', role: 'copy' },
        { label: '貼り付け', role: 'paste' },
      ],
    },
    {
      label: '表示',
      submenu: [
        { label: '開発者ツール', role: 'toggleDevTools' },
        { label: 'リロード', role: 'reload' },
      ],
    },
  ];

  // macOS ではアプリ名メニューが先頭に必要
  if (process.platform === 'darwin') {
    template.unshift({
      label: app.name,
      submenu: [
        { role: 'about', label: `${app.name} について` },
        { type: 'separator' },
        { role: 'quit', label: '終了' },
      ],
    });
  }

  const menu = Menu.buildFromTemplate(template);
  Menu.setApplicationMenu(menu);
}

async function exportCSV(win: BrowserWindow): Promise<void> {
  const result = await dialog.showSaveDialog(win, {
    title: 'CSV エクスポート',
    defaultPath: 'users.csv',
    filters: [
      { name: 'CSV ファイル', extensions: ['csv'] },
      { name: 'すべてのファイル', extensions: ['*'] },
    ],
  });

  if (result.canceled || !result.filePath) return;

  const users = getDb().prepare('SELECT * FROM users ORDER BY id').all() as User[];
  const csv = [
    'id,name,email,created_at',
    ...users.map(u => `${u.id},"${u.name}","${u.email}","${u.created_at}"`),
  ].join('\n');

  fs.writeFileSync(result.filePath, csv, 'utf-8');

  dialog.showMessageBox(win, {
    type: 'info',
    title: 'エクスポート完了',
    message: `${users.length} 件のデータを保存しました。`,
  });
}

async function importCSV(win: BrowserWindow): Promise<void> {
  const result = await dialog.showOpenDialog(win, {
    title: 'CSV インポート',
    filters: [
      { name: 'CSV ファイル', extensions: ['csv'] },
    ],
    properties: ['openFile'],
  });

  if (result.canceled || result.filePaths.length === 0) return;

  const content = fs.readFileSync(result.filePaths[0], 'utf-8');
  const lines = content.split('\n').filter(line => line.trim() !== '');

  // ヘッダー行をスキップ
  const dataLines = lines.slice(1);
  const db = getDb();
  const stmt = db.prepare('INSERT INTO users (name, email) VALUES (?, ?)');

  const insertMany = db.transaction((rows: string[]) => {
    let count = 0;
    for (const row of rows) {
      // 簡易 CSV パース（ダブルクォート対応）
      const match = row.match(/^(?:\d+,)?"?([^"]*)"?,"?([^"]*)"?/);
      if (match) {
        stmt.run(match[1], match[2]);
        count++;
      }
    }
    return count;
  });

  const count = insertMany(dataLines);

  dialog.showMessageBox(win, {
    type: 'info',
    title: 'インポート完了',
    message: `${count} 件のデータを取り込みました。`,
  });

  win.webContents.send('app:data-changed');
}

async function deleteAllData(win: BrowserWindow): Promise<void> {
  const answer = await dialog.showMessageBox(win, {
    type: 'warning',
    title: '確認',
    message: '本当にすべてのデータを削除しますか？',
    detail: 'この操作は元に戻せません。',
    buttons: ['キャンセル', '削除する'],
    defaultId: 0,
    cancelId: 0,
  });

  if (answer.response !== 1) return;

  getDb().exec('DELETE FROM users');
  win.webContents.send('app:data-changed');
}

app.whenReady().then(() => {
  initDatabase();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('before-quit', () => {
  closeDatabase();
});
