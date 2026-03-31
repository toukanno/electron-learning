# Step 06: TypeScript と DB の関係を理解する

## このステップのゴール

- TypeScript がどうやって DB を操作しているのかを理解する
- 「TypeScript → JavaScript → Node.js → SQLite」の流れを把握する
- TypeScript で DB を扱うメリットを知る

---

## 1. よくある誤解

> 「TypeScript が DB を操作している」

これは **半分正しくて半分間違い**。

TypeScript はプログラミング **言語** であり、DB にアクセスする機能は持っていない。
実際に DB を操作するのは以下の組み合わせ：

```
TypeScript（型チェック・開発支援）
    ↓  tsc でコンパイル
JavaScript（実際に実行されるコード）
    ↓  Node.js が実行
better-sqlite3（C++ で書かれた SQLite ライブラリ）
    ↓  SQLite エンジンを呼び出し
learning.db（SQLite ファイル）
```

つまり TypeScript の役割は **「DB 操作のコードを安全に書くための仕組み」** であって、
DB に直接触っているのは `better-sqlite3`（Node.js ライブラリ）。

---

## 2. 実際のコードで見る

### database.ts（TypeScript で書いたソース）

```typescript
import Database from 'better-sqlite3';
import { ipcMain } from 'electron';
import { app } from 'electron';
import path from 'path';

let db: Database.Database | null = null;

export function initDatabase(): void {
  const dbPath = path.join(app.getPath('userData'), 'learning.db');
  db = new Database(dbPath);

  db.pragma('journal_mode = WAL');

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      created_at TEXT DEFAULT (datetime('now'))
    )
  `);

  ipcMain.handle('db:getUsers', () => {
    return db!.prepare('SELECT * FROM users ORDER BY id DESC').all();
  });

  ipcMain.handle('db:addUser', (_event, name: string, email: string) => {
    const stmt = db!.prepare('INSERT INTO users (name, email) VALUES (?, ?)');
    return stmt.run(name, email);
  });
}
```

### database.js（tsc がコンパイルした結果）

```javascript
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const better_sqlite3_1 = require("better-sqlite3");
const electron_1 = require("electron");
const path_1 = require("path");

let db = null;

function initDatabase() {
    const dbPath = path_1.default.join(electron_1.app.getPath('userData'), 'learning.db');
    db = new better_sqlite3_1.default(dbPath);
    db.pragma('journal_mode = WAL');
    db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      created_at TEXT DEFAULT (datetime('now'))
    )
  `);
    electron_1.ipcMain.handle('db:getUsers', () => {
        return db.prepare('SELECT * FROM users ORDER BY id DESC').all();
    });
    electron_1.ipcMain.handle('db:addUser', (_event, name, email) => {
        const stmt = db.prepare('INSERT INTO users (name, email) VALUES (?, ?)');
        return stmt.run(name, email);
    });
}
exports.initDatabase = initDatabase;
```

**注目ポイント**: コンパイル後の JavaScript には **型の情報が一切残っていない**。
`: string` や `: void` や `Database.Database | null` はすべて消える。

---

## 3. 各レイヤーの役割

```
┌─────────────────────────────────────────────────────────┐
│  TypeScript                                             │
│  ─────────                                              │
│  役割: 型チェック（コンパイル時のみ）                        │
│                                                         │
│  - name: string を number で呼ぶとエラー                  │
│  - db が null の可能性を警告                               │
│  - 存在しないカラム名のタイポを検出                          │
│                                                         │
│  ※ 実行時には存在しない。.ts → .js に変換して消える         │
└─────────────────┬───────────────────────────────────────┘
                  │ tsc (コンパイル)
                  ▼
┌─────────────────────────────────────────────────────────┐
│  JavaScript (Node.js)                                   │
│  ────────────────────                                   │
│  役割: 実行環境                                          │
│                                                         │
│  - import/require でライブラリを読み込む                   │
│  - IPC ハンドラーを登録する                               │
│  - better-sqlite3 の API を呼び出す                      │
└─────────────────┬───────────────────────────────────────┘
                  │ require('better-sqlite3')
                  ▼
┌─────────────────────────────────────────────────────────┐
│  better-sqlite3 (C++ ネイティブモジュール)                │
│  ─────────────────────────────────────                  │
│  役割: SQLite エンジンとの橋渡し                          │
│                                                         │
│  - JavaScript から呼べる API を提供                       │
│  - 内部では C++ で SQLite3 ライブラリを呼んでいる           │
│  - .prepare() .run() .all() .get() などのメソッド         │
└─────────────────┬───────────────────────────────────────┘
                  │ SQLite3 C ライブラリ
                  ▼
┌─────────────────────────────────────────────────────────┐
│  SQLite (learning.db ファイル)                           │
│  ────────────────────────────                           │
│  役割: データの永続化                                     │
│                                                         │
│  - 1つのファイルにデータベース全体が入っている              │
│  - SQL でテーブル作成・データ操作                          │
│  - サーバー不要（ファイルベース）                           │
└─────────────────────────────────────────────────────────┘
```

---

## 4. TypeScript で DB を扱うメリット

### メリット 1: 引数の型ミスを防ぐ

```typescript
// ✅ TypeScript あり — コンパイルエラーで気づける
ipcMain.handle('db:addUser', (_event, name: string, email: string) => {
  stmt.run(name, email);
});

// renderer.ts
await window.api.addUser('太郎', 'taro@example.com');  // ✅ OK
await window.api.addUser(123, true);                    // ❌ コンパイルエラー
```

```javascript
// ❌ JavaScript のみ — 実行するまで気づけない
ipcMain.handle('db:addUser', (_event, name, email) => {
  stmt.run(name, email);
});

// 123 や true が渡されてもエラーにならず、DB に変な値が入る
```

### メリット 2: 戻り値の構造がわかる

```typescript
// TypeScript: 何が返ってくるか明確
interface User {
  id: number;
  name: string;
  email: string;
  created_at: string;
}

const users: User[] = await window.api.getUsers();
users[0].naem;  // ❌ コンパイルエラー（name のタイポ）
users[0].name;  // ✅ OK
```

```javascript
// JavaScript: 何が返ってくるか見ないとわからない
const users = await window.api.getUsers();
users[0].naem;  // エラーにならない。undefined が返るだけ。
```

### メリット 3: null チェックの強制

```typescript
let db: Database.Database | null = null;

// initDatabase() を呼ぶ前にアクセスしようとすると...
db.prepare('SELECT ...');  // ❌ コンパイルエラー: db は null かもしれない

// null チェックが必要
if (db) {
  db.prepare('SELECT ...');  // ✅ OK
}

// または非 null アサーション（確実に初期化済みの場合）
db!.prepare('SELECT ...');  // ✅ OK（プログラマが責任を持つ）
```

### メリット 4: IDE の補完が効く

```typescript
db.prepare('SELECT ...')
  .  // ← ここでドットを打つと候補が出る
     //    .all()  — 全行取得
     //    .get()  — 1行取得
     //    .run()  — INSERT/UPDATE/DELETE
     //    .columns() — カラム情報
```

JavaScript だと `better-sqlite3` のドキュメントを見に行かないとわからないが、
TypeScript + `@types/better-sqlite3` があれば **エディタが教えてくれる**。

---

## 5. TypeScript が「やらないこと」

TypeScript は万能ではない。以下は TypeScript ではカバーできない：

| やらないこと | 理由 | 対策 |
|---|---|---|
| SQL の文法チェック | SQL は文字列なので型システムの外 | テスト or ORM を使う |
| テーブル名・カラム名の検証 | 同上 | 定数で管理する |
| 実行時の型チェック | コンパイル後は消える | バリデーションライブラリ（zod 等） |
| DB 接続エラーのハンドリング | 実行時の問題 | try/catch で対応 |

```typescript
// TypeScript はこの SQL が正しいかどうか判断できない
db.prepare('SELET * FORM users');  // ← SQL のタイポ。コンパイルは通る。実行時にエラー。
```

SQL の安全性まで型で保証したい場合は **Prisma** や **Drizzle** といった ORM / クエリビルダーを使う方法もある（このチュートリアルでは扱わない）。

---

## 6. まとめ

```
TypeScript = 「設計図のチェック係」
  → コードを書く段階でミスを見つけてくれる
  → 実行時には消えている

better-sqlite3 = 「実際に DB を操作する職人」
  → Node.js から SQLite ファイルを読み書きする
  → C++ で書かれているので高速

SQLite = 「データの保管庫」
  → ファイル1つでデータベースが完結
  → サーバー不要
```

TypeScript が直接 DB を触るわけではないが、
**TypeScript のおかげで DB 操作のコードをより安全に・効率的に書ける**。
これが「TypeScript で DB を扱う」の本当の意味。
