# Step 00: チュートリアル概要

## このチュートリアルについて

Electron + TypeScript + SQLite を使ったデスクトップアプリ開発を、ステップバイステップで学ぶチュートリアルです。

## 前提知識

- JavaScript / TypeScript の基本文法
- Node.js の基本（`npm install`, `require` / `import`）
- HTML / CSS の基礎

## 学習ステップ一覧

| Step | タイトル | 学ぶこと |
|------|---------|---------|
| 00 | チュートリアル概要 | 全体像の把握 |
| 01 | TypeScript + SQLite でビルドする | TS 移行、tsc、better-sqlite3 導入 |
| 02 | Electron のプロセスモデルを理解する | メイン / レンダラー / プリロードの役割 |
| 03 | IPC 通信を使いこなす | invoke/handle、send/on のパターン |
| 04 | SQLite で CRUD 操作を実装する | 追加・取得・更新・削除の全操作 |
| 05 | メニューとダイアログ | ネイティブ UI 機能の活用 |

---

## 環境構築（初回のみ）

```bash
# リポジトリをクローン
git clone https://github.com/toukanno/electron-learning.git
cd electron-learning

# 依存関係インストール
npm install

# ネイティブモジュール（better-sqlite3）を Electron 用にリビルド
npx electron-rebuild

# ビルド＆起動
npm start
```

## 開発ワークフロー

```bash
# ターミナル 1: ファイル変更を監視して自動コンパイル
npm run dev

# ターミナル 2: Electron を起動
npx electron .
# コード変更後はアプリを再起動（Cmd+Q → 再度 npx electron .）
```

## npm スクリプト一覧

| コマンド | 動作 |
|---------|------|
| `npm run build` | TypeScript コンパイル |
| `npm start` | ビルド → Electron 起動 |
| `npm run dev` | ウォッチモード（自動コンパイル） |

---

## プロジェクト構成

```
electron-learning/
├── src/                ← TypeScript ソースコード
│   ├── main.ts         ← メインプロセス（Node.js 環境）
│   ├── preload.ts      ← メインとレンダラーの橋渡し
│   ├── renderer.ts     ← レンダラープロセス（ブラウザ環境）
│   └── database.ts     ← SQLite 操作
├── dist/               ← コンパイル出力（git 管理外）
├── docs/               ← このチュートリアル
├── index.html          ← UI
├── tsconfig.json       ← TypeScript 設定
└── package.json
```
