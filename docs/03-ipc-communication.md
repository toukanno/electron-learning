# Step 03: IPC 通信を使いこなす

## このステップのゴール

- IPC（Inter-Process Communication）の 3 つのパターンを理解する
- 「どのパターンをいつ使うか」を判断できるようにする

---

## 1. IPC とは

メインプロセスとレンダラープロセスは **別々のプロセス** で動いている。
プロセス間でデータをやり取りするのが IPC（プロセス間通信）。

```
レンダラー ←──IPC──→ メイン
（ブラウザ）          （Node.js）
```

Electron には 3 つの IPC パターンがある。

---

## 2. パターン一覧

| パターン | 方向 | 用途 | API |
|---------|------|------|-----|
| **invoke / handle** | レンダラー → メイン → レンダラー | データ取得・操作 | `ipcRenderer.invoke` / `ipcMain.handle` |
| **send / on** | レンダラー → メイン | 通知（結果不要） | `ipcRenderer.send` / `ipcMain.on` |
| **send / on（逆方向）** | メイン → レンダラー | プッシュ通知 | `win.webContents.send` / `ipcRenderer.on` |

---

## 3. パターン A: invoke / handle（双方向・Promise）

**一番よく使う。** レンダラーがメインに「お願い」して「結果」をもらう。

```
レンダラー                           メイン
   │                                  │
   │  invoke('db:getUsers')           │
   │ ────────────────────────────►    │
   │                                  │  DB から取得
   │          [{id:1, name:'太郎'}]    │
   │  ◄──────────────────────────── │
   │  Promise が resolve される        │
```

### このプロジェクトでの実装

**database.ts（メイン側）**:
```typescript
ipcMain.handle('db:getUsers', () => {
  return db!.prepare('SELECT * FROM users ORDER BY id DESC').all();
});

ipcMain.handle('db:addUser', (_event, name: string, email: string) => {
  const stmt = db!.prepare('INSERT INTO users (name, email) VALUES (?, ?)');
  return stmt.run(name, email);
});
```

**preload.ts（橋渡し）**:
```typescript
contextBridge.exposeInMainWorld('api', {
  getUsers: (): Promise<unknown[]> => ipcRenderer.invoke('db:getUsers'),
  addUser: (name: string, email: string): Promise<unknown> =>
    ipcRenderer.invoke('db:addUser', name, email),
});
```

**renderer.ts（レンダラー側）**:
```typescript
const users = await window.api.getUsers();
```

### 使いどころ

- DB からデータを取得する
- ファイルを読み込む
- 何かを処理して結果を返す必要があるとき

---

## 4. パターン B: send / on（一方通行・メインへ）

レンダラーから送りっぱなし。結果を待たない。

```
レンダラー                           メイン
   │                                  │
   │  send('log', 'ボタンが押された')   │
   │ ────────────────────────────►    │
   │  （返事を待たない）                │  ログに記録
```

### 実装例

**preload.ts**:
```typescript
contextBridge.exposeInMainWorld('api', {
  // ... 既存の API ...
  log: (message: string): void => {
    ipcRenderer.send('app:log', message);
  },
});
```

**main.ts**:
```typescript
import { ipcMain } from 'electron';

ipcMain.on('app:log', (_event, message: string) => {
  console.log(`[renderer] ${message}`);
});
```

**renderer.ts**:
```typescript
window.api.log('ユーザーがボタンをクリックしました');
// → 返り値なし、待たない
```

### 使いどころ

- ログ送信
- アナリティクスイベント
- 「結果はどうでもいい」操作

### invoke との違い

```typescript
// invoke: 結果が返ってくる（Promise）
const users = await window.api.getUsers();

// send: 結果は返ってこない（void）
window.api.log('clicked');
```

---

## 5. パターン C: メイン → レンダラー（プッシュ通知）

メインプロセスから「能動的に」レンダラーにデータを送る。

```
レンダラー                           メイン
   │                                  │
   │                                  │  何かイベント発生
   │  ◄──────────────────────────── │
   │  'update-available' メッセージ    │
   │  UIを更新                         │
```

### 実装例

**main.ts**:
```typescript
// 例: 5秒ごとにメインから通知を送る
setInterval(() => {
  const win = BrowserWindow.getAllWindows()[0];
  if (win) {
    win.webContents.send('app:notification', {
      message: 'メインプロセスからのお知らせ',
      timestamp: new Date().toISOString(),
    });
  }
}, 5000);
```

**preload.ts**:
```typescript
contextBridge.exposeInMainWorld('api', {
  // ... 既存の API ...
  onNotification: (callback: (data: { message: string; timestamp: string }) => void): void => {
    ipcRenderer.on('app:notification', (_event, data) => callback(data));
  },
});
```

**renderer.ts**:
```typescript
window.api.onNotification((data) => {
  console.log(`通知: ${data.message} (${data.timestamp})`);
});
```

### 使いどころ

- アプリの自動更新通知
- バックグラウンド処理の進捗報告
- メニューから操作した結果をレンダラーに反映

---

## 6. パターン選択チートシート

```
レンダラーで何かしたい
  │
  ├─ メインに処理を頼んで結果が欲しい？
  │    → invoke / handle（パターン A）
  │
  ├─ メインに通知するだけ（結果不要）？
  │    → send / on（パターン B）
  │
  └─ メインから能動的にデータが来る？
       → webContents.send / on（パターン C）
```

---

## 7. IPC チャンネル名の命名規則

このプロジェクトでは `カテゴリ:アクション` の形式を使う：

```typescript
'db:getUsers'      // DB カテゴリの getUsers アクション
'db:addUser'       // DB カテゴリの addUser アクション
'app:log'          // アプリカテゴリの log アクション
'app:notification' // アプリカテゴリの notification アクション
```

チャンネル名が衝突するとバグの原因になるので、プレフィックスをつけて整理する。

---

## 8. セキュリティ上の注意

### やってはいけないこと

```typescript
// ❌ ipcRenderer をそのまま公開する
contextBridge.exposeInMainWorld('ipc', ipcRenderer);
// → レンダラーから任意のチャンネルにメッセージを送れてしまう

// ❌ チャンネル名をレンダラーから指定させる
contextBridge.exposeInMainWorld('api', {
  call: (channel: string, ...args: unknown[]) => ipcRenderer.invoke(channel, ...args),
});
// → preload の意味がなくなる
```

### 正しいやり方

```typescript
// ✅ 具体的な関数として公開する
contextBridge.exposeInMainWorld('api', {
  getUsers: () => ipcRenderer.invoke('db:getUsers'),
  addUser: (name: string, email: string) => ipcRenderer.invoke('db:addUser', name, email),
});
// → レンダラーからは getUsers と addUser しか呼べない
```

**原則**: preload は「許可リスト」。公開した API だけがレンダラーから使える。
