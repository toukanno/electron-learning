# Step 05: メニューとダイアログ

## このステップのゴール

- Electron のネイティブメニューを作成する
- ファイルダイアログ（開く・保存）を使う
- メニューからレンダラーに通知を送る

---

## 1. ネイティブメニューとは

Electron アプリは OS 標準のメニューバーを持てる。

```
┌──────────────────────────────────────┐
│ [アプリ名] [ファイル] [編集] [ヘルプ]  │  ← メニューバー
├──────────────────────────────────────┤
│                                      │
│           アプリの中身                 │
│                                      │
└──────────────────────────────────────┘
```

メニューは **メインプロセスで定義** する（レンダラーからは操作できない）。

---

## 2. 基本的なメニューの作成

### main.ts に追加するコード

```typescript
import { app, BrowserWindow, Menu, dialog } from 'electron';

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
        { type: 'separator' },  // 区切り線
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
```

### 学習ポイント

- **`role`**: Electron 組み込みの機能（`quit`, `copy`, `undo` など）。OS 標準の動作をそのまま使える
- **`accelerator`**: キーボードショートカット。`CmdOrCtrl` は macOS では Cmd、Windows/Linux では Ctrl
- **`click`**: クリック時のコールバック関数
- **`type: 'separator'`**: メニュー項目の区切り線
- **macOS 対応**: macOS では先頭がアプリ名メニューになるため `unshift` で追加

---

## 3. ファイルダイアログ

### 保存ダイアログ（CSV エクスポートの例）

```typescript
import { dialog } from 'electron';
import fs from 'fs';

async function exportCSV(win: BrowserWindow): Promise<void> {
  // ユーザーに保存先を選ばせる
  const result = await dialog.showSaveDialog(win, {
    title: 'CSV エクスポート',
    defaultPath: 'users.csv',
    filters: [
      { name: 'CSV ファイル', extensions: ['csv'] },
      { name: 'すべてのファイル', extensions: ['*'] },
    ],
  });

  // キャンセルされた場合
  if (result.canceled || !result.filePath) return;

  // DB からデータ取得して CSV に変換
  const users = db!.prepare('SELECT * FROM users ORDER BY id').all() as Array<{
    id: number; name: string; email: string; created_at: string;
  }>;

  const csv = [
    'id,name,email,created_at',  // ヘッダー行
    ...users.map(u => `${u.id},${u.name},${u.email},${u.created_at}`),
  ].join('\n');

  // ファイルに書き込み
  fs.writeFileSync(result.filePath, csv, 'utf-8');

  // 完了通知
  dialog.showMessageBox(win, {
    type: 'info',
    title: 'エクスポート完了',
    message: `${users.length} 件のデータを保存しました。`,
  });
}
```

### 開くダイアログ

```typescript
async function importCSV(win: BrowserWindow): Promise<void> {
  const result = await dialog.showOpenDialog(win, {
    title: 'CSV インポート',
    filters: [
      { name: 'CSV ファイル', extensions: ['csv'] },
    ],
    properties: ['openFile'],  // ファイルを1つ選択
  });

  if (result.canceled || result.filePaths.length === 0) return;

  const content = fs.readFileSync(result.filePaths[0], 'utf-8');
  // ... CSV をパースして DB に登録 ...
}
```

### ダイアログの種類

| API | 用途 |
|-----|------|
| `dialog.showOpenDialog()` | ファイル・フォルダを開く |
| `dialog.showSaveDialog()` | 保存先を選ぶ |
| `dialog.showMessageBox()` | メッセージ表示（OK / キャンセル） |
| `dialog.showErrorBox()` | エラーメッセージ（同期的） |

---

## 4. メニューからレンダラーに通知する

メニュー操作の結果を UI に反映したいとき、IPC のパターン C（メイン → レンダラー）を使う。

### main.ts

```typescript
{
  label: 'データ消去',
  click: () => {
    // DB のデータを全削除
    db!.exec('DELETE FROM users');
    // レンダラーに「再読み込みしろ」と通知
    win.webContents.send('app:data-changed');
  },
}
```

### preload.ts

```typescript
contextBridge.exposeInMainWorld('api', {
  // ... 既存の API ...
  onDataChanged: (callback: () => void): void => {
    ipcRenderer.on('app:data-changed', () => callback());
  },
});
```

### renderer.ts

```typescript
window.api.onDataChanged(() => {
  loadUsers();  // ユーザー一覧を再取得して表示を更新
});
```

### データの流れ

```
メニュー「データ消去」クリック
  ↓
main.ts: DB から全削除
  ↓
main.ts: win.webContents.send('app:data-changed')
  ↓  IPC（メイン → レンダラー）
preload.ts → renderer.ts: callback() 発火
  ↓
renderer.ts: loadUsers() で UI 更新
```

---

## 5. 確認ダイアログ（危険な操作の前に）

```typescript
{
  label: 'データ消去',
  click: async () => {
    const answer = await dialog.showMessageBox(win, {
      type: 'warning',
      title: '確認',
      message: '本当にすべてのデータを削除しますか？',
      detail: 'この操作は元に戻せません。',
      buttons: ['キャンセル', '削除する'],
      defaultId: 0,       // デフォルトは「キャンセル」
      cancelId: 0,
    });

    // buttons[1]（'削除する'）が押された場合のみ実行
    if (answer.response === 1) {
      db!.exec('DELETE FROM users');
      win.webContents.send('app:data-changed');
    }
  },
}
```

### showMessageBox の戻り値

```typescript
const answer = await dialog.showMessageBox(win, { buttons: ['キャンセル', '削除する'] });
answer.response  // 0 = キャンセル, 1 = 削除する（buttons 配列のインデックス）
```

---

## まとめ

| 機能 | API | 定義場所 |
|------|-----|---------|
| メニューバー | `Menu.buildFromTemplate()` | メインプロセス |
| キーボードショートカット | `accelerator` プロパティ | メニュー定義内 |
| ファイルを開く | `dialog.showOpenDialog()` | メインプロセス |
| ファイルを保存 | `dialog.showSaveDialog()` | メインプロセス |
| 確認ダイアログ | `dialog.showMessageBox()` | メインプロセス |
| メニュー → UI 更新 | `webContents.send()` + IPC | メイン → レンダラー |

**覚えるべき原則**: ネイティブ UI 機能（メニュー、ダイアログ）は **すべてメインプロセス** で扱う。
レンダラーに結果を伝えるときは IPC を使う。
