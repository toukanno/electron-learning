// preload で公開された API の型定義
export {};
declare global {
  interface Window {
    versions: {
      node: () => string;
      chrome: () => string;
      electron: () => string;
    };
    api: {
      getUsers: () => Promise<Array<{ id: number; name: string; email: string; created_at: string }>>;
      addUser: (name: string, email: string) => Promise<unknown>;
      updateUser: (id: number, name: string, email: string) => Promise<unknown>;
      deleteUser: (id: number) => Promise<unknown>;
      onDataChanged: (callback: () => void) => void;
    };
  }
}

// バージョン情報を表示
const info = document.getElementById('info')!;
info.innerHTML = `
  <p>Node.js: ${window.versions.node()}</p>
  <p>Chromium: ${window.versions.chrome()}</p>
  <p>Electron: ${window.versions.electron()}</p>
`;

// 編集中のユーザー ID（null = 新規追加モード）
let editingId: number | null = null;

// ユーザー一覧を取得して表示
async function loadUsers(): Promise<void> {
  const users = await window.api.getUsers();
  const list = document.getElementById('user-list')!;
  if (users.length === 0) {
    list.innerHTML = '<p>ユーザーがまだいません。追加してみましょう！</p>';
    return;
  }
  list.innerHTML = users
    .map(u => `
      <div class="user-row" data-id="${u.id}">
        <span class="user-info">${u.name} (${u.email})</span>
        <span class="user-date">${u.created_at}</span>
        <span class="user-actions">
          <button class="btn-edit" data-id="${u.id}" data-name="${u.name}" data-email="${u.email}">編集</button>
          <button class="btn-delete" data-id="${u.id}">削除</button>
        </span>
      </div>
    `)
    .join('');

  // 編集ボタン
  list.querySelectorAll('.btn-edit').forEach(btn => {
    btn.addEventListener('click', () => {
      const el = btn as HTMLElement;
      editingId = Number(el.dataset.id);
      nameInput.value = el.dataset.name || '';
      emailInput.value = el.dataset.email || '';
      submitBtn.textContent = '更新';
      cancelBtn.style.display = 'inline-block';
    });
  });

  // 削除ボタン
  list.querySelectorAll('.btn-delete').forEach(btn => {
    btn.addEventListener('click', async () => {
      const id = Number((btn as HTMLElement).dataset.id);
      await window.api.deleteUser(id);
      await loadUsers();
    });
  });
}

// フォーム要素
const form = document.getElementById('user-form') as HTMLFormElement;
const nameInput = document.getElementById('name') as HTMLInputElement;
const emailInput = document.getElementById('email') as HTMLInputElement;
const submitBtn = document.getElementById('submit-btn') as HTMLButtonElement;
const cancelBtn = document.getElementById('cancel-btn') as HTMLButtonElement;

// 編集キャンセル
cancelBtn.addEventListener('click', () => {
  editingId = null;
  nameInput.value = '';
  emailInput.value = '';
  submitBtn.textContent = '追加';
  cancelBtn.style.display = 'none';
});

// フォーム送信（追加 or 更新）
form.addEventListener('submit', async (e) => {
  e.preventDefault();

  if (editingId !== null) {
    await window.api.updateUser(editingId, nameInput.value, emailInput.value);
    editingId = null;
    submitBtn.textContent = '追加';
    cancelBtn.style.display = 'none';
  } else {
    await window.api.addUser(nameInput.value, emailInput.value);
  }

  nameInput.value = '';
  emailInput.value = '';
  await loadUsers();
});

// メインプロセスからの通知（メニュー操作など）で再読み込み
window.api.onDataChanged(() => {
  loadUsers();
});

loadUsers();
