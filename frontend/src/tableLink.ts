/**
 * Masaya özel davet linki: `/?masa=<roomId>`.
 * QR'dan gelen oyuncu ad + karakter seçimini bitirince doğrudan o masaya katılım isteği gönderir.
 * Kayıt/karakter ekranları arasında sayfa yenilenebileceği için hedef sessionStorage'da tutulur.
 */
const KEY = 'vk.targetRoom';
const PARAM = 'masa';

export function tableUrl(roomId: string) {
  return `${location.origin}/?${PARAM}=${encodeURIComponent(roomId)}`;
}

/** Sayfa açılışında URL'deki masa parametresini sakla ve adres çubuğundan temizle */
export function captureTableParam() {
  const url = new URL(location.href);
  const id = url.searchParams.get(PARAM);
  if (!id) return;
  sessionStorage.setItem(KEY, id);
  url.searchParams.delete(PARAM);
  history.replaceState(null, '', url.pathname + url.search + url.hash);
}

export function targetRoom(): string | null {
  return sessionStorage.getItem(KEY);
}

export function clearTargetRoom() {
  sessionStorage.removeItem(KEY);
}
