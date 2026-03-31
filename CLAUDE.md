# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Electron 学習用リポジトリ。TypeScript + SQLite（better-sqlite3）でデスクトップアプリ開発の基礎を学ぶ。

## Commands

- `npm run build` — TypeScript コンパイル（`tsc`）
- `npm start` — ビルド＆Electron 起動
- `npm run dev` — TypeScript ウォッチモード（自動再コンパイル）
- ネイティブモジュール再ビルド: `npx electron-rebuild`

テストやリンターはまだ未設定。

## Architecture

TypeScript ソースは `src/`、コンパイル出力は `dist/`。Electron の CommonJS 構成。

- **src/main.ts** — メインプロセス。BrowserWindow 作成、DB 初期化、アプリライフサイクル管理。
- **src/database.ts** — SQLite 操作。`better-sqlite3` で `userData/learning.db` を管理。IPC ハンドラー（`db:getUsers`, `db:addUser`）を登録。
- **src/preload.ts** — `contextBridge` で `window.versions` と `window.api`（DB 操作）をレンダラーに公開。
- **src/renderer.ts** — UI ロジック。preload で公開された API を使い DOM を更新。`declare global` で Window 型を拡張。
- **index.html** — UI。CSP ヘッダー設定済み。`dist/renderer.js` を読み込む。

## Key Conventions

- `nodeIntegration` は無効。レンダラーから Node API へのアクセスは必ず preload + contextBridge 経由。
- IPC 通信は `ipcRenderer.invoke()` / `ipcMain.handle()` の Promise ベースパターンを使用。
- CSP（`default-src 'self'; script-src 'self'`）が有効。インラインスクリプト不可。
- DB ファイルは `app.getPath('userData')` 配下に保存。

## Learning Docs

学習ガイドは `docs/` ディレクトリに番号付きで管理:
- `docs/00-overview.md` — チュートリアル概要・環境構築・プロジェクト構成
- `docs/01-typescript-sqlite-build.md` — TypeScript + SQLite セットアップとビルド手順
- `docs/02-electron-process-model.md` — メイン / レンダラー / プリロードの役割
- `docs/03-ipc-communication.md` — IPC 通信の 3 パターン（invoke/handle, send/on, push）
- `docs/04-sqlite-crud.md` — CRUD 全操作、プリペアドステートメント、トランザクション
- `docs/05-menu-dialog.md` — ネイティブメニュー、ファイルダイアログ
- `docs/06-typescript-and-database.md` — TypeScript と DB の関係、各レイヤーの役割
