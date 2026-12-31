// 상단 '앱 설치' 버튼: 휴대폰·태블릿·노트북에 앱으로 설치하거나 즐겨찾기에 추가하는 창을 엽니다.
(function () {
  const btn = document.getElementById('installBtn');
  if (!btn) return;
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

  const ua = navigator.userAgent;
  const isIOS = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const isAndroid = /Android/.test(ua);
  const isMac = /Macintosh/.test(ua) && !isIOS;
  const isSamsung = /SamsungBrowser/.test(ua);
  const isFirefox = /Firefox/.test(ua);
  const isKakao = /KAKAOTALK/i.test(ua);
  const isInApp = isKakao || /NAVER\(inapp|Instagram|FBAN|FBAV|Line\//i.test(ua);
  const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const pageUrl = new URL('index.html', location.href).href;
  let promptEvent = null;

  const refresh = () => { btn.hidden = standalone(); };
  refresh();

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    promptEvent = e;
    if (modal && !modal.hidden) render();
  });
  window.addEventListener('appinstalled', () => {
    promptEvent = null;
    if (modal && !modal.hidden) render('설치했습니다. 이제 홈 화면이나 앱 목록에서 바로 열 수 있습니다.');
  });

  const steps = (list) => `<ol>${list.map(s => `<li>${s}</li>`).join('')}</ol>`;

  function installHtml() {
    if (promptEvent) return '<button class="modal-submit" data-act="install">지금 설치하기</button>';
    if (isInApp) return '<p>카카오톡 같은 앱 안에서 연 화면에서는 설치할 수 없습니다. '
      + (isIOS ? 'Safari' : 'Chrome이나 삼성 인터넷') + '에서 이 주소를 열어 주세요.</p>'
      + (isKakao ? '<button class="modal-submit" data-act="external">다른 브라우저로 열기</button>' : '');
    if (isIOS) return steps(['<b>공유</b> 버튼(□↑)을 누릅니다. 안 보이면 <b>⋯</b> 메뉴 안에 있습니다.', '<b>홈 화면에 추가</b>를 누릅니다.', '오른쪽 위 <b>추가</b>를 누릅니다.'])
      + '<p>설치한 앱에서는 처음 한 번 다시 로그인해 주세요.</p>';
    if (isSamsung) return steps(['아래쪽 <b>메뉴(≡)</b>를 누릅니다.', '<b>현재 페이지 추가</b>를 누릅니다.', '<b>홈 화면</b>을 고릅니다.']);
    if (isAndroid) return steps(['브라우저 <b>메뉴(⋮)</b>를 누릅니다.', '<b>홈 화면에 추가</b> 또는 <b>앱 설치</b>를 누릅니다.']);
    if (isFirefox) return '<p>Firefox에서는 설치가 안 될 수 있습니다. Chrome이나 Edge에서 이 주소를 열어 주세요.</p>';
    if (isMac && !/Chrome|Edg/.test(ua)) return steps(['Safari 위쪽 메뉴에서 <b>파일</b>을 누릅니다.', '<b>Dock에 추가</b>를 누릅니다.']);
    return '<p>이미 설치했다면 앱 목록에서 열 수 있습니다.</p>'
      + steps(['브라우저 오른쪽 위 <b>메뉴</b>(Chrome ⋮, Edge ⋯)를 누릅니다.', 'Chrome은 <b>전송, 저장, 공유</b>, Edge는 <b>앱</b>(또는 <b>기타 도구 → 앱</b>)에서 설치 항목을 누릅니다.']);
  }
  function bookmarkHtml() {
    if (isIOS) return '<p><b>공유</b> 버튼(□↑) → <b>북마크 추가</b></p>';
    if (isSamsung) return '<p>주소창의 <b>별표(☆)</b>를 누릅니다.</p>';
    if (isAndroid) return '<p><b>메뉴(⋮)</b> → <b>별표(☆)</b>를 누릅니다.</p>';
    return `<p>키보드에서 <kbd>${isMac ? '⌘' : 'Ctrl'}</kbd> + <kbd>D</kbd>를 누르고 <b>완료</b>를 누릅니다.</p>`;
  }

  let modal = null;
  function render(msg = '') {
    modal.querySelector('[data-part=install]').innerHTML = installHtml();
    modal.querySelector('[data-part=bookmark]').innerHTML = bookmarkHtml();
    modal.querySelector('[data-part=msg]').textContent = msg;
  }
  function build() {
    const css = document.createElement('style');
    css.textContent = `
      #installModal { z-index: 10000; }
      #installModal .modal-box { max-width: 400px; max-height: 100%; overflow-y: auto; }
      #installModal h4 { margin: 6px 0 0; font-size: 15px; }
      #installModal p, #installModal ol { margin: 0; font-size: 14px; line-height: 1.65; }
      #installModal ol { padding-left: 20px; }
      #installModal [data-part] { display: flex; flex-direction: column; gap: 8px; }
      #installModal kbd { border: 1px solid #cbd5e1; border-bottom-width: 2px; border-radius: 5px; padding: 1px 7px; background: #f8fafc; font: inherit; }
      #installModal .copy { background: var(--main-light); color: var(--main); }
      #installModal [data-part=msg] { font-size: 13px; color: #047857; }`;
    document.head.appendChild(css);
    modal = document.createElement('div');
    modal.id = 'installModal'; modal.className = 'modal'; modal.hidden = true;
    modal.innerHTML = `<div class="modal-box" role="dialog" aria-modal="true" aria-labelledby="installTitle">
      <button class="modal-x" data-act="close" aria-label="닫기">×</button>
      <h3 id="installTitle">앱 설치 · 즐겨찾기</h3>
      <h4>앱으로 설치</h4><div data-part="install"></div>
      <h4>즐겨찾기에 추가</h4><div data-part="bookmark"></div>
      <h4>다른 기기에서 열기</h4>
      <button class="modal-submit copy" data-act="copy">주소 복사</button>
      <div data-part="msg" role="status"></div></div>`;
    document.body.appendChild(modal);
    modal.addEventListener('click', async (e) => {
      const act = e.target === modal ? 'close' : e.target.closest('[data-act]')?.dataset.act;
      const msg = modal.querySelector('[data-part=msg]');
      if (act === 'close') { modal.hidden = true; btn.focus(); }
      else if (act === 'external') location.href = 'kakaotalk://web/openExternal?url=' + encodeURIComponent(pageUrl);
      else if (act === 'copy') {
        try { await navigator.clipboard.writeText(pageUrl); msg.textContent = '주소를 복사했습니다. 메신저 등으로 보내 다른 기기에서 열어 주세요.'; }
        catch { msg.textContent = '이 주소를 직접 복사해 주세요: ' + pageUrl; }
      } else if (act === 'install' && promptEvent) {
        const ev = promptEvent; promptEvent = null; // 설치 창은 한 번만 띄울 수 있습니다.
        ev.prompt();
        const { outcome } = await ev.userChoice;
        if (outcome !== 'accepted') render('설치를 취소했습니다. 위 방법으로 언제든 다시 설치할 수 있습니다.');
      }
    });
  }
  btn.addEventListener('click', () => {
    if (!modal) build();
    render();
    modal.hidden = false;
    modal.querySelector('.modal-x').focus();
  });
})();
