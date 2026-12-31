// 앱 설치용 서비스 워커.
// 화면과 자료는 저장(캐시)하지 않고 항상 인터넷에서 새로 받습니다. 그래서 사이트를 고치면 설치한 앱에도 바로 반영됩니다.
// 인터넷이 끊겼을 때만 안내 화면을 보여 줍니다.
const OFFLINE = `<!DOCTYPE html><html lang="ko"><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>연결 안 됨</title><body style="margin:0;min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;font-family:'Malgun Gothic','Apple SD Gothic Neo',sans-serif;background:#f5f7fb;color:#1f2937;text-align:center;padding:20px;box-sizing:border-box">
<h1 style="font-size:20px;margin:0">인터넷에 연결되어 있지 않습니다</h1><p style="margin:0;color:#6b7280">연결을 확인한 뒤 다시 시도해 주세요.</p>
<button onclick="location.reload()" style="background:#1f4e8c;color:#fff;border:0;border-radius:8px;padding:12px 22px;font-size:15px;font-weight:bold">다시 시도</button></body></html>`;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  if (e.request.mode !== 'navigate') return;
  e.respondWith(fetch(e.request).catch(() =>
    new Response(OFFLINE, { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } })));
});
