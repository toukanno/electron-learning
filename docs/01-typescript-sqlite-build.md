# Step 01: TypeScript + SQLite でビルドする

## このステップのゴール

- JavaScript プロジェクトを TypeScript に移行する
- SQLite（better-sqlite3）を組み込む
- `npm run build` でコンパイルし、`npm start` でアプリを起動できるようにする

---

## 1. プロジェクト構成の変化

### Before（JavaScript）

```
electron-learning/
├── main.js          ← エントリポイント
├── preload.js
├── renderer.js
├── index.html
└── package.json
```

### After（TypeScript）

```
electron-learning/
├── src/
│   ├── main.ts       ← メインプロセス（TypeScript）
│   ├── preload.ts     ← プリロードスクリプト
│   ├── renderer.ts    ← レンダラープロセス
│   └── database.ts    ← SQLite 操作モジュール
├── dist/              ← tsc のコンパイル出力（git 管理外）
├── index.html
├── tsconfig.json
└── package.json
```

**ポイント**: ソースコードは `src/` に置き、TypeScript コンパイラ（tsc）が `dist/` に JavaScript を出力する。

---

## 2. インストールしたパッケージ

```bash
# TypeScript（開発用）
npm install --save-dev typescript @types/better-sqlite3

# SQLite（本番用）
npm install better-sqlite3
```

| パッケージ | 役割 |
|---|---|
| `typescript` | TypeScript コンパイラ（tsc） |
| `@types/better-sqlite3` | better-sqlite3 の型定義 |
| `better-sqlite3` | SQLite3 の同期 API ラッパー（ネイティブモジュール） |

### ネイティブモジュールの再ビルド

`better-sqlite3` は C++ で書かれたネイティブモジュールなので、Electron 用にリビルドが必要：

```bash
npx electron-rebuild
```

これをやらないと `MODULE_NOT_FOUND` や ABI バージョン不一致のエラーが出る。

---

## 3. tsconfig.json の解説

```jsonc
{
  "compilerOptions": {
    "target": "ES2022",       // 出力する JS のバージョン
    "module": "commonjs",     // Electron は CommonJS を使う
    "lib": ["ES2022", "DOM"], // 使用可能な型ライブラリ
    "outDir": "./dist",       // コンパイル出力先
    "rootDir": "./src",       // ソースのルート
    "strict": true,           // 厳密な型チェック ON
    "esModuleInterop": true,  // import X from 'x' 形式を許可
    "sourceMap": true         // デバッグ用ソースマップ
  },
  "include": ["src/**/*"]
}
```

### よく使う設定の意味

- **`strict: true`** — `null` チェックや暗黙の `any` を禁止。学習段階から ON にしておくと良い習慣がつく
- **`esModuleInterop: true`** — CommonJS モジュールを `import` 文で読めるようにする（`import path from 'path'` など）
- **`sourceMap: true`** — エラー発生時にコンパイル前の `.ts` の行番号が表示される

---

## 4. 各ファイルの役割と変更点

### src/main.ts — メインプロセス

```typescript
import { app, BrowserWindow } from 'electron';
import path from 'path';
import { initDatabase, closeDatabase } from './database';
```

**変更点**:
- `require` → `import` 文に変更（型推論が効く）
- `initDatabase()` でアプリ起動時に SQLite を初期化
- `closeDatabase()` でアプリ終了時に DB を閉じる
- `win.loadFile()` のパスが `dist/` から見た相対パスに変更

### src/database.ts — SQLite モジュール（新規）

```typescript
import Database from 'better-sqlite3';

let db: Database.Database | null = null;

export function initDatabase(): void {
  const dbPath = path.join(app.getPath('userData'), 'learning.db');
  db = new Database(dbPath);
  db.pragma('journal_mode = WAL');  // 書き込みパフォーマンス向上
  // ...テーブル作成 & IPC ハンドラー登録
}
```

**学習ポイント**:
- `app.getPath('userData')` — OS ごとに適切なデータ保存場所を返す
  - macOS: `~/Library/Application Support/electron-learning/`
  - Windows: `%APPDATA%/electron-learning/`
- `WAL` モード — 読み込みと書き込みを同時実行でき、高速
- `ipcMain.handle()` — レンダラーからの非同期リクエストを処理する

### src/preload.ts — contextBridge

```typescript
contextBridge.exposeInMainWorld('api', {
  getUsers: (): Promise<unknown[]> => ipcRenderer.invoke('db:getUsers'),
  addUser: (name: string, email: string): Promise<unknown> =>
    ipcRenderer.invoke('db:addUser', name, email),
});
```

**学習ポイント**:
- `contextBridge` は「メインプロセスの機能をレンダラーに安全に公開する橋」
- `ipcRenderer.invoke()` → `ipcMain.handle()` の対応で、Promise ベースの通信ができる

### src/renderer.ts — UI ロジック

```typescript
export {};  // ← これが無いと declare global が使えない
declare global {
  interface Window {
    versions: { ... };
    api: { ... };
  }
}
```

**学習ポイント**:
- `export {}` を入れることで「このファイルはモジュールである」と TypeScript に伝える
- `declare global` で `window.api` の型を定義すると、タイプミスをコンパイル時に検出できる

---

## 5. ビルドと実行

```bash
# TypeScript をコンパイルするだけ
npm run build

# コンパイル＆アプリ起動（一括）
npm start

# 開発中：ファイル変更を監視して自動コンパイル
npm run dev
# 別ターミナルで: npx electron .
```

### ビルドで何が起きるか

```
src/main.ts      → tsc →  dist/main.js      + dist/main.js.map
src/preload.ts   → tsc →  dist/preload.js    + dist/preload.js.map
src/database.ts  → tsc →  dist/database.js   + dist/database.js.map
src/renderer.ts  → tsc →  dist/renderer.js   + dist/renderer.js.map
```

`package.json` の `"main": "dist/main.js"` が Electron のエントリポイントを指している。

---

## 6. 動作確認

`npm start` を実行すると：

1. TypeScript がコンパイルされる
2. Electron がアプリウィンドウを開く
3. バージョン情報が表示される
4. 名前とメールを入力して「追加」→ SQLite に保存される
5. ユーザー一覧が表示される（アプリを再起動してもデータは残る）

---

## 7. よくあるエラーと対処

| エラー | 原因 | 対処 |
|---|---|---|
| `Cannot find module 'better-sqlite3'` | ネイティブモジュール未ビルド | `npx electron-rebuild` |
| `TS2669: Augmentations for the global scope...` | `declare global` が非モジュールファイルにある | ファイル先頭に `export {}` を追加 |
| `TS2339: Property 'api' does not exist on type 'Window'` | `declare global` の記述漏れ | renderer.ts の型定義を確認 |
| DB ファイルが見つからない | `userData` パスの問題 | `app.getPath('userData')` をログに出して確認 |

---

## 次のステップ

- IPC 通信のパターンを増やす（削除・更新）
- Electron Forge や electron-builder でパッケージング
- UI フレームワーク（React / Vue）の導入
