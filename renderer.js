const info = document.getElementById('info');
info.innerHTML = `
  <p>Node.js: ${window.versions.node()}</p>
  <p>Chromium: ${window.versions.chrome()}</p>
  <p>Electron: ${window.versions.electron()}</p>
`;
