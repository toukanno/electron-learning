# Step 02: Electron のプロセスモデルを理解する

## このステップのゴール

- Electron が「2種類のプロセス」で動くことを理解する
- メインプロセス・レンダラープロセス・プリロードスクリプトの役割を知る
- なぜ `contextBridge` が必要なのかを理解する

---

## 1. Electron = Chromium + Node.js

Electron はざっくり言うと：

```
Electron = Chromium（ブラウザ）+ Node.js（サーバーサイド）
```

普通の Web アプリでは「ブラウザ」と「サーバー」は別のマシンで動くが、
Electron ではこの2つが **同じアプリの中** に同居している。

---

## 2. 2つのプロセス

```
┌─────────────────────────────────────────────┐
│                 Electron アプリ                │
│                                               │
│  ┌──────────────┐     ┌──────────────────┐   │
│  │ メインプロセス  │     │ レンダラープロセス   │   │
│  │  (Node.js)    │ IPC │  (Chromium)       │   │
│  │               │◄───►│                   │   │
│  │  - ファイル操作 │     │  - HTML 表示       │   │
│  │  - DB アクセス  │     │  - CSS スタイル     │   │
│  │  - OS 機能     │     │  - DOM 操作        │   │
│  │  - ウィンドウ管理│     │  - ユーザー入力     │   │
│  └──────────────┘     └──────────────────┘   │
│         ▲                      ▲              │
│         │                      │              │
│         │    ┌────────────┐    │              │
│         └────┤ preload.ts ├────┘              │
│              └────────────┘                   │
│              （橋渡し役）                       │
└─────────────────────────────────────────────┘
```

### メインプロセス（src/main.ts）

**1つだけ** 存在する、アプリの「司令塔」。

```typescript
// main.ts — Node.js の全機能が使える
import { app, BrowserWindow } from 'electron';
import path from 'path';
import { initDatabase, closeDatabase } from './database';

function createWindow(): void {
  const win = new BrowserWindow({
    width: 800,
    height: 600,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),  // ← preload を指定
    },
  });
  win.loadFile(path.join(__dirname, '..', 'index.html'));
}
```

**できること**:
- ファイルの読み書き（`fs`）
- データベース操作（`better-sqlite3`）
- ウィンドウの作成・管理（`BrowserWindow`）
- OS のネイティブ機能（メニュー、ダイアログ、通知）
- 新しいレンダラープロセスの生成

**できないこと**:
- DOM の操作（`document` は存在しない）

### レンダラープロセス（src/renderer.ts）

**ウィンドウごとに1つ** 存在する、Chromium の中の世界。

```typescript
// renderer.ts — ブラウザと同じ環境
const info = document.getElementById('info')!;
info.innerHTML = `<p>Node.js: ${window.versions.node()}</p>`;
```

**できること**:
- HTML / DOM の操作
- CSS アニメーション
- ユーザーイベントの処理
- `window.api` 経由でメインプロセスに依頼

**できないこと（セキュリティのため）**:
- `require('fs')` → エラー（Node.js API に直接アクセス不可）
- `require('better-sqlite3')` → エラー
- ファイルシステムへの直接アクセス

### なぜレンダラーから Node.js を使えなくしているのか？

レンダラーは **Webページを表示するブラウザ** と同じ環境。
もし外部の HTML や悪意あるスクリプトを読み込んでしまった場合、
Node.js API が使えると「ファイル削除」「任意コマンド実行」ができてしまう。

```
危険な設定（絶対にやらない）:
  nodeIntegration: true   ← レンダラーで require が使える
  contextIsolation: false ← preload と renderer が同じ空間

安全な設定（デフォルト・このプロジェクト）:
  nodeIntegration: false  ← レンダラーは純粋なブラウザ環境
  contextIsolation: true  ← preload と renderer は隔離されている
```

---

## 3. preload.ts — 橋渡し役

preload は **メインプロセスの権限** を持ちながら、**レンダラーの `window` に API を公開** できる特別なスクリプト。

```typescript
// preload.ts
import { contextBridge, ipcRenderer } from 'electron';

// window.versions として公開
contextBridge.exposeInMainWorld('versions', {
  node: () => process.versions.node,      // Node.js の情報にアクセスできる
  chrome: () => process.versions.chrome,
  electron: () => process.versions.electron,
});

// window.api として公開
contextBridge.exposeInMainWorld('api', {
  getUsers: (): Promise<unknown[]> => ipcRenderer.invoke('db:getUsers'),
  addUser: (name: string, email: string): Promise<unknown> =>
    ipcRenderer.invoke('db:addUser', name, email),
});
```

### contextBridge の仕組み

```
preload の世界（Node.js が使える）
  │
  │ contextBridge.exposeInMainWorld('api', { ... })
  │
  ▼
renderer の世界（ブラウザのみ）
  │
  │ window.api.getUsers()  ← 安全に使える
  │ require('fs')          ← エラー（これは公開していない）
```

**公開した API だけ** がレンダラーから使える。
`contextBridge` が「検問所」の役割を果たしている。

---

## 4. コードで追う：ユーザー追加の流れ

「名前とメールを入力して追加ボタンを押す」→「DB に保存される」までの全経路：

```
① renderer.ts: フォーム submit イベント発火
   ↓
② renderer.ts: window.api.addUser('太郎', 'taro@example.com') を呼ぶ
   ↓
③ preload.ts: ipcRenderer.invoke('db:addUser', '太郎', 'taro@example.com')
   ↓  ← ここでプロセス間通信（IPC）が発生
④ database.ts: ipcMain.handle('db:addUser', ...) が受け取る
   ↓
⑤ database.ts: db.prepare('INSERT INTO users ...').run('太郎', 'taro@example.com')
   ↓
⑥ SQLite: learning.db にデータが書き込まれる
   ↓
⑦ 結果が ⑥→⑤→④→③→② と戻っていく（Promise の解決）
   ↓
⑧ renderer.ts: loadUsers() で一覧を再取得して DOM を更新
```

---

## 5. 確認してみよう

### 実験 1: レンダラーで Node.js を使ってみる（失敗する）

`src/renderer.ts` の末尾に以下を追加してビルド・起動してみよう：

```typescript
// これは動かない — レンダラーには require がない
// const fs = require('fs');  // ← コンパイルエラーになる
```

→ TypeScript がコンパイル時にエラーを出してくれる。安全！

### 実験 2: preload で公開していない API を呼んでみる

DevTools（`Cmd + Option + I`）のコンソールで：

```javascript
window.api.deleteUser(1)  // → TypeError: window.api.deleteUser is not a function
```

→ preload で公開していない関数は呼べない。これが `contextBridge` のセキュリティ。

---

## まとめ

| プロセス | ファイル | 環境 | 役割 |
|---------|---------|------|------|
| メイン | main.ts, database.ts | Node.js | OS・DB・ウィンドウ管理 |
| プリロード | preload.ts | Node.js（制限付き） | API の安全な公開 |
| レンダラー | renderer.ts | Chromium（ブラウザ） | UI 表示・ユーザー操作 |

**覚えるべき原則**: レンダラーは「信頼できない」前提で設計する。
必要な機能だけを preload 経由で公開し、メインプロセスで処理する。
