import type { StoryLevel } from '../types/game';

export const STORY_LEVELS: StoryLevel[] = [
  {
    id: 1,
    code: 'SEKTÖR 01',
    title: 'Hava Kilidi Girişi',
    subtitle: 'input() ve Veri Tipi Dönüşümü',
    pythonTopic: 'input()',
    storyIntro:
      'Yıl 2084. Aegis-9 yörünge veri istasyonu, kontrolden çıkan HİDRA savunma yazılımı tarafından mühürlendi. Koridordaki keşif dronelarını etkisiz hale getir ve iki hava kilidi terminalini Python input() komutlarıyla aşarak içeri sız.',
    storyOutro:
      'Hava kilidi mührü kırıldı! Aegis-9 iç koridorları açıldı. Ancak güvenlik merkezi lazer bariyerlerini devreye soktu.',
    accentHex: 0x06b6d4,
    droneCount: 3,
    droneSpeed: 2.1,
    droneHp: 60,
    tasks: [
      {
        id: 'l1_t1',
        terminalName: 'Terminal A1 · Kimlik Doğrulama',
        title: 'Çağrı Kodunu Yakala',
        kind: 'puzzle',
        topicLabel: 'input() ve print()',
        storyBrief:
          'Kapı sensörü senden canlı ajan çağrı kodunu okuyup sistem protokolüne uygun biçimde yayınlamanı istiyor.',
        instructions:
          'input() fonksiyonu ile bir ajan adı al ve ekrana "HOSGELDIN " metninin ardından bu adı yazdır. (Örnek girdi: Kivilcim -> Çıktı: HOSGELDIN Kivilcim)',
        requiredKeywords: ['input', 'print'],
        requiredKeywordsHint: 'Kodunda input() ve print() fonksiyonlarını mutlaka kullanmalısın.',
        starterCode: '# Ajan adını input() ile al ve karşılama mesajını yazdır\nad = input()\n',
        solutionCode: 'ad = input()\nprint("HOSGELDIN", ad)',
        hint: 'ad = input() satırının altına print("HOSGELDIN", ad) veya print("HOSGELDIN " + ad) yazabilirsin.',
        conceptSummary: {
          syntax: 'deger = input()\nprint("Mesaj", deger)',
          explanation:
            'input() terminalden metin (str) verisi okur. print() ise virgülle ayrılan değerleri aralarında boşluk bırakarak ekrana yazar.',
        },
        testCases: [
          {
            inputs: ['Kivilcim'],
            expectedOutput: ['HOSGELDIN Kivilcim'],
            description: 'Girdi: "Kivilcim"',
          },
          {
            inputs: ['Ajan09'],
            expectedOutput: ['HOSGELDIN Ajan09'],
            description: 'Girdi: "Ajan09"',
          },
        ],
        points: 200,
      },
      {
        id: 'l1_t2',
        terminalName: 'Terminal A2 · Kalkan Frekansı',
        title: 'Pratik Görev: Frekans Çarpanı',
        kind: 'practice',
        topicLabel: 'int(input()) Tip Dönüşümü',
        storyBrief:
          'Hava kilidi enerji kalkanı, gelen temel frekans sayısının tam iki katıyla senkronize oluyor.',
        instructions:
          'input() ile gelen tam sayıyı int() kullanarak sayıya çevir, 2 ile çarp ve sonucu print() ile ekrana yazdır. (Örnek girdi: 15 -> Çıktı: 30)',
        requiredKeywords: ['input', 'int', 'print'],
        requiredKeywordsHint: 'Girdiyi sayıya dönüştürmek için int(input()) ve sonucu göstermek için print() kullan.',
        starterCode: '# Gelen frekansı tam sayıya çevir ve 2 ile çarpıp yazdır\nfrekans = int(input())\n',
        solutionCode: 'frekans = int(input())\nprint(frekans * 2)',
        hint: 'frekans = int(input()) aldıktan sonra print(frekans * 2) yazarak iki katını ekrana verebilirsin.',
        conceptSummary: {
          syntax: 'sayi = int(input())\nprint(sayi * 2)',
          explanation:
            'input() her zaman metin (str) döndürür. Matematiksel işlem yapmak için int() ile tam sayıya dönüştürürüz.',
        },
        testCases: [
          { inputs: ['15'], expectedOutput: ['30'], description: 'Girdi: 15 -> 30' },
          { inputs: ['42'], expectedOutput: ['84'], description: 'Girdi: 42 -> 84' },
          { inputs: ['7'], expectedOutput: ['14'], description: 'Girdi: 7 -> 14' },
        ],
        points: 250,
      },
    ],
  },
  {
    id: 2,
    code: 'SEKTÖR 02',
    title: 'Güvenlik Kontrol Merkezi',
    subtitle: 'if, elif ve else Karar Yapıları',
    pythonTopic: 'if / elif / else',
    storyIntro:
      'Güvenlik merkezine girdin. HİDRA koridoru kırmızı lazer bariyerleriyle böldü ve saldırı dronelarını serbest bıraktı. Karar terminallerine doğru if / elif / else koşullarını kodlayarak bariyerleri indir.',
    storyOutro:
      'Lazer bariyerleri kapandı! Reaktör salonuna giden ana asansör artık açık. Sırada enerji çekirdeklerini döngüyle senkronize etmek var.',
    accentHex: 0xf59e0b,
    droneCount: 4,
    droneSpeed: 2.5,
    droneHp: 75,
    tasks: [
      {
        id: 'l2_t1',
        terminalName: 'Terminal B1 · Yetki Filtresi',
        title: 'Erişim Koşulu (if / else)',
        kind: 'puzzle',
        topicLabel: 'if ve else',
        storyBrief:
          'Bariyer kontrolcüsü gelen güvenlik puanını değerlendirip kapının açılıp açılmayacağına karar veriyor.',
        instructions:
          'int(input()) ile bir puan al. Puan 70 veya daha büyükse "ERISIM ACIK", değilse "ERISIM REDDEDILDI" yazdır.',
        requiredKeywords: ['if', 'else', 'input'],
        requiredKeywordsHint: 'Kodunda if, else ve input() yapıları bulunmalıdır.',
        starterCode: 'puan = int(input())\n# Puan >= 70 ise ERISIM ACIK, degilse ERISIM REDDEDILDI yazdir\n',
        solutionCode: 'puan = int(input())\nif puan >= 70:\n    print("ERISIM ACIK")\nelse:\n    print("ERISIM REDDEDILDI")',
        hint: 'if puan >= 70: satırından sonra 4 boşluk bırakarak print("ERISIM ACIK"), else: altına da print("ERISIM REDDEDILDI") yaz.',
        conceptSummary: {
          syntax: 'if kosul:\n    print("Doğru")\nelse:\n    print("Yanlış")',
          explanation:
            'if bloğu koşul doğru (True) olduğunda, else bloğu ise koşul yanlış (False) olduğunda çalışır. Girinti (4 boşluk) zorunludur.',
        },
        testCases: [
          { inputs: ['85'], expectedOutput: ['ERISIM ACIK'], description: 'Puan 85 (>= 70)' },
          { inputs: ['70'], expectedOutput: ['ERISIM ACIK'], description: 'Sınır değer: Puan 70' },
          { inputs: ['45'], expectedOutput: ['ERISIM REDDEDILDI'], description: 'Puan 45 (< 70)' },
        ],
        points: 300,
      },
      {
        id: 'l2_t2',
        terminalName: 'Terminal B2 · Termal Sensör',
        title: 'Pratik Görev: Üç Kademeli Alarm',
        kind: 'practice',
        topicLabel: 'if / elif / else',
        storyBrief:
          'Lazer soğutma ünitesi sıcaklığa göre üç farklı moddan birini seçmek zorunda. Hatalı sınıflandırma kalkanı kilitli tutar.',
        instructions:
          'int(input()) ile sıcaklık değerini (isi) al. isi >= 80 ise "KRITIK", isi >= 50 ise "UYARI", diğer tüm durumlarda "NORMAL" yazdır.',
        requiredKeywords: ['if', 'elif', 'else'],
        requiredKeywordsHint: 'Üç durumu kontrol etmek için if, elif ve else bloklarını birlikte kullan.',
        starterCode: 'isi = int(input())\n# isi >= 80 -> KRITIK, isi >= 50 -> UYARI, aksi halde -> NORMAL\n',
        solutionCode:
          'isi = int(input())\nif isi >= 80:\n    print("KRITIK")\nelif isi >= 50:\n    print("UYARI")\nelse:\n    print("NORMAL")',
        hint: 'Önce if isi >= 80: kontrol et, ardından elif isi >= 50: ve son olarak else: ekle.',
        conceptSummary: {
          syntax: 'if x >= 80:\n    ...\nelif x >= 50:\n    ...\nelse:\n    ...',
          explanation:
            'elif ("else if") ilk if yanlışsa ikinci bir koşulu sınar. Koşullar yukarıdan aşağıya sırayla kontrol edilir.',
        },
        testCases: [
          { inputs: ['92'], expectedOutput: ['KRITIK'], description: 'Isı 92 -> KRITIK' },
          { inputs: ['64'], expectedOutput: ['UYARI'], description: 'Isı 64 -> UYARI' },
          { inputs: ['50'], expectedOutput: ['UYARI'], description: 'Sınır değer 50 -> UYARI' },
          { inputs: ['28'], expectedOutput: ['NORMAL'], description: 'Isı 28 -> NORMAL' },
        ],
        points: 350,
      },
    ],
  },
  {
    id: 3,
    code: 'SEKTÖR 03',
    title: 'Reaktör Çekirdek Salonu',
    subtitle: 'for Döngüleri ve range()',
    pythonTopic: 'for döngüsü',
    storyIntro:
      'Reaktör salonundasın. Beş enerji hücresi tek tek elle açılamayacak kadar hızlı sıfırlanıyor. Zırhlı droneları temizle ve for döngüleriyle tüm hücreleri otomatik ateşle.',
    storyOutro:
      'Reaktör dengelendi! Ana sunucu odasına giden son zırhlı kapı açıldı. HİDRA seni final odasında bekliyor.',
    accentHex: 0x10b981,
    droneCount: 5,
    droneSpeed: 2.8,
    droneHp: 90,
    tasks: [
      {
        id: 'l3_t1',
        terminalName: 'Terminal C1 · Hücre Ateşleyici',
        title: 'Sıralı Reaktör Başlatma (for)',
        kind: 'puzzle',
        topicLabel: 'for ve range()',
        storyBrief:
          '1 numaradan 5 numaraya kadar olan beş reaktör hücresini sırayla ateşleme sinyali göndermen gerekiyor.',
        instructions:
          'for döngüsü ve range() kullanarak 1, 2, 3, 4, 5 sayılarını her biri yeni bir satırda olacak şekilde print() ile yazdır.',
        requiredKeywords: ['for', 'range'],
        requiredKeywordsHint: 'Kodunda for ve range() kullanmalısın.',
        starterCode: '# 1 den 5 e kadar (5 dahil) olan hücre numaralarını for döngüsüyle yazdır\n',
        solutionCode: 'for i in range(1, 6):\n    print(i)',
        hint: 'range(1, 6) ifadesi 1, 2, 3, 4, 5 sayılarını üretir (bitiş sayısı dahil edilmez).',
        conceptSummary: {
          syntax: 'for i in range(1, 6):\n    print(i)',
          explanation:
            'range(baslangic, bitis) başlangıçtan başlayıp bitişten bir öncesine kadar tam sayılar üretir.',
        },
        testCases: [
          {
            inputs: [],
            expectedOutput: ['1', '2', '3', '4', '5'],
            description: '1 ile 5 arası (dahil) satır satır çıktı',
          },
        ],
        points: 350,
      },
      {
        id: 'l3_t2',
        terminalName: 'Terminal C2 · Enerji Toplayıcı',
        title: 'Pratik Görev: Çift Hücrelerin Toplamı',
        kind: 'practice',
        topicLabel: 'for + if + Toplam',
        storyBrief:
          'Dengeleme kalkanı yalnızca çift numaralı hücrelerin toplam enerjisini kabul ediyor.',
        instructions:
          'n = int(input()) ile üst sınırı al. 1 ile n arasındaki (n dahil) tüm ÇİFT sayıların toplamını for döngüsü ile hesaplayıp ekrana yazdır. (Örnek: n = 6 -> 2 + 4 + 6 = 12)',
        requiredKeywords: ['for', 'input'],
        requiredKeywordsHint: 'Bir for döngüsü ve input() kullanmalısın.',
        starterCode: 'n = int(input())\ntoplam = 0\n# 1 den n e kadar çift sayıların toplamını hesapla ve yazdır\n',
        solutionCode:
          'n = int(input())\ntoplam = 0\nfor i in range(1, n + 1):\n    if i % 2 == 0:\n        toplam += i\nprint(toplam)',
        hint: 'for i in range(1, n + 1): içinde if i % 2 == 0: toplam += i yazabilir veya range(2, n + 1, 2) kullanabilirsin.',
        conceptSummary: {
          syntax: 'toplam = 0\nfor i in range(2, n + 1, 2):\n    toplam += i\nprint(toplam)',
          explanation:
            'Bir akümülatör değişkeni (toplam = 0) tanımlayıp döngü içinde += ile biriktirme yapabilirsin. i % 2 == 0 çift sayıları yakalar.',
        },
        testCases: [
          { inputs: ['6'], expectedOutput: ['12'], description: 'n = 6 -> 2+4+6 = 12' },
          { inputs: ['10'], expectedOutput: ['30'], description: 'n = 10 -> 30' },
          { inputs: ['5'], expectedOutput: ['6'], description: 'n = 5 -> 2+4 = 6' },
        ],
        points: 450,
      },
    ],
  },
  {
    id: 4,
    code: 'SEKTÖR 04',
    title: 'HİDRA Ana Çekirdeği',
    subtitle: 'while Döngüleri ve Final Kilidi',
    pythonTopic: 'while döngüsü',
    storyIntro:
      'HİDRA’nın kalbine ulaştın! Elit savunma droneları çekirdeği koruyor. Onları alt et, geri sayım kilidini ve enerji kalkanını while döngüleriyle kırarak Aegis-9 istasyonunu özgürleştir!',
    storyOutro:
      'HİDRA çekirdeği tamamen kapatıldı! Aegis-9 istasyonu tekrar insan kontrolünde. Tebrikler Ajan Kıvılcım — skorun liderlik tablosuna kaydedilmeye hazır!',
    accentHex: 0xf43f5e,
    droneCount: 6,
    droneSpeed: 3.1,
    droneHp: 105,
    tasks: [
      {
        id: 'l4_t1',
        terminalName: 'Terminal D1 · Geri Sayım Kilidi',
        title: 'Geri Sayım Protokolü (while)',
        kind: 'puzzle',
        topicLabel: 'while döngüsü',
        storyBrief:
          'Çekirdek güvenlik kilidi, girilen başlangıç değerinden 1’e kadar kesintisiz geri sayım sinyali bekliyor.',
        instructions:
          'sayac = int(input()) ile başlangıç sayısını al. while döngüsü kullanarak sayac 0’dan büyük olduğu sürece sayac değerini yazdır ve her adımda 1 azalt. (Örnek: 3 -> 3, 2, 1)',
        requiredKeywords: ['while', 'input'],
        requiredKeywordsHint: 'Kodunda while döngüsü ve input() bulunmalıdır.',
        starterCode: 'sayac = int(input())\n# sayac > 0 olduğu sürece yazdır ve 1 azalt\n',
        solutionCode: 'sayac = int(input())\nwhile sayac > 0:\n    print(sayac)\n    sayac -= 1',
        hint: 'while sayac > 0: bloğu içinde önce print(sayac), sonra sayac -= 1 yazmayı unutma (yoksa sonsuz döngü oluşur!).',
        conceptSummary: {
          syntax: 'while sayac > 0:\n    print(sayac)\n    sayac -= 1',
          explanation:
            'while döngüsü koşul True olduğu sürece çalışır. Döngü içinde koşulu değiştiren bir güncelleme (sayac -= 1) olmazsa sonsuz döngüye girer.',
        },
        testCases: [
          { inputs: ['3'], expectedOutput: ['3', '2', '1'], description: 'Başlangıç 3 -> 3, 2, 1' },
          { inputs: ['5'], expectedOutput: ['5', '4', '3', '2', '1'], description: 'Başlangıç 5 -> 5..1' },
        ],
        points: 450,
      },
      {
        id: 'l4_t2',
        terminalName: 'Terminal D2 · HİDRA Kalkan Kırıcı',
        title: 'Pratik Görev: Kalkan Boşaltma Sayacı',
        kind: 'practice',
        topicLabel: 'while + Sayaç',
        storyBrief:
          'HİDRA’nın son enerji kalkanı her darbede 25 birim zayıflıyor. Kalkan sıfırın altına veya sıfıra inene kadar kaç darbe gerektiğini hesaplayıp çekirdeğe gönder!',
        instructions:
          'enerji = int(input()) ile başlangıç kalkan enerjisini al. enerji > 0 olduğu sürece her adımda enerjiyi 25 azalt ve darbe sayacını 1 artır. Döngü bitince toplam darbe sayısını print() ile yazdır. (Örnek: 60 -> 3 darbe)',
        requiredKeywords: ['while', 'input'],
        requiredKeywordsHint: 'Kalkan enerjisini tüketmek için while döngüsü kullanmalısın.',
        starterCode: 'enerji = int(input())\ndarbe = 0\n# enerji > 0 iken 25 azalt ve darbe sayısını 1 artır, sonunda yazdır\n',
        solutionCode:
          'enerji = int(input())\ndarbe = 0\nwhile enerji > 0:\n    enerji -= 25\n    darbe += 1\nprint(darbe)',
        hint: 'while enerji > 0: içinde enerji -= 25 ve darbe += 1 yaz, döngü dışına çıkınca print(darbe) ile sonucu yazdır.',
        conceptSummary: {
          syntax: 'while enerji > 0:\n    enerji -= 25\n    darbe += 1\nprint(darbe)',
          explanation:
            'Adım sayısının önceden belli olmadığı durumlarda while döngüsü ve bir sayaç değişkeni birlikte kullanılır.',
        },
        testCases: [
          { inputs: ['60'], expectedOutput: ['3'], description: 'Enerji 60 -> 3 darbe (35, 10, -15)' },
          { inputs: ['100'], expectedOutput: ['4'], description: 'Enerji 100 -> 4 darbe' },
          { inputs: ['25'], expectedOutput: ['1'], description: 'Enerji 25 -> 1 darbe' },
        ],
        points: 550,
      },
    ],
  },
];
