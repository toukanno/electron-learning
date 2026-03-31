# Step 04: SQLite で CRUD 操作を実装する

## このステップのゴール

- CRUD（Create / Read / Update / Delete）の全操作を実装する
- SQLite のプリペアドステートメントとトランザクションを理解する
- 型安全な IPC ハンドラーを書く

---

## 1. CRUD とは

| 操作 | SQL | 意味 |
|------|-----|------|
| **C**reate | `INSERT` | 新規作成 |
| **R**ead | `SELECT` | 取得 |
| **U**pdate | `UPDATE` | 更新 |
| **D**elete | `DELETE` | 削除 |

現在のプロジェクトには Create と Read しかない。Update と Delete を追加する。

---

## 2. 現在の database.ts の状態

```typescript
// Create（作成）
ipcMain.handle('db:addUser', (_event, name: string, email: string) => {
  const stmt = db!.prepare('INSERT INTO users (name, email) VALUES (?, ?)');
  return stmt.run(name, email);
});

// Read（取得）
ipcMain.handle('db:getUsers', () => {
  return db!.prepare('SELECT * FROM users ORDER BY id DESC').all();
});
```

---

## 3. Update（更新）を追加する

### database.ts に追加

```typescript
ipcMain.handle('db:updateUser', (_event, id: number, name: string, email: string) => {
  const stmt = db!.prepare('UPDATE users SET name = ?, email = ? WHERE id = ?');
  return stmt.run(name, email, id);
});
```

### 学習ポイント

- `stmt.run()` の戻り値は `{ changes: number }` — 更新された行数が入る
- `WHERE id = ?` を忘れると **全行が更新される** ので注意
- `?` の順番と引数の順番が対応する（`name`, `email`, `id`）

---

## 4. Delete（削除）を追加する

### database.ts に追加

```typescript
ipcMain.handle('db:deleteUser', (_event, id: number) => {
  const stmt = db!.prepare('DELETE FROM users WHERE id = ?');
  return stmt.run(id);
});
```

---

## 5. preload.ts を更新する

```typescript
contextBridge.exposeInMainWorld('api', {
  // Read
  getUsers: (): Promise<unknown[]> =>
    ipcRenderer.invoke('db:getUsers'),

  // Create
  addUser: (name: string, email: string): Promise<unknown> =>
    ipcRenderer.invoke('db:addUser', name, email),

  // Update
  updateUser: (id: number, name: string, email: string): Promise<unknown> =>
    ipcRenderer.invoke('db:updateUser', id, name, email),

  // Delete
  deleteUser: (id: number): Promise<unknown> =>
    ipcRenderer.invoke('db:deleteUser', id),
});
```

---

## 6. renderer.ts で Window 型を更新する

```typescript
declare global {
  interface Window {
    versions: { ... };
    api: {
      getUsers: () => Promise<Array<{
        id: number;
        name: string;
        email: string;
        created_at: string;
      }>>;
      addUser: (name: string, email: string) => Promise<unknown>;
      updateUser: (id: number, name: string, email: string) => Promise<unknown>;
      deleteUser: (id: number) => Promise<unknown>;
    };
  }
}
```

---

## 7. プリペアドステートメントとは

```typescript
// ❌ 文字列連結（SQL インジェクションの危険）
db.exec(`INSERT INTO users (name) VALUES ('${name}')`);
// name = "'; DROP TABLE users; --" だと全データ削除される

// ✅ プリペアドステートメント（安全）
const stmt = db.prepare('INSERT INTO users (name) VALUES (?)');
stmt.run(name);
// ? の部分が自動でエスケープされるので SQL インジェクション不可能
```

**ルール**: ユーザー入力を SQL に含めるときは **必ず `?` プレースホルダーを使う**。

---

## 8. better-sqlite3 の API まとめ

```typescript
const db = new Database('path/to/db.sqlite');

// --- 実行系 ---
db.exec('CREATE TABLE ...');           // SQL を直接実行（結果不要のとき）

// --- プリペアドステートメント ---
const stmt = db.prepare('SELECT ...');

stmt.all();              // 全行を配列で取得       → [{id:1, ...}, {id:2, ...}]
stmt.get();              // 最初の 1 行を取得       → {id:1, ...} | undefined
stmt.run(arg1, arg2);   // INSERT/UPDATE/DELETE  → {changes: 1, lastInsertRowid: 5}

// --- 引数の渡し方 ---
// 位置パラメータ（?）
db.prepare('SELECT * FROM users WHERE id = ?').get(1);

// 名前付きパラメータ（@, :, $）
db.prepare('SELECT * FROM users WHERE id = @id').get({ id: 1 });
```

---

## 9. トランザクション

複数の操作を「全部成功 or 全部取り消し」にしたいときに使う。

```typescript
// 例: 複数ユーザーを一括登録する
const insertMany = db.transaction((users: Array<{ name: string; email: string }>) => {
  const stmt = db!.prepare('INSERT INTO users (name, email) VALUES (?, ?)');
  for (const user of users) {
    stmt.run(user.name, user.email);
  }
});

// 使い方
insertMany([
  { name: '太郎', email: 'taro@example.com' },
  { name: '花子', email: 'hanako@example.com' },
  { name: '次郎', email: 'jiro@example.com' },
]);
// → 3件とも成功するか、1件でもエラーなら全部取り消し
```

### トランザクションが必要な場面

- 一括インポート
- 関連するテーブルへの同時書き込み
- 「AからBへの振替」のような整合性が必要な操作

### パフォーマンス効果

```
トランザクションなし: INSERT 1000 行 → 約 1000ms（1行ごとにディスク書き込み）
トランザクションあり: INSERT 1000 行 → 約 10ms （最後にまとめて書き込み）
```

大量データの INSERT では **100倍以上** 速くなることがある。

---

## 10. 完成した CRUD の全体図

```
renderer.ts                preload.ts              database.ts           SQLite
  │                          │                       │                    │
  │ window.api.addUser()     │                       │                    │
  │ ─────────────────────►   │                       │                    │
  │                          │ invoke('db:addUser')  │                    │
  │                          │ ──────────────────►   │                    │
  │                          │                       │ INSERT INTO users  │
  │                          │                       │ ──────────────────►│
  │                          │                       │                    │
  │                          │                       │ ◄──── OK ────────│
  │                          │ ◄──── result ──────  │                    │
  │ ◄──── Promise resolve   │                       │                    │
  │                          │                       │                    │
  │ window.api.getUsers()    │                       │                    │
  │ ─────────────────────►   │ invoke('db:getUsers') │                    │
  │                          │ ──────────────────►   │ SELECT * FROM ...  │
  │                          │                       │ ──────────────────►│
  │                          │                       │ ◄──── rows ──────│
  │                          │ ◄──── [{...}] ─────  │                    │
  │ ◄──── users 配列         │                       │                    │
```

---

## 次のステップ

- メニューバーに「エクスポート」機能を追加する → Step 05
- バリデーション（入力値チェック）をメインプロセス側で実装する
