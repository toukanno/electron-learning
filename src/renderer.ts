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

// ユーザー一覧を取得して表示
async function loadUsers(): Promise<void> {
  const users = await window.api.getUsers();
  const list = document.getElementById('user-list')!;
  if (users.length === 0) {
    list.innerHTML = '<p>ユーザーがまだいません。追加してみましょう！</p>';
    return;
  }
  list.innerHTML = users
    .map(u => `<div class="user-row">${u.name} (${u.email}) - ${u.created_at}</div>`)
    .join('');
}

// フォーム送信でユーザー追加
const form = document.getElementById('user-form') as HTMLFormElement;
form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const nameInput = document.getElementById('name') as HTMLInputElement;
  const emailInput = document.getElementById('email') as HTMLInputElement;

  await window.api.addUser(nameInput.value, emailInput.value);
  nameInput.value = '';
  emailInput.value = '';
  await loadUsers();
});

loadUsers();
