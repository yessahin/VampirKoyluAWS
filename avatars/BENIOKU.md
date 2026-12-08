# Avatar paketi

Fotoğrafları bu klasöre koy, sonra proje kökünde `npm run avatars` çalıştır.

- Dosya adı = karakter adı (`Kaptan Nuri.jpg` → "Kaptan Nuri").
- Alt klasörler sıralama içindir: aynı klasördekiler (ör. aynı dizinin karakterleri) seçim ekranında yan yana durur. Başlık gösterilmez.
- Klasör içindeki sıra dosya adının başındaki sayıyla belirlenir (`1 Şimşek McQueen.webp`, `2 Mater.webp` …); sayı karakter adında görünmez.
- jpg, jpeg, png, webp olur. Boyut önemli değil; 256 px kareye küçültülür.
- Düz arka planlı çizimlerde karakter bulunur ve tamamı yuvarlak avatar çerçevesine sığacak en büyük boyda ortalanır. Gerçek fotoğraflarda otomatik yüz odaklı kırpma kullanılır.
- Bir karakter kötü kırpıldıysa `kirpma.json` ile elle düzelt: `{ "Batman": { "x": 0.48, "y": 0.26, "boyut": 0.46 } }` — x/y kutunun merkezi (görsele oranla 0–1), boyut kutunun kenarı (kısa kenara oranla). Boyut 1'den büyükse taşan yer, düz arka planda o renkle, manzaralı fotoğrafta resmin bulanık kopyasıyla dolar.
- 50 kişilik etkinlik için en az 60 fotoğraf önerilir (herkes farklı karakter alır).
- Klasör boşsa uygulamadaki çizili 100 karakter kullanılır.
- `npm run deploy` paketi otomatik yeniden üretir.
