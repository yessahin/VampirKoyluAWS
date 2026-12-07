# 🌙 Vampir Köylü — AWS Serverless Etkinlik Oyunu

40–50 kişilik yüz yüze etkinlikler için: herkes kendi telefonundan rolünü görür, gece aksiyonlarını yapar, oy verir. Masaları moderatörler açar ve yönetir, organizatör tüm masaları canlı izler.

## Mimari

```
Telefon (React SPA) ──HTTPS──> CloudFront ──> S3 (site + config.json)
        │
        └──WSS──> API Gateway WebSocket ──> Lambda (WsHandler) ──> DynamoDB (tek tablo)
                                                 │
                                                 └──> Step Functions (faz zamanlayıcı: Wait → TimerHandler Lambda)
Organizatör anahtarı: Secrets Manager
```

| Klasör | İçerik |
|---|---|
| `shared/` | Saf oyun motoru (kurallar, rol dağıtımı, gece/gündüz akışı, oyuncuya özel görünümler) + testler |
| `backend/` | Uygulama çekirdeği (`app.ts`), AWS adaptörleri (`dynamo.ts`, `aws.ts`), yerel sunucu (`local-server.ts`) |
| `frontend/` | Oyuncu (`/`), moderatör (`/mod`) ve organizatör (`/admin`) ekranları |
| `infra/` | AWS CDK yığını |
| `tools/` | 50 botluk uçtan uca simülasyon |

## Yerelde çalıştırma (AWS gerekmez)

```powershell
npm install
npm test                      # oyun motoru testleri
npm run dev:server            # ws://localhost:8787  (organizatör anahtarı: admin)
npm run dev:web               # http://localhost:5173
```

Aynı Wi-Fi'daki telefonlardan `http://<bilgisayar-ip>:5173` ile girilebilir.

- Bot simülasyonu (5 masa × 9 oyuncu, oyunlar sonuna kadar): `npm run bots`
- Tek telefonla denemek için bir masayı botlarla doldurma: `cd tools; $env:ROOM="Masa adı"; $env:COUNT=6; npx tsx src/fill.ts`

> Not: Telefon tarayıcıları ses için güvenli bağlantı istemez ama `Wake Lock` gibi bazı özellikler yalnızca HTTPS'te çalışır; gerçek etkinlikte AWS (CloudFront HTTPS) kullanın.

## AWS'ye kurulum

Ön koşul: AWS CLI kimlik bilgileri, bölgede bir kez `npx cdk bootstrap`.

```powershell
npm install
npm run deploy                 # frontend build + cdk deploy (eu-central-1)
```

Çıktılar (`infra/cdk-outputs.json`):
- **SiteUrl** — QR kodun açacağı adres
- **AdminKeyCommand** — organizatör anahtarını gösteren komut

Organizatör paneli: `SiteUrl/admin`. Panelde oyuncu QR'ı ve moderatör davet QR'ı (PIN'li) hazırdır.

Etkinlik sonrası her şeyi silmek için: `npm run destroy -w infra`.

### Maliyet
50 kişilik bir etkinlik için DynamoDB on-demand, Lambda, API Gateway WebSocket ve Step Functions kullanımları serbest katman sınırları içinde ya da birkaç sent düzeyindedir. Secrets Manager ayda ~0,40 $.

## Etkinlik akışı

1. Organizatör `/admin`'e girer, moderatörlere PIN'li QR'ı okutur.
2. Moderatörler `/mod`'dan masa açar (her masaya farklı sinyal sesi atanır), ayarları yapar.
3. Oyuncular QR'ı okutur, adını yazar, açık masalardan kendi masasını seçer; moderatör onaylar.
4. Oyuncular avatar seçer ve "Masanın sesini dinle" ile sesi açar.
5. Moderatör oyunu başlatır: tanışma turu → gece (gözler kapalı, sıralı sinyaller) → sabah → tartışma (Bitir/Uzat) → oylama → …
