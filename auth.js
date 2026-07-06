(function () {
  const STORAGE_KEY = 'shazhou-access-date';
  const PREFIX = 'SZIT';

  const today = getDateStamp();
  if (sessionStorage.getItem(STORAGE_KEY) === today) {
    unlockPage();
    return;
  }

  window.addEventListener('DOMContentLoaded', () => {
    const gate = document.createElement('section');
    gate.className = 'access-gate';
    gate.setAttribute('aria-label', '访问动态密码');
    gate.innerHTML = `
      <form class="access-panel">
        <p class="eyebrow">内部访问</p>
        <h1>请输入访问动态密码</h1>
        <p>该页面仅供内部使用，请输入管理员提供的当日动态口令。</p>
        <label>
          动态密码
          <input name="accessCode" type="password" autocomplete="one-time-code" placeholder="例如" autofocus>
        </label>
        <button class="primary-button" type="submit">进入系统</button>
        <span class="access-error" role="alert" aria-live="polite"></span>
      </form>
    `;

    document.body.appendChild(gate);
    const form = gate.querySelector('form');
    const input = gate.querySelector('input');
    const error = gate.querySelector('.access-error');

    form.addEventListener('submit', (event) => {
      event.preventDefault();
      if (normalize(input.value) === getExpectedCode()) {
        sessionStorage.setItem(STORAGE_KEY, today);
        gate.remove();
        unlockPage();
        return;
      }

      error.textContent = '动态密码错误，请核对当天口令。';
      input.select();
    });
  });

  function getExpectedCode() {
    const date = new Date();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${PREFIX}${month}${day}`;
  }

  function getDateStamp() {
    const date = new Date();
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  function normalize(value) {
    return String(value || '').trim().toUpperCase();
  }

  function unlockPage() {
    document.documentElement.classList.remove('auth-pending');
    document.documentElement.classList.add('auth-ready');
  }
})();
