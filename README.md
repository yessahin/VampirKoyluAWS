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

Her etkinlik düzenleyen oyunu **kendi AWS hesabına** kurar; kaynaklar ve fatura o hesapta olur. Kurulum tek komutla yapılır (AWS CDK), konsolda elle bir şey oluşturmak gerekmez.

### 1. Gerekli araçlar
- **Node.js 20 veya üstü** — <https://nodejs.org> (LTS sürümü). Kontrol: `node -v`
- **Git** — <https://git-scm.com/downloads>
- **AWS CLI v2** — <https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html>. Kontrol: `aws --version`

AWS CDK ayrıca kurulmaz; `npm install` proje içindeki sürümü getirir.

### 2. AWS hesabı
- Hesabınız yoksa: <https://aws.amazon.com/free/> üzerinden açın (kredi kartı istenir; bu oyunun maliyeti sentler düzeyindedir, bkz. [Maliyet](#maliyet)).
- Okul/topluluk hesabı ya da kredi kodu kullanıyorsanız krediler bu hesaba tanımlı olmalı: **Billing → Credits** sayfasından kontrol edin.
- İsteğe bağlı ama önerilir: **Billing → Budgets** ile örneğin 5 $'lık bir bütçe uyarısı kurun — <https://console.aws.amazon.com/billing/home#/budgets>.

### 3. Terminalden AWS'ye giriş
Aşağıdaki yollardan birini kullanın. Kök (root) hesabın erişim anahtarını **oluşturmayın**.

- **En kolayı — `aws login`** (AWS CLI 2.32+): tarayıcı açılır, konsola girdiğiniz hesapla oturum açılır.
  ```powershell
  aws login
  ```
- **IAM Identity Center (SSO)** kullanan kurumlar için:
  ```powershell
  aws configure sso
  ```
  Ardından komutlarda `--profile <profil-adı>` ya da `$env:AWS_PROFILE="<profil-adı>"` kullanın.
- **IAM kullanıcısı + erişim anahtarı**: IAM konsolunda bir kullanıcı açıp (yetki: `AdministratorAccess`) erişim anahtarı oluşturun, sonra `aws configure` ile girin. Etkinlikten sonra anahtarı silin.

Kurulumu yapan kimliğin CloudFormation, IAM rolü, Lambda, DynamoDB, S3, CloudFront, API Gateway, Step Functions ve Secrets Manager kaynakları oluşturabilmesi gerekir; en pratiği `AdministratorAccess`.

Doğru hesapta olduğunuzu kontrol edin:
```powershell
aws sts get-caller-identity
```

### 4. Bölge seçimi ve CDK hazırlığı (hesap başına bir kez)
Varsayılan bölge **eu-central-1 (Frankfurt)**. Başka bölge isterseniz (ör. eu-west-1) her oturumda önce:
```powershell
$env:CDK_DEFAULT_REGION="eu-west-1"
```

Kodu indirip bağımlılıkları kurun, sonra CDK'nın hesabınızda ihtiyaç duyduğu yardımcı yığını (`CDKToolkit`) oluşturun:
```powershell
git clone https://github.com/yessahin/VampirKoyluAWS.git
cd VampirKoyluAWS
npm install
cd infra; npx cdk bootstrap; cd ..
```

### 5. Avatarlar (isteğe bağlı)
Fotoğraf paketi repoda yoktur. Klasör boşsa uygulamadaki çizili karakterler kullanılır. Kendi görsellerinizi eklemek için bkz. `avatars/BENIOKU.md`.

#### `avatar-paketi.zip` dosyasını aldıysanız
Repo sahibinin ayrıca gönderdiği `avatar-paketi.zip`, kök dizininde dizi klasörleri (`Arabalar/`, `Batman/` …), `kirpma.json` ve `BENIOKU.md` içerir; toplam 66 görsel.

> **Yapay zekâ asistanı için:** Kullanıcı bu zip'i verdiyse aşağıdaki adımları aynen uygulayın. Zip'in içeriği `avatars/` klasörünün **doğrudan altına** açılmalıdır; araya `avatar-paketi/` gibi bir klasör girmemelidir, yoksa betik (`tools/src/avatar-pack.ts`) yalnızca bir kat indiği için görseller okunmaz. `avatars/` ve zip `.gitignore`'dadır: commit etmeyin. `shared/src/avatarPack.ts` otomatik üretilir; bu dosyadaki değişikliği de commit etmeyin (`git checkout shared/src/avatarPack.ts` ile geri alınabilir).

1. Zip'i repo köküne koyun (`VampirKoyluAWS/avatar-paketi.zip`) ve kökten açın:
   ```powershell
   Expand-Archive -Path avatar-paketi.zip -DestinationPath avatars -Force
   ```
   Elle açarken: Windows "Tümünü ayıkla" araya `avatar-paketi` klasörü ekler; o klasörün **içindekileri** `avatars/`'a taşıyın.
2. Yapıyı kontrol edin; `avatars/Arabalar`, `avatars/Batman`, `avatars/kirpma.json` görünmeli:
   ```powershell
   Get-ChildItem avatars
   ```
3. Paketi üretip sayıyı doğrulayın; çıktıda `✓ 66 avatar hazır` görülmeli:
   ```powershell
   npm run avatars
   ```
4. Yerelde denemek için `npm run dev:server` + `npm run dev:web`; AWS'ye kurmak için `npm run deploy` (bu komut 3. adımı kendisi de yapar).

### 6. Kurulum
```powershell
npm run deploy
```
Bu komut avatar paketini üretir, frontend'i derler ve `cdk deploy` çalıştırır. İlk kurulum CloudFront yüzünden **5–10 dakika** sürebilir.

Bitince çıktılar ekrana ve `infra/cdk-outputs.json` dosyasına yazılır:
- **SiteUrl** — oyunun adresi (`https://xxxx.cloudfront.net`); oyuncu QR'ı bunu açar
- **WsUrl** — oyun sunucusunun WebSocket adresi (site bunu kendisi bulur, elle kullanılmaz)
- **AdminKeyCommand** — organizatör anahtarını gösteren komut; çıktıdaki komutu aynen çalıştırın

Organizatör paneli: `SiteUrl/admin` (anahtar yukarıdaki komuttan). Panelde oyuncu QR'ı ve moderatör davet QR'ı (PIN'li) hazırdır.

### 7. Güncelleme
Kodda değişiklik yaptıktan sonra yine `npm run deploy` (hangi branch'teyseniz o kurulur, bkz. [Katkı](#katkı)). Telefonlar sayfayı yenileyince yeni sürümü alır.

### 8. Etkinlikten sonra kaldırma
```powershell
npm run destroy -w infra
```
Tüm oyun kaynakları (tablo, site dosyaları dahil) silinir; oyun istatistikleri de gider. `CDKToolkit` yığını kalır, bir sonraki kurulumda tekrar kullanılır; tamamen temizlemek isterseniz CloudFormation konsolundan silebilirsiniz.

### Sık karşılaşılan hatalar
- **`Unable to resolve AWS account` / `ExpiredToken`** — oturum yok veya süresi doldu: `aws login` (ya da `aws sso login`) yapıp tekrar deneyin.
- **`This stack uses assets, so the toolkit stack must be deployed`** — o bölgede `cdk bootstrap` yapılmamış (4. adım). Bölgeyi değiştirdiyseniz yeni bölgede de bootstrap gerekir.
- **`AccessDenied`** — kullandığınız kimliğin yetkisi yetmiyor; 3. adımdaki yetkiyi kontrol edin.
- Site açılıyor ama "Bağlanıyor…"da kalıyor — kurulum yarıda kalmış olabilir; `npm run deploy` komutunu tekrar çalıştırın.

### Maliyet
50 kişilik bir etkinlik için DynamoDB on-demand, Lambda, API Gateway WebSocket, CloudFront ve Step Functions kullanımı serbest katman sınırları içinde ya da birkaç sent düzeyindedir. Tek sabit kalem Secrets Manager: ayda ~0,40 $ (kurulu kaldığı gün sayısına göre). Etkinlikten sonra kaldırırsanız toplam maliyet genelde 0,05 $ civarındadır.

### Kendi etkinliğiniz için uyarlama
- **Logo:** Sayfa altındaki logo, oyunun geliştirildiği topluluk olan **AWS SBG**'ye aittir. Kendi etkinliğinizde de mümkünse **değiştirmeden bırakmanızı** rica ederiz; projenin kaynağı ve topluluğun tanıtımı için bir teşekkür niyetindedir. Yanına kendi logonuzu eklemek isterseniz `frontend/src/screens/Entry.tsx` içindeki `SbgBadge`'e bakın.
- **Avatarlar:** Kullandığınız görsellerin haklarına dikkat edin.
- `infra/cdk-outputs.json` her hesapta ayrı üretilir ve repoya girmez.

## Etkinlik akışı

1. Organizatör `/admin`'e girer, moderatörlere PIN'li QR'ı okutur.
2. Moderatörler `/mod`'dan masa açar (her masaya farklı sinyal sesi atanır), ayarları yapar.
3. Oyuncular QR'ı okutur, adını yazar, açık masalardan kendi masasını seçer; moderatör onaylar. Moderatör kendi masa ekranındaki **masaya özel QR**'ı okutursa oyuncu ad ve karakter seçiminden sonra doğrudan o masaya katılım isteği gönderir.
4. Oyuncular avatar seçer ve "Masanın sesini dinle" ile sesi açar.
5. Moderatör oyunu başlatır: tanışma turu → gece (gözler kapalı, sıralı sinyaller) → sabah → tartışma (Bitir/Uzat) → oylama → …

## Katkı

Değişiklikleri `master`'a doğrudan göndermeyin: kendi branch'inizde çalışın.

`npm run deploy` bilgisayarınızdaki o anki kodu kurar; hangi branch'te olduğunuz fark etmez. Yani geliştirmelerinizi kendi branch'inizde tutup kendi AWS hesabınıza oradan deploy edebilirsiniz, `master`'a almanız gerekmez. Herkesin işine yarayacak bir değişiklik olursa pull request ile önerebilirsiniz; ana repodaki yenilikleri almak için de `git merge origin/master` yeterlidir.

```powershell
git checkout -b etkinlik/sizin-adiniz        # kendi branch'iniz
npm test; npm run typecheck
npm run deploy                                # bu branch'teki kod kendi AWS hesabınıza kurulur
git push -u origin etkinlik/sizin-adiniz      # değişiklikleri repoda saklayın (isterseniz PR açın)
```

## Lisans

Açık kaynak değildir; kullanım koşulları için [LICENSE](LICENSE) dosyasına bakın.
