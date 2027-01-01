// EKYS 2027 Pro - Ana Uygulama Kontrolcüsü (SPA Controller)

class EKYSApp {
  constructor() {
    this.currentView = 'dashboard';
    this.activeQuiz = null;
    this.timerInterval = null;
    this.countdownInterval = null;
    this.strikeMode = false;
    this.currentCategoryFilter = 'all';
    this.statsHistoryDateFilter = 'latest';

    this.init();
  }

  init() {
    this.setupSecurityShield();
    this.bindNavigation();
    this.startExamCountdown();
    this.renderDashboard();
    this.renderTestHub();
    this.updateProUI();
    this.renderWrongPoolList();
    this.renderFavoritesList();
    this.renderStatsView();
    this.applySavedTheme();
    this.initDropzones();

    // Restore last active view from URL hash or sessionStorage on reload
    const hashView = window.location.hash ? window.location.hash.replace('#', '') : null;
    const savedView = hashView || sessionStorage.getItem('ekys_last_view') || 'dashboard';

    if (savedView && savedView !== 'quiz-active' && document.getElementById(`view-${savedView}`)) {
      this.navigateTo(savedView, false);
    } else {
      this.navigateTo('dashboard', false);
    }

    // Restore open subtopic modal if it was open before refresh
    const savedSubtopic = sessionStorage.getItem('ekys_last_subtopic');
    if (savedSubtopic && (savedView === 'dashboard' || savedView === 'test-hub')) {
      setTimeout(() => {
        this.openSubTopicModal(savedSubtopic);
      }, 150);
    }

    // Listen to hash changes (browser back/forward)
    window.addEventListener('hashchange', () => {
      const currentHash = window.location.hash.replace('#', '');
      if (currentHash && currentHash !== this.currentView && document.getElementById(`view-${currentHash}`)) {
        this.navigateTo(currentHash, false);
      }
    });

    // Çıkış uyarısı
    window.addEventListener('beforeunload', (e) => {
      if (this.activeQuiz && !this.activeQuiz.isFinished) {
        e.preventDefault();
        e.returnValue = '';
      }
    });
  }

  // --- NAVİGASYON ---
  bindNavigation() {
    const navButtons = document.querySelectorAll('[data-view-target]');
    navButtons.forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        const targetView = btn.getAttribute('data-view-target');
        this.navigateTo(targetView);
      });
    });
  }

  navigateTo(viewId, saveState = true) {
    if (this.activeQuiz && !this.activeQuiz.isFinished && viewId !== 'quiz-active') {
      if (!confirm('Devam eden bir sınavınız var. Çıkmak istediğinize emin misiniz?')) {
        return;
      }
      this.stopQuizTimer();
      this.activeQuiz = null;
    }

    // Pro Kilit Kontrolü: Ücretsiz/Demo kullanıcılar sadece 20 soruluk Tanıtım Denemesi + kendi Yanlış/Favori havuzunu çözebilir
    if (viewId === 'quiz-active' && this.activeQuiz && !this.isProUser()) {
      const allowed = ['ucretsiz_tanitim', 'wrong-pool', 'favorites'];
      if (!allowed.includes(this.activeQuiz.filterKey || '') && !allowed.includes(this.activeQuiz.topicId || '')) {
        this.stopQuizTimer();
        this.activeQuiz = null;
        this.openProModal();
        return;
      }
    }

    // Yetki Kontrolü: Ayarlar sadece Ana Yöneticiye; Yönetici Paneli Ana Yönetici + Yardımcı Yöneticiye açık
    if (viewId === 'settings' && window.firebaseService && !window.firebaseService.isAdmin()) {
      viewId = 'dashboard';
    }
    if (viewId === 'admin-panel' && window.firebaseService && !(typeof window.firebaseService.canAccessAdminPanel === 'function' ? window.firebaseService.canAccessAdminPanel() : window.firebaseService.isAdmin())) {
      viewId = 'dashboard';
    }

    this.currentView = viewId;

    if (saveState && viewId !== 'quiz-active') {
      sessionStorage.setItem('ekys_last_view', viewId);
      try {
        if (window.location.hash.replace('#', '') !== viewId) {
          window.location.hash = viewId;
        }
      } catch (e) {}
    }

    // View görünürlüklerini ayarla
    document.querySelectorAll('.view-section').forEach(sec => {
      sec.classList.remove('active');
    });
    const targetSection = document.getElementById(`view-${viewId}`);
    if (targetSection) {
      targetSection.classList.add('active');
    }

    // Menü aktifliklerini güncelle
    document.querySelectorAll('[data-view-target]').forEach(btn => {
      if (btn.getAttribute('data-view-target') === viewId) {
        btn.classList.add('active');
      } else {
        btn.classList.remove('active');
      }
    });

    // Sayfa değiştikçe verileri tazele ve buluttan en güncel çözülen testleri çek
    if (viewId === 'dashboard' || viewId === 'stats') {
      if (window.firebaseService && typeof window.firebaseService.syncAllDataFromCloud === 'function') {
        window.firebaseService.syncAllDataFromCloud().catch(() => {});
      }
    }
    if (viewId === 'dashboard') this.renderDashboard();
    if (viewId === 'test-hub') this.renderTestHub();
    if (viewId === 'wrong-pool') this.renderWrongPoolList();
    if (viewId === 'favorites') this.renderFavoritesList();
    if (viewId === 'stats') this.renderStatsView();
    if (viewId === 'admin-panel') this.loadAdminUsersList();

    // Mobil yan menüyü otomatik kapat
    this.toggleSidebar(false);

    if (saveState) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  toggleSidebar(open = null) {
    const sidebar = document.getElementById('app-sidebar');
    const backdrop = document.getElementById('sidebar-backdrop');
    if (!sidebar) return;
    const shouldOpen = open !== null ? open : !sidebar.classList.contains('open');
    if (shouldOpen) {
      sidebar.classList.add('open');
      if (backdrop) backdrop.classList.add('active');
      document.body.style.overflow = 'hidden';
    } else {
      sidebar.classList.remove('open');
      if (backdrop) backdrop.classList.remove('active');
      document.body.style.overflow = '';
    }
  }

  // --- GERİ SAYIM SAYACI ---
  startExamCountdown() {
    const target = new Date('2027-02-21T10:15:00').getTime();

    const update = () => {
      const now = new Date().getTime();
      const diff = target - now;

      if (diff <= 0) {
        const cd = document.getElementById('countdown-display');
        if (cd) cd.innerHTML = '<span style="color:#ef4444; font-weight:800;">🎯 2027 EKYS Günü Geldi! Başarılar!</span>';
        return;
      }

      const days = Math.floor(diff / (1000 * 60 * 60 * 24));
      const hours = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
      const mins = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
      const secs = Math.floor((diff % (1000 * 60)) / 1000);

      const elDays = document.getElementById('cd-days');
      const elHours = document.getElementById('cd-hours');
      const elMins = document.getElementById('cd-mins');
      const elSecs = document.getElementById('cd-secs');

      if (elDays) elDays.textContent = days;
      if (elHours) elHours.textContent = hours < 10 ? '0' + hours : hours;
      if (elMins) elMins.textContent = mins < 10 ? '0' + mins : mins;
      if (elSecs) elSecs.textContent = secs < 10 ? '0' + secs : secs;
    };

    update();
    this.countdownInterval = setInterval(update, 1000);
  }

  // --- YARDIMCI: Her Farklı Test İçin En Yüksek Doğru Sayısına (En İyi Skora) Sahip Denemeyi Getir ---
  getUniqueTestBestAttempts(history) {
    if (!history || !Array.isArray(history)) return [];
    const testMap = new Map();

    history.forEach(h => {
      // Bir testi benzersiz tanımlayan anahtar: topicId veya temizlenmiş title
      const key = (h.topicId && h.topicId !== 'all') 
        ? h.topicId 
        : (h.title || '').replace(/^[^\w\s\dçğıöşüÇĞİÖŞÜ]+/, '').trim().toLowerCase();

      if (!key) return;

      const currentCorrect = Number(h.correctCount) || 0;
      const currentScore = Number(h.score) || 0;

      if (!testMap.has(key)) {
        testMap.set(key, h);
      } else {
        const existing = testMap.get(key);
        const existingCorrect = Number(existing.correctCount) || 0;
        const existingScore = Number(existing.score) || 0;

        // En yüksek doğru sayısı (eşitlikte en yüksek puan)
        if (currentCorrect > existingCorrect || (currentCorrect === existingCorrect && currentScore > existingScore)) {
          testMap.set(key, h);
        }
      }
    });

    return Array.from(testMap.values());
  }

  // --- MERKEZİ İSTATİSTİK HESAPLAMA MOTORU (Dashboard ve Başarı Analizi Senkron) ---
  getOverallPerformanceMetrics() {
    const history = window.storageService ? window.storageService.getQuizHistory() : [];
    const isSoruKampi = String(categoryKey || '').includes('soru-kampi');
    const allQuestions = window.storageService ? window.storageService.getQuestions() : [];
    const totalPoolCount = allQuestions.length || 2156;
    const testHubCards = this.getTestHubCardsDefinition();

    let totalAllTests = 0;
    let distinctSolvedAllTests = 0;
    let totalQuestionsAnswered = 0;
    let totalCorrectAnswers = 0;
    let totalWrongAnswers = 0;

    const cardsData = testHubCards.map(card => {
      const totalPool = this.getCardTotalPool(card.id);
      const catTests = this.getAllTestItemsForCategory(card.id);
      const totalTests = catTests.length > 0 ? catTests.length : (card.id === 'cikmis' ? 8 : card.id === 'denemeler' ? 6 : 10);

      let distinctSolvedTests = 0;
      let solvedCount = 0;
      let correctCount = 0;
      let wrongCount = 0;

      if (catTests.length > 0) {
        catTests.forEach(testItem => {
          const itemHistory = history.filter(h => this.isHistoryMatchForTest(h, testItem));

          if (itemHistory.length > 0) {
            distinctSolvedTests++;
            let best = itemHistory[0];
            itemHistory.forEach(h => {
              if ((h.correctCount || 0) > (best.correctCount || 0)) best = h;
            });
            const qList = this.getQuestionsForFilter(testItem.filterKey);
            const qCount = qList.length > 0 ? qList.length : (best.totalQuestions || 15);
            solvedCount += qCount;
            correctCount += (best.correctCount || 0);
            wrongCount += (best.wrongCount || 0);
          }
        });
      } else {
        const matchingHistory = history.filter(h => card.match(h));
        const cardBestAttempts = this.getUniqueTestBestAttempts(matchingHistory);
        distinctSolvedTests = Math.min(matchingHistory.length, totalTests);
        cardBestAttempts.forEach(h => {
          const qCount = ((h.correctCount || 0) + (h.wrongCount || 0)) || h.totalQuestions || 0;
          solvedCount += qCount;
          correctCount += (h.correctCount || 0);
          wrongCount += (h.wrongCount || 0);
        });
      }

      solvedCount = Math.min(solvedCount, totalPool);
      const testSolveRate = totalTests > 0 ? Math.min(100, Math.round((distinctSolvedTests / totalTests) * 100)) : 0;
      const solveRate = totalPool > 0 ? Math.min(100, Math.round((solvedCount / totalPool) * 100)) : 0;

      totalAllTests += totalTests;
      distinctSolvedAllTests += distinctSolvedTests;
      totalQuestionsAnswered += solvedCount;
      totalCorrectAnswers += correctCount;
      totalWrongAnswers += wrongCount;

      return {
        card,
        totalPool,
        totalTests,
        distinctSolvedTests,
        solvedCount,
        testSolveRate,
        solveRate
      };
    });

    totalQuestionsAnswered = Math.min(totalQuestionsAnswered, totalPoolCount);
    const answeredTotal = (totalCorrectAnswers + totalWrongAnswers);
    const overallAccuracy = answeredTotal > 0 ? Math.round((totalCorrectAnswers / answeredTotal) * 100) : 0;

    return {
      totalPoolCount,
      totalQuestionsAnswered,
      totalCorrectAnswers,
      totalWrongAnswers,
      answeredTotal,
      overallAccuracy,
      totalAllTests,
      distinctSolvedAllTests,
      cardsData,
      testHubCards
    };
  }

  // --- DASHBOARD (GENEL BAKIŞ) ---
  renderDashboard() {
    const wrongPool = window.storageService ? window.storageService.getWrongPool() : [];
    const favs = window.storageService ? window.storageService.getFavorites() : [];
    const history = window.storageService ? window.storageService.getQuizHistory() : [];
    const isSoruKampi = String(categoryKey || '').includes('soru-kampi');

    // Tüm ekranlarla birebir uyumlu merkezi performans verileri
    const metrics = this.getOverallPerformanceMetrics();
    const totalQuestionsInPool = metrics.totalPoolCount;
    const totalSolved = metrics.totalQuestionsAnswered;
    const successRate = metrics.overallAccuracy;
    const totalCorrect = metrics.totalCorrectAnswers;
    const totalWrong = metrics.totalWrongAnswers;

    const elTotalQ = document.getElementById('stat-total-questions');
    const elTotalSolved = document.getElementById('stat-total-solved');
    const elSuccessRate = document.getElementById('stat-success-rate');
    const elWrongCount = document.getElementById('stat-wrong-count');
    const badgeWrong = document.getElementById('badge-wrong-count');
    const badgeFav = document.getElementById('badge-fav-count');

    if (elTotalQ) elTotalQ.textContent = totalQuestionsInPool.toLocaleString('tr-TR');
    if (elTotalSolved) elTotalSolved.textContent = totalSolved.toLocaleString('tr-TR');
    if (elSuccessRate) {
      if (metrics.answeredTotal > 0) {
        elSuccessRate.innerHTML = `%${successRate} <span style="font-size: 0.76rem; font-weight: 600; color: #94a3b8; display: block; margin-top: 3px;">${totalCorrect.toLocaleString('tr-TR')} D • ${totalWrong.toLocaleString('tr-TR')} Y</span>`;
      } else {
        elSuccessRate.innerHTML = `%0 <span style="font-size: 0.76rem; font-weight: 600; color: #94a3b8; display: block; margin-top: 3px;">Henüz Soru Çözülmedi</span>`;
      }
    }
    if (elWrongCount) elWrongCount.textContent = wrongPool.length.toLocaleString('tr-TR');

    if (badgeWrong) {
      badgeWrong.textContent = wrongPool.length;
      badgeWrong.style.display = wrongPool.length > 0 ? 'inline-block' : 'none';
    }
    if (badgeFav) {
      badgeFav.textContent = favs.length;
      badgeFav.style.display = favs.length > 0 ? 'inline-block' : 'none';
    }

    // Son çözülen testler
    const recentEl = document.getElementById('dashboard-recent-quizzes');
    if (recentEl) {
      if (history.length === 0) {
        recentEl.innerHTML = `
          <div class="card" style="text-align: center; color: var(--text-secondary); padding: 24px;">
            Henüz çözülen bir test bulunmuyor. Test Merkezinden hemen bir deneme veya soru seti başlatabilirsiniz.
          </div>
        `;
      } else {
        recentEl.innerHTML = `
          <div class="grid-cards">
            ${history.slice(0, 3).map(h => {
              const isScored = this.isScoreApplicable(h);
              const pct = h.totalQuestions > 0 ? Math.round((h.correctCount / h.totalQuestions) * 100) : 0;
              return `
              <div class="card">
                <div style="font-weight: 700; font-size: 1rem; margin-bottom: 6px;">${h.title}</div>
                <div style="font-size: 0.8rem; color: var(--text-secondary); margin-bottom: 12px;">${new Date(h.date).toLocaleDateString('tr-TR')}</div>
                <div style="display: flex; gap: 8px; font-size: 0.85rem; flex-wrap: wrap;">
                  <span class="badge" style="background: rgba(16, 185, 129, 0.2); color: #34d399;">✅ ${h.correctCount} D</span>
                  <span class="badge" style="background: rgba(239, 68, 68, 0.2); color: #f87171;">❌ ${h.wrongCount} Y</span>
                  ${isScored ? `
                    <span class="badge" style="background: rgba(99, 102, 241, 0.2); color: #a5b4fc;">🎯 ${parseFloat(h.score !== undefined ? h.score : (h.netScore || 0)).toFixed(2)} Puan</span>
                  ` : `
                    <span class="badge" style="background: rgba(245, 158, 11, 0.2); color: #fbbf24;">📊 %${pct} Başarı</span>
                  `}
                </div>
              </div>
            `;}).join('')}
          </div>
        `;
      }
    }
  }

  // --- SINAV & TEST MERKEZİ ---
  filterTestHub(category) {
    this.currentCategoryFilter = category;
    document.querySelectorAll('.filter-btn').forEach(btn => {
      if (btn.getAttribute('data-category') === category) {
        btn.classList.add('active');
      } else {
        btn.classList.remove('active');
      }
    });
    this.renderTestHub();
  }

  filterTestHubCategory(cat) {
    this.navigateTo('test-hub');
    this.filterTestHub(cat);
  }

  renderTestHub() {
    const grid = document.getElementById('topics-grid');
    if (!grid) return;

    const topics = window.storageService.getTopics();
    const allQuestions = window.storageService.getQuestions();

    let filtered = topics;
    if (this.currentCategoryFilter !== 'all') {
      filtered = topics.filter(t => t.category && t.category.toLowerCase().includes(this.currentCategoryFilter.toLowerCase()));
    }

    if (filtered.length === 0) {
      grid.innerHTML = `<div class="card" style="grid-column: 1/-1; text-align: center; color: var(--text-secondary);">Bu kategoride henüz test bulunmuyor.</div>`;
      return;
    }

    grid.innerHTML = filtered.map(t => {
      const qCount = allQuestions.filter(q => q.topicId === t.id).length;
      return `
        <div class="card">
          <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 10px;">
            <span style="font-size: 28px;">${t.icon || '📖'}</span>
            <span class="badge" style="background: rgba(99, 102, 241, 0.18); color: #a5b4fc; padding: 3px 8px; border-radius: 99px; font-size: 0.75rem; font-weight: 700;">
              ${qCount} Soru
            </span>
          </div>
          <h3 style="font-size: 1.05rem; font-weight: 700; margin-bottom: 4px;">${t.name}</h3>
          <p style="font-size: 0.8rem; color: var(--text-secondary); margin-bottom: 16px;">${t.category || 'Mevzuat'}</p>
          <div style="display: flex; gap: 8px;">
            <button class="btn btn-primary btn-sm btn-block" onclick="app.startTopicQuiz('${t.id}', 'practice')">
              🎯 Pratik Çöz
            </button>
            <button class="btn btn-secondary btn-sm btn-block" onclick="app.startTopicQuiz('${t.id}', 'exam')">
              ⏱️ Süreli Sınav
            </button>
          </div>
        </div>
      `;
    }).join('');
  }

  // --- ALT KONU SEÇİM VE QUIZ MOTORU ---
  getSubTopicData() {
    return {
      'genel-kultur': {
        title: '🌍 Genel Kültür Alt Konu Testleri (Soru 6-16)',
        desc: 'Coğrafya, Temel Yurttaşlık ve Güncel Olaylar arasından test seçin:',
        items: [
          {
            id: 'cografya',
            name: 'Coğrafya Testleri & Konu Havuzu',
            icon: '🗺️',
            desc: 'Konu Konu Ayrılmış Testler (Tarım, Maden, Yer Şekilleri vb.), Video Tarama, Çıkmış Sorular.',
            filterKey: 'cografya',
            targetSubtopic: 'cografya-subtopics',
            badge: '35+ Test & 620+ Soru 🌟'
          },
          {
            id: 'yurttaslik',
            name: 'Temel Yurttaşlık Bilgisi',
            icon: '🏛️',
            desc: 'Temel Hukuk, Anayasa Esasları, Devlet Yapısı ve Çıkmış Yurttaşlık Soruları.',
            filterKey: 'yurttaslik',
            targetSubtopic: 'yurttaslik-subtopics',
            badge: '2019-2026 Çıkmış Sınavlar'
          },
          {
            id: 'guncel',
            name: 'Güncel / Kültürel Olaylar',
            icon: '🌐',
            desc: 'Türkiye ve Dünya ile İlgili Kültürel, Bilimsel ve Güncel Sosyoekonomik Gelişmeler.',
            filterKey: 'guncel',
            targetSubtopic: 'guncel-subtopics',
            badge: '2019-2026 Çıkmış Sınavlar'
          }
        ]
      },
      'inkilap': {
        title: '🇹🇷 Tarih, Atatürk İlkeleri ve İnkılap Tarihi',
        desc: 'Çalışmak istediğiniz alt bölümü seçin:',
        items: [
          {
            id: 'genel_tarih_folder',
            name: '📜 Genel Tarih',
            icon: '📜',
            desc: 'İslamiyet Öncesi Türk Tarihi, Türk-İslam, Anadolu Selçuklu ve Osmanlı Kültür & Medeniyeti testleri (24 Test).',
            filterKey: 'genel_tarih_all',
            targetSubtopic: 'genel-tarih-subtopics',
            badge: '24 Test'
          },
          {
            id: 'inkilap_tarihi_folder',
            name: '🇹🇷 İnkılap Tarihi ve Atatürkçülük',
            icon: '🇹🇷',
            desc: 'Mustafa Kemal\'in Hayatı, Fikir Dünyası, II. Meşrutiyet, Trablusgarp ve Balkan Savaşları mini testleri (Test 1.1–1.5).',
            filterKey: 'inkilap_tarihi_all',
            targetSubtopic: 'inkilap-subtopics',
            badge: '🔥 8 Test • 124 Soru'
          },
          {
            id: 'tarih_cikmis_folder',
            name: '🏆 Çıkmış Tarih & İnkılap Soruları',
            icon: '🏆',
            desc: '2019–2026 yılları arasında MEB EKYS sınavlarında çıkmış resmî Genel Tarih ve İnkılap Tarihi soruları (8 Test).',
            filterKey: 'tarih_cikmis_all',
            targetSubtopic: 'tarih-cikmis-subtopics',
            badge: '2019–2026 • 8 Test'
          }
        ]
      },
      'genel-tarih-subtopics': {
        parentKey: 'inkilap',
        title: '📜 Genel Tarih Testleri',
        desc: 'İslamiyet Öncesi, Türk-İslam ve Osmanlı Kültür & Medeniyeti video tarama ve karma deneme testleri:',
        items: [
          {
            id: 'tarih1_direct',
            name: '📜 Genel Tarih Video Tarama Testi 1',
            icon: '📜',
            desc: 'İslamiyet Öncesi Türk Tarihi, İlk Türk Devletleri Kültür ve Medeniyeti (19 Soru).',
            filterKey: 'tarih1',
            badge: '19 Soru Video Test'
          },
          {
            id: 'tarih2_direct',
            name: '📜 Genel Tarih Video Tarama Testi 2',
            icon: '📜',
            desc: 'Türk-İslam Devletleri, Büyük Selçuklu, Anadolu Selçuklu ve Osmanlı Tarihi (20 Soru).',
            filterKey: 'tarih2',
            badge: '20 Soru Video Test'
          },
          {
            id: 'tarih3_direct',
            name: '📜 Genel Tarih Video Tarama Testi 3',
            icon: '📜',
            desc: 'İlk Türk Devletleri Kültür, Medeniyet, Töre, Hukuk ve Dini İnançlar (18 Soru).',
            filterKey: 'tarih3',
            badge: '18 Soru Video Test'
          },
          {
            id: 'tarih4_1_direct',
            name: '📜 Tarih 4: Bölüm 1 (İslamiyet Öncesi Teşkilatlanma)',
            icon: '📜',
            desc: 'İlk Türk Devletleri Teşkilatlanma, Boylar Birliği, Toplum ve İdare Geleneği (20 Soru).',
            filterKey: 'tarih4_1',
            badge: '20 Soru Video Test'
          },
          {
            id: 'tarih4_2_direct',
            name: '🏛️ Tarih 4: Bölüm 2 (Türk-İslam Saray & Divan)',
            icon: '🏛️',
            desc: 'Hükümdarlık Alametleri, Saray Teşkilatı, Görevliler ve Divan-ı Saltanat (14 Soru).',
            filterKey: 'tarih4_2',
            badge: '14 Soru Video Test'
          },
          {
            id: 'tarih4_3_direct',
            name: '⚔️ Tarih 4: Bölüm 3 (Taşra, İkta, Ordu & Hukuk)',
            icon: '⚔️',
            desc: 'Taşra Görevlileri, İkta Sistemi, Hassa/Gulam Ordusu ve Şer\'i-Örfi Hukuk (13 Soru).',
            filterKey: 'tarih4_3',
            badge: '13 Soru Video Test'
          },
          {
            id: 'tarih5_direct',
            name: '📜 Genel Tarih Video Tarama Testi 5',
            icon: '📜',
            desc: 'İlk Türk Devletleri Kültür, Medeniyet, Sanat, Yazıtlar ve Destanlar (20 Soru).',
            filterKey: 'tarih5',
            badge: '20 Soru Video Test'
          },
          {
            id: 'tarih6_direct',
            name: '📜 Genel Tarih Video Tarama Testi 6',
            icon: '📜',
            desc: 'İlk Türk-İslam Devletleri Teşkilatı, Gulam Sistemi, Hukuk ve Saray (15 Soru).',
            filterKey: 'tarih6',
            badge: '15 Soru Video Test'
          },
          {
            id: 'tarih7_direct',
            name: '📜 Genel Tarih Video Tarama Testi 7',
            icon: '📜',
            desc: 'Türk-İslam Tarihi, İlk Türk-İslam Devletleri, Hükümdarlık Alametleri ve Divanlar (20 Soru).',
            filterKey: 'tarih7',
            badge: '20 Soru Video Test'
          },
          {
            id: 'tarih8_direct',
            name: '📜 Genel Tarih Video Tarama Testi 8',
            icon: '📜',
            desc: 'Türk-İslam Kültürü, Saray Teşkilatı, İkta ve Ordu Yapısı, 2027 MEB Müfredatı (20 Soru).',
            filterKey: 'tarih8',
            badge: '20 Soru Video Test'
          },
          {
            id: 'tarih9_1_direct',
            name: '📜 Tarih 9: Bölüm 1 (Bilim, Edebiyat & İlk Eserler)',
            icon: '📜',
            desc: 'Türk-İslam Bilim İnsanları, Kutadgu Bilig, Divan-ı Lügati\'t-Türk ve Kültür (12 Soru).',
            filterKey: 'tarih9_1',
            badge: '12 Soru Video Test'
          },
          {
            id: 'tarih9_2_direct',
            name: '📜 Tarih 9: Bölüm 2 (Türkiye Selçukluları & Ahilik)',
            icon: '📜',
            desc: 'Anadolu Selçukluları Teşkilatı, Beylikler, Ahilik, Ticaret ve Mimari (12 Soru).',
            filterKey: 'tarih9_2',
            badge: '12 Soru Video Test'
          },
          {
            id: 'tarih10_direct',
            name: '📜 Genel Tarih Test 10: Türkiye Tarihi',
            icon: '📜',
            desc: 'Anadolu Selçuklu Devleti, I. Beylikler Dönemi, İmar Faaliyetleri ve Medreseler (19 Soru).',
            filterKey: 'tarih10',
            badge: '19 Soru Video Test'
          },
          {
            id: 'tarih11_direct',
            name: '🏛️ Genel Tarih Test 11: Osmanlı Kültür ve Medeniyeti - I',
            icon: '🏛️',
            desc: 'Klasik Dönem Hukuk Sistemi, Merkez Teşkilatı, Millet Sistemi ve Hükümdarlık Alametleri (18 Soru).',
            filterKey: 'tarih11',
            badge: '18 Soru Video Test'
          },
          {
            id: 'tarih12_direct',
            name: '📜 Genel Tarih Test 12: Osmanlı Kültür ve Medeniyeti - II',
            icon: '📜',
            desc: 'Şehzadeler ve Sancak Sistemi, Padişahın Yasama/Kulluk Yetkisi, Divan Hiyerarşisi (20 Soru).',
            filterKey: 'tarih12',
            badge: '20 Soru Video Test'
          },
          {
            id: 'tarih13_direct',
            name: '🏛️ Genel Tarih Test 13: Osmanlı Kültür ve Medeniyeti - III',
            icon: '🏛️',
            desc: 'Başkent Teşkilatı, Taşra & Eyalet İdaresi, Kapıkulu Ordusu ve Hukuk Sistemi (20 Soru).',
            filterKey: 'tarih13',
            badge: '20 Soru Video Test'
          },
          {
            id: 'tarih14_1_direct',
            name: '🏛️ Genel Tarih Test 14.1 (Gökhan Hoca: Klasik Eğitim & Saray)',
            icon: '🏛️',
            desc: 'Klasik Eğitim, Medreseler, Enderun, Sıbyan Mektebi, Harem ve Askerî Eğitim (20 Soru).',
            filterKey: 'tarih14_1',
            badge: '20 Soru • Gökhan Hoca'
          },
          {
            id: 'tarih14_2_direct',
            name: '📜 Genel Tarih Test 14.2 (Gökhan Hoca: Yenileşme & Bilim)',
            icon: '📜',
            desc: 'Tanzimat Okulları, Darüşşafaka, Sanayi-i Nefise, Sabuncuoğlu, Altuncuzade ve Akşemsettin (20 Soru).',
            filterKey: 'tarih14_2',
            badge: '20 Soru • Gökhan Hoca'
          },
          {
            id: 'tarih14_3_direct',
            name: '🎨 Genel Tarih Test 14.3 (Gökhan Hoca: Bilim & Geleneksel Sanatlar)',
            icon: '🎨',
            desc: 'Hezarfen, Lagari, Kâtip Çelebi, Hat, Tezhip, Minyatür, Ebru ve Kitap Sanatları (20 Soru).',
            filterKey: 'tarih14_3',
            badge: '20 Soru • Gökhan Hoca'
          },
          {
            id: 'tarih14_4_direct',
            name: '🕌 Genel Tarih Test 14.4 (Gökhan Hoca: Mimari & Saraylar)',
            icon: '🕌',
            desc: 'Erken/Klasik/Geç Mimari, Mimar Sinan Eserleri, Saraylar, Camiler ve Külliyeler (20 Soru).',
            filterKey: 'tarih14_4',
            badge: '20 Soru • Gökhan Hoca'
          },
          {
            id: 'tarih14_5_direct',
            name: '⚖️ Genel Tarih Test 14.5 (Gökhan Hoca: Hukuk, Vakıf & Yönetim)',
            icon: '⚖️',
            desc: 'Kadılık Teşkilatı, Mahkemeler, Divan Üyeleri, Vakıf Sistemi ve Bâb-ı Âlî Teşkilatı (20 Soru).',
            filterKey: 'tarih14_5',
            badge: '20 Soru • Gökhan Hoca'
          },
          {
            id: 'tarih15_direct',
            name: '🚩 Genel Tarih Test 15 (Gökhan Hoca: Genel Tarih 2. Deneme)',
            icon: '🚩',
            desc: 'İslamiyet Öncesi Türk Tarihi, Türk-İslam Bilim İnsanları ve Osmanlı Kültür & Medeniyeti Karma Deneme (20 Soru).',
            filterKey: 'tarih15',
            badge: '20 Soru • 2. Deneme'
          },
          {
            id: 'tarih16_direct',
            name: '🚩 Genel Tarih Test 16 (Gökhan Hoca: Genel Tarih 1. Deneme)',
            icon: '🚩',
            desc: 'İslam Öncesi Türk Tarihi, Türk-İslam ve Selçuklu Teşkilat & Kültürü Karma Deneme (20 Soru).',
            filterKey: 'tarih16',
            badge: '20 Soru • 1. Deneme'
          },
          {
            id: 'tarih17_direct',
            name: '🚩 Genel Tarih Test 17 (Gökhan Hoca: Genel Tarih 3. Deneme)',
            icon: '🚩',
            desc: 'İslamiyet Öncesi, Türk-İslam, Selçuklu ve Osmanlı Siyasi & Kültür Tarihi Karma Deneme (20 Soru • 2027 Özel).',
            filterKey: 'tarih17',
            badge: '🔥 YENİ • 20 Soru • 3. Deneme'
          }
        ]
      },
      'inkilap-soru-kampi': {
        parentKey: 'inkilap-subtopics',
        title: '🔥 Soru Kampı',
        desc: '2027 EKYS İnkılap Tarihi Soru Kampı mini testleri ve 20\'şer soruluk denemeler (8 Test • 149 Soru):',
        items: [
          {
            id: 'inkilap_sk_1_card',
            name: '🔥 Soru Kampı 1: II. Meşrutiyet, Trablusgarp ve Balkanlar',
            icon: '🔥',
            desc: 'II. Meşrutiyet, 31 Mart Olayı, Ahrar Fırkası, Trablusgarp, Balkan Savaşları ve Gizli Antlaşmalar (16 Soru).',
            filterKey: 'inkilap_sk_1',
            badge: '🔥 YENİ • 16 Soru'
          },
          {
            id: 'inkilap_sk_2_card',
            name: '🔥 Soru Kampı 2: I. Dünya Savaşı Cepheleri ve Gizli Antlaşmalar',
            icon: '🔥',
            desc: 'Çanakkale, Kut\'ül Amare, Kafkas İslam Ordusu, Hicaz-Yemen, Sykes-Picot, Balfour ve İşgaller (17 Soru).',
            filterKey: 'inkilap_sk_2',
            badge: '🔥 YENİ • 17 Soru'
          },
          {
            id: 'inkilap_sk_3_card',
            name: '🔥 Soru Kampı 3: Wilson İlkeleri, Mondros ve İlk Direniş',
            icon: '🔥',
            desc: 'Mustafa Kemal\'in Fikir Hayatı, Altın Kılıç, Mondros Ateşkesi, Hrisantos Raporu ve Dörtyol İlk Kurşun (16 Soru).',
            filterKey: 'inkilap_sk_3',
            badge: '🔥 YENİ • 16 Soru'
          },
          {
            id: 'inkilap_deneme_1_card',
            name: '🔥 Soru Kampı Deneme 1: İnkılap Tarihi Karma (20 Soru)',
            icon: '📝',
            desc: 'Atatürk İlkeleri ve İnkılap Tarihi 20 soruluk tam kapsamlı özgün deneme testi (20 Soru).',
            filterKey: 'inkilap_deneme_1',
            badge: '🔥 YENİ • 20 Soru'
          },
          {
            id: 'inkilap_deneme_2_card',
            name: '🔥 Soru Kampı Deneme 2: Millî Mücadele ve İnkılaplar (20 Soru)',
            icon: '📝',
            desc: 'Millî Mücadele, Kongreler, Cepheler, İnkılaplar ve İlkeler karma denemesi (20 Soru).',
            filterKey: 'inkilap_deneme_2',
            badge: '🔥 YENİ • 20 Soru'
          },
          {
            id: 'inkilap_deneme_3_card',
            name: '🔥 Soru Kampı Deneme 3: Kurtuluş Savaşı ve Dış Politika (20 Soru)',
            icon: '📝',
            desc: 'Atatürk Dönemi Dış Politika, Cumhuriyet İnkılapları ve Kurtuluş Savaşı karma denemesi (20 Soru).',
            filterKey: 'inkilap_deneme_3',
            badge: '🔥 YENİ • 20 Soru'
          },
          {
            id: 'inkilap_deneme_4_card',
            name: '🔥 Soru Kampı Deneme 4: İnkılap Tarihi Karma (20 Soru)',
            icon: '📝',
            desc: 'Wilson İlkeleri, Mondros, Cemiyetler, Millî Mücadele ve Cumhuriyet İnkılapları karma denemesi (20 Soru).',
            filterKey: 'inkilap_deneme_4',
            badge: '📝 20 Soru'
          },
          {
            id: 'inkilap_deneme_5_card',
            name: '🔥 Soru Kampı Deneme 5: İnkılap Tarihi Karma (20 Soru)',
            icon: '📝',
            desc: 'I. Dünya Savaşı, Cepheler, Gizli Antlaşmalar, Brest-Litovsk, Wilson ve Millî Mücadele karma denemesi (20 Soru).',
            filterKey: 'inkilap_deneme_5',
            badge: '🔥 YENİ • 20 Soru'
          }
        ]
      },
      'inkilap-subtopics': {
        parentKey: 'inkilap',
        title: '🇹🇷 İnkılap Tarihi ve Atatürkçülük',
        desc: 'Atatürk İlkeleri ve İnkılap Tarihi Soru Kampı ve konu testleri:',
        items: [
          {
            id: 'inkilap_soru_kampi_cat',
            name: '🔥 Soru Kampı',
            icon: '🔥',
            desc: '2027 EKYS İnkılap Tarihi Soru Kampı mini testleri ve 20\'şer soruluk denemeler (8 Test • 149 Soru).',
            filterKey: 'inkilap_sk_1',
            targetSubtopic: 'inkilap-soru-kampi',
            badge: '🔥 8 Test • 149 Soru'
          },
          {
            id: 'inkilap_bolum1_t1_card',
            name: '🇹🇷 İnkılap Tarihi Test 1.1: Mustafa Kemal\'in Hayatı ve Fikir Dünyası',
            icon: '🇹🇷',
            desc: 'Selanik\'ten Harp Akademisi\'ne eğitim süreci, etkilendiği düşünürler, Vatan ve Hürriyet, 31 Mart ve fikir akımları (15 Soru • Özgün 2027).',
            filterKey: 'inkilap_bolum1_t1',
            badge: '15 Soru • Özgün'
          },
          {
            id: 'inkilap_bolum1_t2_card',
            name: '🇹🇷 İnkılap Tarihi Test 1.2: Trablusgarp ve I. Balkan Savaşı',
            icon: '🇹🇷',
            desc: 'Derne-Tobruk, Uşi Antlaşması, I. Balkan Savaşı nedenleri, Bâb-ı Âli Baskını ve Londra Antlaşması (15 Soru • Özgün 2027).',
            filterKey: 'inkilap_bolum1_t2',
            badge: '15 Soru • Özgün'
          },
          {
            id: 'inkilap_bolum1_t3_card',
            name: '🇹🇷 İnkılap Tarihi Test 1.3: II. Balkan Savaşı ve Antlaşmalar',
            icon: '🇹🇷',
            desc: 'Edirne\'nin kurtuluşu, Bükreş, Atina, İstanbul (1913/1914) antlaşmaları, Sofya Ataşemiliterliği ve bloklaşma (15 Soru • Özgün 2027).',
            filterKey: 'inkilap_bolum1_t3',
            badge: '15 Soru • Özgün'
          },
          {
            id: 'inkilap_bolum1_t4_card',
            name: '🇹🇷 İnkılap Tarihi Test 1.4: Atatürk\'ün Hayatı, Eserleri ve Cepheler',
            icon: '🇹🇷',
            desc: 'Tek Adam, Nutuk, Vatandaş İçin Medenî Bilgiler, 16. Kolordu, 19. Tümen, Hatay ve Mustafa Kemal\'in cephe görevleri (15 Soru).',
            filterKey: 'inkilap_bolum1_t4',
            badge: '🔥 YENİ • 15 Soru'
          },
          {
            id: 'inkilap_bolum1_t5_card',
            name: '🇹🇷 İnkılap Tarihi Test 1.5: II. Meşrutiyet, Trablusgarp ve Balkanlar',
            icon: '🇹🇷',
            desc: 'İttihat ve Terakki, Reval, 31 Mart, Ahrar Fırkası, Trablusgarp, Balkan Savaşları ve antlaşmalar (15 Soru).',
            filterKey: 'inkilap_bolum1_t5',
            badge: '🔥 YENİ • 15 Soru'
          }
        ]
      },
      'tarih-cikmis-subtopics': {
        parentKey: 'inkilap',
        title: '🏆 Çıkmış Tarih & İnkılap Soruları (2019–2026)',
        desc: 'MEB EKYS sınavlarında çıkmış resmî Genel Tarih ve İnkılap Tarihi soruları:',
        items: [
          {
            id: 'ekys_2026_tarih_card',
            name: '📜 2026 EKYS Çıkmış Tarih & İnkılap Tarihi',
            icon: '📜',
            desc: '2026 Mart MEB EKYS sınavında çıkmış resmî Genel Tarih ve İnkılap Tarihi soruları (17 Soru).',
            filterKey: 'ekys_2026_tarih_all',
            badge: '17 Soru • 2026 Çıkmış'
          },
          {
            id: 'ekys_2025_tarih_card',
            name: '📜 2025 EKYS Çıkmış Tarih & İnkılap Tarihi',
            icon: '📜',
            desc: '2025 MEB EKYS sınavında çıkmış resmî Genel Tarih ve İnkılap Tarihi soruları (17 Soru).',
            filterKey: 'ekys_2025_tarih_all',
            badge: '17 Soru • 2025 Çıkmış'
          },
          {
            id: 'ekys_2024_tarih_card',
            name: '📜 2024 EKYS Çıkmış Tarih & İnkılap Tarihi',
            icon: '📜',
            desc: '2024 MEB EKYS sınavında çıkmış resmî Genel Tarih ve İnkılap Tarihi soruları (18 Soru).',
            filterKey: 'ekys_2024_tarih_all',
            badge: '18 Soru • 2024 Çıkmış'
          },
          {
            id: 'ekys_2023_tarih_card',
            name: '📜 2023 EKYS Çıkmış Tarih & İnkılap Tarihi',
            icon: '📜',
            desc: '2023 MEB EKYS sınavında çıkmış resmî Genel Tarih ve İnkılap Tarihi soruları (17 Soru).',
            filterKey: 'ekys_2023_tarih_all',
            badge: '17 Soru • 2023 Çıkmış'
          },
          {
            id: 'ekys_2022_tarih_card',
            name: '📜 2022 EKYS Çıkmış Tarih & İnkılap Tarihi',
            icon: '📜',
            desc: '2022 MEB EKYS sınavında çıkmış resmî Genel Tarih ve İnkılap Tarihi soruları (17 Soru).',
            filterKey: 'ekys_2022_tarih_all',
            badge: '17 Soru • 2022 Çıkmış'
          },
          {
            id: 'ekys_2021_tarih_card',
            name: '📜 2021 EKYS Çıkmış Tarih & İnkılap Tarihi',
            icon: '📜',
            desc: '2021 MEB EKYS sınavında çıkmış resmî Genel Tarih ve İnkılap Tarihi soruları (17 Soru).',
            filterKey: 'ekys_2021_tarih_all',
            badge: '17 Soru • 2021 Çıkmış'
          },
          {
            id: 'ekys_2020_tarih_card',
            name: '📜 2020 EKYS Çıkmış Tarih & İnkılap Tarihi',
            icon: '📜',
            desc: '2020 MEB EKYS sınavında çıkmış resmî Genel Tarih ve İnkılap Tarihi soruları (17 Soru).',
            filterKey: 'ekys_2020_tarih_all',
            badge: '17 Soru • 2020 Çıkmış'
          },
          {
            id: 'ekys_2019_tarih_card',
            name: '📜 2019 EKYS Çıkmış Tarih & İnkılap Tarihi',
            icon: '📜',
            desc: '2019 MEB EKYS sınavında çıkmış resmî Genel Tarih ve İnkılap Tarihi soruları (17 Soru).',
            filterKey: 'ekys_2019_tarih_all',
            badge: '17 Soru • 2019 Çıkmış'
          }
        ]
      },
      'tarih-subtopics': {
        parentKey: 'inkilap',
        title: '📜 Genel Tarih Video Tarama & Çıkmış Testleri',
        desc: 'Çözmek istediğiniz Tarih testini seçin (Konu bazlı testler veya çıkmış sorular):',
        items: [
          {
            id: 'tarih1',
            name: 'Genel Tarih Video Tarama Testi 1',
            icon: '📜',
            desc: 'İslamiyet Öncesi Türk Tarihi, İlk Türk Devletleri Kültür ve Medeniyeti.',
            filterKey: 'tarih1',
            badge: '19 Soru'
          },
          {
            id: 'tarih2',
            name: 'Genel Tarih Video Tarama Testi 2',
            icon: '⚔️',
            desc: 'İlk Türk-İslam Devletleri, Türkiye Selçukluları ve Anadolu Beylikleri.',
            filterKey: 'tarih2',
            badge: '20 Soru'
          },
          {
            id: 'tarih3',
            name: 'Genel Tarih Video Tarama Testi 3',
            icon: '📜',
            desc: 'İlk Türk Devletleri Kültür, Medeniyet, Töre, Hukuk ve Dini İnançlar.',
            filterKey: 'tarih3',
            badge: '18 Soru'
          },
          {
            id: 'tarih4_1',
            name: 'Genel Tarih 4 (Bölüm 1: İslamiyet Öncesi Teşkilatlanma)',
            icon: '📜',
            desc: 'İlk Türk Devletleri Teşkilatlanma, Boylar Birliği, Toplum ve İdare Geleneği.',
            filterKey: 'tarih4_1',
            badge: '20 Soru'
          },
          {
            id: 'tarih4_2',
            name: 'Genel Tarih 4 (Bölüm 2: Türk-İslam Saray & Divan)',
            icon: '🏛️',
            desc: 'Hükümdarlık Alametleri, Saray Teşkilatı, Görevliler ve Divan-ı Saltanat.',
            filterKey: 'tarih4_2',
            badge: '14 Soru'
          },
          {
            id: 'tarih4_3',
            name: 'Genel Tarih 4 (Bölüm 3: Taşra, İkta, Ordu & Hukuk)',
            icon: '⚔️',
            desc: 'Taşra Görevlileri, İkta Sistemi, Hassa/Gulam Ordusu ve Şer\'i-Örfi Hukuk.',
            filterKey: 'tarih4_3',
            badge: '13 Soru'
          },
          {
            id: 'tarih5',
            name: 'Genel Tarih Video Tarama Testi 5',
            icon: '📜',
            desc: 'İlk Türk Devletleri Kültür, Medeniyet, Sanat, Yazıtlar ve Destanlar.',
            filterKey: 'tarih5',
            badge: '20 Soru'
          },
          {
            id: 'tarih6',
            name: 'Genel Tarih Video Tarama Testi 6',
            icon: '📜',
            desc: 'İlk Türk-İslam Devletleri Teşkilatı, Gulam Sistemi, Hukuk ve Saray.',
            filterKey: 'tarih6',
            badge: '15 Soru'
          },
          {
            id: 'tarih7',
            name: 'Genel Tarih Video Tarama Testi 7 (Türk-İslam Tarihi)',
            icon: '📜',
            desc: 'İlk Türk-İslam Devletleri, Hükümdarlık Alametleri, Divanlar ve Savaşlar.',
            filterKey: 'tarih7',
            badge: '20 Soru'
          },
          {
            id: 'tarih8',
            name: 'Genel Tarih Video Tarama Testi 8 (Türk-İslam Kültürü)',
            icon: '📜',
            desc: 'Saray Teşkilatı, İkta ve Ordu Yapısı, Dil-Edebiyat ve 2027 MEB Müfredatı.',
            filterKey: 'tarih8',
            badge: '20 Soru'
          },
          {
            id: 'tarih9_1',
            name: 'Genel Tarih 9: Bölüm 1 (Bilim, Edebiyat & İlk Eserler)',
            icon: '📜',
            desc: 'Türk-İslam Bilim İnsanları, Kutadgu Bilig, Divan-ı Lügati\'t-Türk ve Kültür.',
            filterKey: 'tarih9_1',
            badge: '12 Soru'
          },
          {
            id: 'tarih9_2',
            name: 'Genel Tarih 9: Bölüm 2 (Türkiye Selçukluları & Ahilik)',
            icon: '📜',
            desc: 'Anadolu Selçuklu Devleti, Beylikler Dönemi, Ahilik, Ticaret ve Mimari.',
            filterKey: 'tarih9_2',
            badge: '12 Soru'
          },
          {
            id: 'tarih10',
            name: 'Genel Tarih Test 10: Türkiye Tarihi (Anadolu Selçukluları & Beylikler)',
            icon: '📜',
            desc: 'Anadolu Selçuklu Devleti, I. Beylikler Dönemi, İmar Faaliyetleri, Medreseler ve Sosyal Yapı.',
            filterKey: 'tarih10',
            badge: '19 Soru'
          },
          {
            id: 'tarih11',
            name: 'Genel Tarih Test 11: Osmanlı Kültür ve Medeniyeti - I (Merkez Teşkilatı & Hukuk)',
            icon: '🏛️',
            desc: 'Klasik Dönem Hukuk Sistemi, Merkez Teşkilatı, Millet Sistemi ve Hükümdarlık Alametleri.',
            filterKey: 'tarih11',
            badge: '18 Soru'
          },
          {
            id: 'tarih12',
            name: 'Genel Tarih Test 12: Osmanlı Kültür ve Medeniyeti - II (Saray, Divan & İdari Hiyerarşi)',
            icon: '📜',
            desc: 'Şehzadeler ve Sancak Sistemi, Padişahın Yasama/Kulluk Yetkisi, Divan Hiyerarşisi ve Taşra Teşkilatı.',
            filterKey: 'tarih12',
            badge: '20 Soru'
          },
          {
            id: 'tarih13',
            name: 'Genel Tarih Test 13: Osmanlı Kültür ve Medeniyeti - III (Başkent, Taşra, Ordu, Hukuk)',
            icon: '🏛️',
            desc: 'Başkent Teşkilatı, 1871 Vilayet Nizamnamesi, Salyaneli/İmtiyazlı Eyaletler, Altı Bölük Halkı ve Hukuk.',
            filterKey: 'tarih13',
            badge: '20 Soru'
          },
          {
            id: 'tarih15',
            name: 'Genel Tarih Test 15: Genel Tarih 2. Deneme (Gökhan Hoca Karma Deneme)',
            icon: '🚩',
            desc: 'İslamiyet Öncesi Türk Tarihi, Türk-İslam Bilim İnsanları ve Osmanlı Kültür & Medeniyeti Karma Deneme (20 Soru).',
            filterKey: 'tarih15',
            badge: '20 Soru'
          },
          {
            id: 'tarih16',
            name: 'Genel Tarih Test 16: Genel Tarih 1. Deneme (Gökhan Hoca Karma Deneme)',
            icon: '🚩',
            desc: 'İslam Öncesi Türk Tarihi, Türk-İslam ve Selçuklu Teşkilat & Kültürü Karma Deneme (20 Soru).',
            filterKey: 'tarih16',
            badge: '20 Soru'
          },
          {
            id: 'tarih17',
            name: 'Genel Tarih Test 17: Genel Tarih 3. Deneme (Gökhan Hoca Karma Deneme)',
            icon: '🚩',
            desc: 'İslamiyet Öncesi, Türk-İslam, Selçuklu ve Osmanlı Siyasi & Kültür Tarihi Karma Deneme (20 Soru • 2027 Özel).',
            filterKey: 'tarih17',
            badge: '🔥 YENİ • 20 Soru'
          },
          {
            id: 'ekys_2026_tarih',
            name: '2026 EKYS Tarih Çıkmış Soruları',
            icon: '📜',
            desc: '2026 Mart MEB EKYS sınavında çıkmış resmî Genel Tarih soruları (Soru 1-6).',
            filterKey: 'ekys_2026_tarih',
            badge: '2026 Çıkmış'
          },
          {
            id: 'ekys_2025_tarih',
            name: '2025 EKYS Tarih Çıkmış Soruları',
            icon: '📜',
            desc: '2025 MEB EKYS sınavında çıkmış resmî Genel Tarih soruları (Soru 1-5).',
            filterKey: 'ekys_2025_tarih',
            badge: '2025 Çıkmış'
          },
          {
            id: 'ekys_2024_tarih',
            name: '2024 EKYS Tarih Çıkmış Soruları',
            icon: '📜',
            desc: '2024 MEB EKYS sınavında çıkmış resmî Genel Tarih soruları (Soru 1-6).',
            filterKey: 'ekys_2024_tarih',
            badge: '2024 Çıkmış'
          },
          {
            id: 'ekys_2023_tarih',
            name: '2023 EKYS Tarih Çıkmış Soruları',
            icon: '📜',
            desc: '2023 MEB EKYS sınavında çıkmış resmî Genel Tarih soruları (Soru 1-5).',
            filterKey: 'ekys_2023_tarih',
            badge: '2023 Çıkmış'
          },
          {
            id: 'ekys_2022_tarih',
            name: '2022 EKYS Tarih Çıkmış Soruları',
            icon: '📜',
            desc: '2022 MEB EKYS sınavında çıkmış resmî Genel Tarih soruları (Soru 1-6).',
            filterKey: 'ekys_2022_tarih',
            badge: '2022 Çıkmış'
          },
          {
            id: 'ekys_2021_tarih',
            name: '2021 EKYS Tarih Çıkmış Soruları',
            icon: '📜',
            desc: '2021 MEB EKYS sınavında çıkmış resmî Genel Tarih soruları (Soru 1-5).',
            filterKey: 'ekys_2021_tarih',
            badge: '2021 Çıkmış'
          },
          {
            id: 'ekys_2020_tarih',
            name: '2020 EKYS Tarih Çıkmış Soruları',
            icon: '📜',
            desc: '2020 MEB EKYS sınavında çıkmış Genel Tarih soruları (Soru 1-5).',
            filterKey: 'ekys_2020_tarih',
            badge: '2020 Çıkmış'
          },
          {
            id: 'ekys_2019_tarih',
            name: '2019 EKYS Tarih Çıkmış Soruları',
            icon: '📜',
            desc: '2019 MEB EKYS sınavında çıkmış Genel Tarih soruları (Soru 1-5).',
            filterKey: 'ekys_2019_tarih',
            badge: '2019 Çıkmış'
          }
        ]
      },
      'cografya-soru-kampi': {
        parentKey: 'cografya-subtopics',
        title: '🔥 Soru Kampı',
        desc: 'Türkiye Coğrafyası Soru Kampı mini testleri (4 Bölüm • Haritalı & Çözümlü):',
        items: [
          {
            id: 'cogr_test_sk_1_card',
            name: '🔥 Soru Kampı 1: Coğrafi Konum ve Yer Şekilleri (1)',
            icon: '🔥',
            desc: 'Türkiye\'nin Matematik ve Özel Konumu, Paralel-Meridyen, Yerel Saat, Gölge Boyu ve Haritalı Sorular (15 Soru • 3 Haritalı).',
            filterKey: 'cogr_test_sk_1',
            badge: '15 Soru • Soru Kampı'
          },
          {
            id: 'cogr_test_sk_2_card',
            name: '🔥 Soru Kampı 2: Türkiye İklimi ve Doğal Afetler (1)',
            icon: '🔥',
            desc: 'Türkiye\'de Sıcaklık, Basınç, Rüzgârlar, Yağış Dağılışı, İklim Tipleri, Bitki Örtüsü ve Doğal Afetler (15 Soru • 7 Haritalı).',
            filterKey: 'cogr_test_sk_2',
            badge: '🔥 YENİ • 15 Soru'
          },
          {
            id: 'cogr_test_sk_3_card',
            name: '🔥 Soru Kampı 3: Nüfus, Göç ve Yerleşme (1)',
            icon: '🔥',
            desc: 'Türkiye Nüfus Artış Hızı, Nüfus Piramidi, Mevsimlik & Kalıcı Göç, Yerleşme Tipleri ve Harita/Grafik Soruları (15 Soru • 5 Görselli).',
            filterKey: 'cogr_test_sk_3',
            badge: '🔥 YENİ • 15 Soru'
          },
          {
            id: 'cogr_test_sk_4_card',
            name: '🔥 Soru Kampı 4: Türkiye Ekonomik Coğrafyası (1)',
            icon: '🔥',
            desc: 'Tarım Ürünleri, Hayvancılık, Madenler, Enerji Kaynakları, Sanayi ve Ulaşım Haritalı Sorular (15 Soru • 5 Haritalı).',
            filterKey: 'cogr_test_sk_4',
            badge: '15 Soru • Soru Kampı'
          },
          {
            id: 'cogr_test_sk_5_card',
            name: '🔥 Soru Kampı 5: Coğrafi Konum ve Yer Şekilleri (2)',
            icon: '🔥',
            desc: 'Dağlar, Ovalar, Platolar, Akarsular, Kıyı Tipleri ve Yer Şekilleri Haritalı Sorular (15 Soru • 6 Haritalı).',
            filterKey: 'cogr_test_sk_5',
            badge: '15 Soru • Soru Kampı'
          },
          {
            id: 'cogr_test_sk_6_card',
            name: '🔥 Soru Kampı 6: Türkiye İklimi ve Doğal Afetler (2)',
            icon: '🔥',
            desc: 'Rüzgâr Frekans Gülü, Yağış Oluşum Tipleri, Bitki Örtüsü, Ormanlar ve İklim Grafikleri (15 Soru • 7 Görselli).',
            filterKey: 'cogr_test_sk_6',
            badge: '15 Soru • Soru Kampı'
          },
          {
            id: 'cogr_test_sk_7_card',
            name: '🔥 Soru Kampı 7: Nüfus, Göç ve Yerleşme (2)',
            icon: '🔥',
            desc: 'Kır-Kent Yerleşmeleri, Köy Altı Yerleşmeler, Nüfus Yoğunluğu ve Göç Haritalı Sorular (15 Soru • 3 Haritalı).',
            filterKey: 'cogr_test_sk_7',
            badge: '15 Soru • Soru Kampı'
          },
          {
            id: 'cogr_test_sk_8_card',
            name: '🔥 Soru Kampı 8: Türkiye Ekonomik Coğrafyası (2)',
            icon: '🔥',
            desc: 'Madenler, Enerji Santralleri, Sanayi Kuruluş Yerleri, Limanlar ve Turizm Haritalı Sorular (15 Soru • 5 Haritalı).',
            filterKey: 'cogr_test_sk_8',
            badge: '15 Soru • Soru Kampı'
          },
          {
            id: 'cogr_test_sk_9_card',
            name: '🔥 Soru Kampı 9: Coğrafi Konum ve Yer Şekilleri (3)',
            icon: '🔥',
            desc: 'İç ve Dış Kuvvetler, Karstik Şekiller, Göller, Akarsu Aşındırma-Biriktirme ve Haritalı Sorular (15 Soru • 5 Haritalı).',
            filterKey: 'cogr_test_sk_9',
            badge: '15 Soru • Soru Kampı'
          },
          {
            id: 'cogr_test_sk_10_card',
            name: '🔥 Soru Kampı 10: Türkiye İklimi ve Doğal Afetler (3)',
            icon: '🔥',
            desc: 'İklim Elemanları, Basınç-Rüzgârlar, Doğal Afet Dağılışı, Toprak ve Bitki Örtüsü Haritalı Sorular (15 Soru • 5 Haritalı).',
            filterKey: 'cogr_test_sk_10',
            badge: '15 Soru • Soru Kampı'
          },
          {
            id: 'cogr_test_sk_11_card',
            name: '🔥 Soru Kampı 11: Nüfus, Göç ve Yerleşme (3)',
            icon: '🔥',
            desc: 'Nüfus Politikaları, Demografik Dönüşüm, Kır-Kent Yerleşmeleri ve Göç Hareketleri (15 Soru).',
            filterKey: 'cogr_test_sk_11',
            badge: '15 Soru • Soru Kampı'
          },
          {
            id: 'cogr_test_sk_12_card',
            name: '🔥 Soru Kampı 12: Türkiye Ekonomik Coğrafyası (3)',
            icon: '🔥',
            desc: 'Tarım, Madenler, Enerji Kaynakları, Sanayi, Ulaşım ve Bölgesel Kalkınma Projeleri (15 Soru • 5 Haritalı).',
            filterKey: 'cogr_test_sk_12',
            badge: '15 Soru • Soru Kampı'
          },
          {
            id: 'cogr_test_sk_13_card',
            name: '🔥 Soru Kampı 13: Coğrafi Konum ve Yer Şekilleri (4)',
            icon: '🔥',
            desc: 'Kıyı Şekilleri, Buzullar, Volkanizma, Tektonik Yapılar ve Haritalı Yer Şekilleri Soruları (15 Soru • 3 Haritalı).',
            filterKey: 'cogr_test_sk_13',
            badge: '15 Soru • Soru Kampı'
          },
          {
            id: 'cogr_test_sk_14_card',
            name: '🔥 Soru Kampı 14: Türkiye İklimi ve Doğal Afetler (4)',
            icon: '🔥',
            desc: 'İklim Tipleri, Nem-Yağış, Erozyon, Heyelan, Çığ, Deprem ve Doğal Afet Haritalı Sorular (15 Soru • 3 Haritalı).',
            filterKey: 'cogr_test_sk_14',
            badge: '15 Soru • Soru Kampı'
          },
          {
            id: 'cogr_test_sk_15_card',
            name: '🔥 Soru Kampı 15: Nüfus, Göç ve Yerleşme (4)',
            icon: '🔥',
            desc: 'Nüfus Dağılışı, Göç Nedenleri, Yerleşme Dokuları ve Haritalı Demografi Soruları (15 Soru • 5 Haritalı).',
            filterKey: 'cogr_test_sk_15',
            badge: '15 Soru • Soru Kampı'
          },
          {
            id: 'cogr_test_sk_16_card',
            name: '🔥 Soru Kampı 16: Türkiye Ekonomik Coğrafyası (4)',
            icon: '🔥',
            desc: 'Tarım-Hayvancılık, Maden-Enerji, Ticaret, Turizm ve Haritalı Ekonomik Coğrafya Soruları (15 Soru • 5 Haritalı).',
            filterKey: 'cogr_test_sk_16',
            badge: '15 Soru • Soru Kampı'
          },
          {
            id: 'cogr_test_sk_17_card',
            name: '🔥 Soru Kampı 17: Coğrafi Konum ve Yer Şekilleri (5)',
            icon: '🔥',
            desc: 'Türkiye\'nin Haritalı Yer Şekilleri, Dağ-Ova-Plato, Kıyı ve Jeomorfoloji Final Testi (15 Soru • 10 Haritalı).',
            filterKey: 'cogr_test_sk_17',
            badge: '🔥 YENİ • 15 Soru'
          },
          {
            id: 'cogr_test_sk_18_card',
            name: '🔥 Soru Kampı 18: Türkiye İklimi ve Doğal Afetler (5)',
            icon: '🔥',
            desc: 'Nem, Yerel Rüzgârlar, Rüzgâr Frekans Gülü, İklim Grafikleri ve Yağış Dağılışı Final Testi (15 Soru • 6 Görselli).',
            filterKey: 'cogr_test_sk_18',
            badge: '🔥 YENİ • 15 Soru'
          },
          {
            id: 'cogr_test_sk_19_card',
            name: '🔥 Soru Kampı 19: Nüfus, Göç ve Yerleşme (5)',
            icon: '🔥',
            desc: 'Göç Doğrultuları, Seyrek Nüfuslu Alanlar, Yerleşme Tipleri ve Demografi Final Testi (15 Soru • 2 Haritalı).',
            filterKey: 'cogr_test_sk_19',
            badge: '🔥 YENİ • 15 Soru'
          },
          {
            id: 'cogr_test_sk_20_card',
            name: '🔥 Soru Kampı 20: Türkiye Ekonomik Coğrafyası (5)',
            icon: '🔥',
            desc: 'Enerji Santralleri, Madenler, Sanayi, Ulaşım ve Bölgesel Projeler Final Testi (15 Soru • 4 Haritalı).',
            filterKey: 'cogr_test_sk_20',
            badge: '🔥 YENİ • 15 Soru'
          }
        ]
      },
      'cografya-subtopics': {
        parentKey: 'genel-kultur',
        title: '🗺️ Coğrafya Konu Testleri & Çıkmış Sorular',
        desc: 'Çözmek istediğiniz Coğrafya ana konusunu seçin (Her konunun altında bağımsız testler yer alır):',
        items: [
          {
            id: 'cogr_soru_kampi_cat',
            name: '🔥 Soru Kampı',
            icon: '🔥',
            desc: 'KPSS / AGS / EKYS Türkiye Coğrafyası Soru Kampı mini testleri (20 Test • 300 Soru • TAMAMLANDI).',
            filterKey: 'cogr_test_sk_1',
            targetSubtopic: 'cografya-soru-kampi',
            badge: '🔥 20 Test • 300 Soru'
          },
          {
            id: 'cogr_ekonomi_cat',
            name: '🌾 Ekonomik Coğrafya Testleri',
            icon: '🌾',
            desc: 'Tarım, Hayvancılık, Madenler, Enerji Kaynakları, Sanayi, Ulaşım ve Turizm Testleri.',
            filterKey: 'cogr_ekonomi',
            targetSubtopic: 'cogr-ekonomi-subtopics',
            badge: '6 Test (116 Soru)'
          },
          {
            id: 'cogr_yer_cat',
            name: '🏔️ Yer Şekilleri, Akarsular & Dış Kuvvetler',
            icon: '🏔️',
            desc: 'Dağlar, Ovalar, Platolar, Göller, Akarsular ve Dış Kuvvetler Testleri.',
            filterKey: 'cogr_yer',
            targetSubtopic: 'cogr-yer-subtopics',
            badge: '11 Test (198 Soru)'
          },
          {
            id: 'cogr_iklim_cat',
            name: '🌦️ Türkiye\'nin İklimi & Bitki Örtüsü',
            icon: '🌦️',
            desc: 'Sıcaklık, Basınç, Rüzgârlar, Yağış Tipleri ve Doğal Bitki Örtüsü Testleri.',
            filterKey: 'cogr_iklim',
            targetSubtopic: 'cogr-iklim-subtopics',
            badge: '3 Test (54 Soru)'
          },
          {
            id: 'cogr_toprak_afet_cat',
            name: '🌋 Toprak Tipleri & Doğal Afetler',
            icon: '🌋',
            desc: 'Toprak Çeşitleri, Deprem, Heyelan, Erozyon ve Çıkmış Afet Soruları.',
            filterKey: 'cogr_toprak_afet',
            targetSubtopic: 'cogr-toprak-afet-subtopics',
            badge: '3 Test (54 Soru)'
          },
          {
            id: 'cogr_nufus_cat',
            name: '👥 Nüfus, Yerleşme ve Göç',
            icon: '👥',
            desc: 'Nüfus Dağılışı, Piramitler, Kır-Kent Yerleşmeleri ve Göç Hareketleri.',
            filterKey: 'cogr_nufus',
            targetSubtopic: 'cogr-nufus-subtopics',
            badge: '3 Test (54 Soru)'
          },
          {
            id: 'cogr_konum_cat',
            name: '🧭 Coğrafi Konum ve Jeopolitik',
            icon: '🧭',
            desc: 'Matematik Konum, Özel Konum, Sınırlar ve Türkiye\'nin Jeopolitiği.',
            filterKey: 'cogr_konum',
            targetSubtopic: 'cogr-konum-subtopics',
            badge: '2 Test (36 Soru)'
          },
          {
            id: 'cogr_tarama_cat',
            name: '🎥 Coğrafya Video Tarama Testleri',
            icon: '🎥',
            desc: 'Konu Tarama 1, 2, 3, 4, 5. Ders ve 1-4. Hafta Kamp Soru Çözümleri.',
            filterKey: 'cogr_tarama',
            targetSubtopic: 'cogr-tarama-subtopics',
            badge: '17 Test (312 Soru)'
          },
          {
            id: 'ekys_2026_cogr',
            name: '📜 2026 EKYS Coğrafya Çıkmış Soruları',
            icon: '📜',
            desc: '2026 Mart MEB EKYS sınavında çıkmış resmî Coğrafya soruları (Soru 6-10 • 5 Soru).',
            filterKey: 'ekys_2026_cogr',
            badge: '5 Soru • 2026 Çıkmış'
          },
          {
            id: 'ekys_2025_cogr',
            name: '📜 2025 EKYS Coğrafya Çıkmış Soruları',
            icon: '📜',
            desc: '2025 MEB EKYS sınavında çıkmış resmî Coğrafya soruları ve detaylı çözümleri (Soru 6-10 • 5 Soru).',
            filterKey: 'ekys_2025_cogr',
            badge: '5 Soru • 2025 Çıkmış'
          },
          {
            id: 'ekys_2024_cogr',
            name: '📜 2024 EKYS Coğrafya Çıkmış Soruları',
            icon: '📜',
            desc: '2024 MEB EKYS sınavında çıkmış resmî Coğrafya soruları ve harita çözümleri (Soru 7-10 ve 12 • 5 Soru).',
            filterKey: 'ekys_2024_cogr',
            badge: '5 Soru • 2024 Çıkmış'
          },
          {
            id: 'ekys_2023_cogr',
            name: '📜 2023 EKYS Coğrafya Çıkmış Soruları',
            icon: '📜',
            desc: '2023 MEB EKYS sınavında çıkmış resmî Coğrafya soruları ve harita çözümleri (Soru 6-10 • 5 Soru).',
            filterKey: 'ekys_2023_cogr',
            badge: '5 Soru • 2023 Çıkmış'
          },
          {
            id: 'ekys_2022_cogr',
            name: '📜 2022 EKYS Coğrafya Çıkmış Soruları',
            icon: '📜',
            desc: '2022 MEB EKYS sınavında çıkmış resmî Coğrafya soruları ve harita çözümleri (Soru 6-12 • 7 Soru).',
            filterKey: 'ekys_2022_cogr',
            badge: '7 Soru • 2022 Çıkmış'
          },
          {
            id: 'ekys_2021_cogr',
            name: '📜 2021 EKYS Coğrafya Çıkmış Soruları',
            icon: '📜',
            desc: '2021 MEB EKYS sınavında çıkmış resmî Coğrafya soruları ve harita çözümleri (Soru 6-10 • 5 Soru).',
            filterKey: 'ekys_2021_cogr',
            badge: '5 Soru • 2021 Çıkmış'
          },
          {
            id: 'ekys_2020_cogr',
            name: '📜 2020 EKYS Coğrafya Çıkmış Soruları',
            icon: '📜',
            desc: '2020 MEB EKYS sınavında çıkmış Coğrafya soruları ve harita çözümleri (Soru 6-10 • 5 Soru).',
            filterKey: 'ekys_2020_cogr',
            badge: '5 Soru • 2020 Çıkmış'
          },
          {
            id: 'ekys_2019_cogr',
            name: '📜 2019 EKYS Coğrafya Çıkmış Soruları',
            icon: '📜',
            desc: '2019 MEB EKYS sınavında çıkmış Coğrafya soruları, harita ve grafik çözümleri (Soru 6-10 • 5 Soru).',
            filterKey: 'ekys_2019_cogr',
            badge: '5 Soru • 2019 Çıkmış'
          }
        ]
      },
      'cogr-ekonomi-subtopics': {
        parentKey: 'cografya-subtopics',
        title: '🌾 Ekonomik Coğrafya Konu Testleri',
        desc: 'Çözmek istediğiniz Ekonomik Coğrafya testini seçin:',
        items: [
          {
            id: 'cogr_ders7_1',
            name: '🌾 7. Ders: Tarım ve Hayvancılık',
            icon: '🌾',
            desc: 'Tarım Yöntemleri, Tahıllar, Sanayi Bitkileri, Meyveler, Büyükbaş ve Küçükbaş Hayvancılık (15 Soru).',
            filterKey: 'cogr_ders7_1',
            badge: '15 Soru Video Test'
          },
          {
            id: 'cogr_ders7_2',
            name: '⛏️ 7. Ders: Madenler ve Sanayi Tesisleri',
            icon: '⛏️',
            desc: 'Maden Dağılışı, Dolomit, Linyit, Mermer, Bor, Demir-Çelik ve Bakır Tesisleri (15 Soru).',
            filterKey: 'cogr_ders7_2',
            badge: '15 Soru Video Test'
          },
          {
            id: 'cogr_test_22',
            name: '🌾 TEST - 22: Tarım',
            icon: '🌾',
            desc: 'Türkiye\'de Tarımı Etkileyen Faktörler ve Tarım Ürünlerinin Dağılışı.',
            filterKey: 'cogr_test_22',
            badge: '18 Soru'
          },
          {
            id: 'cogr_test_23',
            name: '🐑 TEST - 23: Hayvancılık',
            icon: '🐑',
            desc: 'Büyükbaş, Küçükbaş, Kümes Hayvancılığı, Arıcılık ve Balıkçılık.',
            filterKey: 'cogr_test_23',
            badge: '18 Soru'
          },
          {
            id: 'cogr_test_24',
            name: '⛏️ TEST - 24: Madenler ve Enerji Kaynakları',
            icon: '⛏️',
            desc: 'Maden Yatakları, Yenilenebilir ve Tükenebilir Enerji Kaynakları.',
            filterKey: 'cogr_test_24',
            badge: '26 Soru'
          },
          {
            id: 'cogr_test_25',
            name: '🏭 TEST - 25: Sanayi, Ulaşım ve Turizm',
            icon: '🏭',
            desc: 'Sanayi Tesisleri Kuruluşu, Ulaşım Sistemleri ve Turizm Çeşitleri.',
            filterKey: 'cogr_test_25',
            badge: '24 Soru'
          }
        ]
      },
      'cogr-yer-subtopics': {
        parentKey: 'cografya-subtopics',
        title: '🏔️ Yer Şekilleri, Akarsular & Dış Kuvvetler Testleri',
        desc: 'Çözmek istediğiniz Yer Şekilleri testini seçin:',
        items: [
          {
            id: 'cogr_test_2',
            name: '🏔️ TEST - 2: Coğrafi Konum ve Yer Şekilleri',
            icon: '🏔️',
            desc: 'Jeolojik Yapı, Dağ Kuşakları ve Ana Jeomorfolojik Özellikler.',
            filterKey: 'cogr_test_2',
            badge: '18 Soru'
          },
          {
            id: 'cogr_test_3',
            name: '🏔️ TEST - 3: Yer Şekilleri',
            icon: '🏔️',
            desc: 'Kıvrım, Kırık Dağlar ve Volkanik Oluşumlar.',
            filterKey: 'cogr_test_3',
            badge: '18 Soru'
          },
          {
            id: 'cogr_test_5',
            name: '🏔️ TEST - 5: Yer Şekilleri',
            icon: '🏔️',
            desc: 'Yükselti, Engebe ve Dağların Kıyıya Uzanış Sonuçları.',
            filterKey: 'cogr_test_5',
            badge: '18 Soru'
          },
          {
            id: 'cogr_test_6',
            name: '🏔️ TEST - 6: Yer Şekilleri',
            icon: '🏔️',
            desc: 'Fay Hatları, Deprem Kuşakları ve Jeolojik Devirler.',
            filterKey: 'cogr_test_6',
            badge: '18 Soru'
          },
          {
            id: 'cogr_test_7',
            name: '🌊 TEST - 7: Yer Şekilleri ve Dış Kuvvetler',
            icon: '🌊',
            desc: 'Aşınım ve Birikim Süreçleri, Akarsu ve Rüzgâr Şekilleri.',
            filterKey: 'cogr_test_7',
            badge: '18 Soru'
          },
          {
            id: 'cogr_test_8',
            name: '🌊 TEST - 8: Akarsular',
            icon: '🌊',
            desc: 'Akarsu Havzaları, Rejimleri, Açık/Kapalı Havzalar ve Aşınım Şekilleri.',
            filterKey: 'cogr_test_8',
            badge: '18 Soru'
          },
          {
            id: 'cogr_test_9',
            name: '🏞️ TEST - 9: Platolar',
            icon: '🏞️',
            desc: 'Karstik, Volkanik (Lav), Tabaka Düzlüğü ve Aşınım Platoları.',
            filterKey: 'cogr_test_9',
            badge: '18 Soru'
          },
          {
            id: 'cogr_test_10',
            name: '🌾 TEST - 10: Ovalar',
            icon: '🌾',
            desc: 'Delta Ovaları, Tektonik Ovalar ve Karstik Ovalar (Polye).',
            filterKey: 'cogr_test_10',
            badge: '18 Soru'
          },
          {
            id: 'cogr_test_11',
            name: '⛵ TEST - 11: Göller',
            icon: '⛵',
            desc: 'Tektonik, Volkanik, Karstik, Buzul ve Set Gölleri (Heyelan, Alüvyal, Kıyı set).',
            filterKey: 'cogr_test_11',
            badge: '18 Soru'
          },
          {
            id: 'cogr_test_15',
            name: '💨 TEST - 15: Dış Kuvvetler',
            icon: '💨',
            desc: 'Rüzgâr, Buzul ve Dalga-Akıntı Aşınım ve Birikim Şekilleri.',
            filterKey: 'cogr_test_15',
            badge: '18 Soru'
          },
          {
            id: 'cogr_test_16',
            name: '💨 TEST - 16: Dış Kuvvetler - 2',
            icon: '💨',
            desc: 'Kıyı Tipleri, Karstik Aşınım-Birikim ve Yeraltı Suları.',
            filterKey: 'cogr_test_16',
            badge: '18 Soru'
          }
        ]
      },
      'cogr-iklim-subtopics': {
        parentKey: 'cografya-subtopics',
        title: '🌦️ Türkiye\'nin İklimi & Bitki Örtüsü Testleri',
        desc: 'Çözmek istediğiniz İklim testini seçin:',
        items: [
          {
            id: 'cogr_test_17',
            name: '☀️ TEST - 17: İklim - 1',
            icon: '☀️',
            desc: 'Güneş Işınları Açısı, Sıcaklık Dağılışı, İndirgenmiş Sıcaklık ve Basınç.',
            filterKey: 'cogr_test_17',
            badge: '18 Soru'
          },
          {
            id: 'cogr_test_18_1',
            name: '🌧️ TEST - 18: İklim - 2',
            icon: '🌧️',
            desc: 'Yerel Rüzgârlar, Nem Türleri ve Yağış Oluşum Tipleri.',
            filterKey: 'cogr_test_18_1',
            badge: '18 Soru'
          },
          {
            id: 'cogr_test_18_2',
            name: '🌲 TEST - 18: İklim - 3',
            icon: '🌲',
            desc: 'Akdeniz, Karadeniz, Karasal İklim Tipleri ve Bitki Formasyonları.',
            filterKey: 'cogr_test_18_2',
            badge: '18 Soru'
          }
        ]
      },
      'cogr-toprak-afet-subtopics': {
        parentKey: 'cografya-subtopics',
        title: '🌋 Toprak Tipleri & Doğal Afetler Testleri',
        desc: 'Çözmek istediğiniz Toprak & Doğal Afetler testini seçin:',
        items: [
          {
            id: 'cogr_test_14',
            name: '🌱 TEST - 14: Topraklar',
            icon: '🌱',
            desc: 'Zonal (Kahverengi, Terra Rossa, Podzol), İntrazonal ve Azonal Topraklar.',
            filterKey: 'cogr_test_14',
            badge: '18 Soru'
          },
          {
            id: 'cogr_test_13',
            name: '⚠️ TEST - 13: Afetler',
            icon: '⚠️',
            desc: 'Deprem, Heyelan, Kütle Hareketleri, Erozyon, Sel, Çığ ve Yangınlar.',
            filterKey: 'cogr_test_13',
            badge: '18 Soru'
          },
          {
            id: 'cogr_test_12',
            name: '🌋 TEST - 12: Çıkmış Yer Şekilleri ve Afetler',
            icon: '🌋',
            desc: 'ÖSYM/MEB Sınavlarında Çıkmış Yer Şekilleri ve Doğal Afet Soruları.',
            filterKey: 'cogr_test_12',
            badge: '18 Soru'
          }
        ]
      },
      'cogr-nufus-subtopics': {
        parentKey: 'cografya-subtopics',
        title: '👥 Nüfus, Yerleşme ve Göç Testleri',
        desc: 'Çözmek istediğiniz Nüfus & Yerleşme testini seçin:',
        items: [
          {
            id: 'cogr_test_19',
            name: '👥 TEST - 19: Nüfus - 1',
            icon: '👥',
            desc: 'Nüfusun Değişimi, Yoğunluğu, Aritmetik-Fizyolojik Yoğunluk ve Sayımlar.',
            filterKey: 'cogr_test_19',
            badge: '18 Soru'
          },
          {
            id: 'cogr_test_20',
            name: '👥 TEST - 20: Nüfus - 2',
            icon: '👥',
            desc: 'Nüfus Piramitleri, Yaş Grupları, Cinsiyet Oranı ve Sektörel Dağılım.',
            filterKey: 'cogr_test_20',
            badge: '18 Soru'
          },
          {
            id: 'cogr_test_21',
            name: '🏘️ TEST - 21: Yerleşme ve Göç',
            icon: '🏘️',
            desc: 'Kır/Kent Yerleşmeleri, Geçici/Kalıcı Köy Altı Yerleşmeleri, İç ve Dış Göçler.',
            filterKey: 'cogr_test_21',
            badge: '18 Soru'
          }
        ]
      },
      'cogr-konum-subtopics': {
        parentKey: 'cografya-subtopics',
        title: '🧭 Coğrafi Konum ve Jeopolitik Testleri',
        desc: 'Çözmek istediğiniz Coğrafi Konum testini seçin:',
        items: [
          {
            id: 'cogr_test_1',
            name: '🧭 TEST - 1: Coğrafi Konum Soruları',
            icon: '🧭',
            desc: 'Türkiye\'nin Matematik Konumu, Paraleller, Meridyenler ve Yerel Saat.',
            filterKey: 'cogr_test_1',
            badge: '18 Soru'
          },
          {
            id: 'cogr_test_4',
            name: '🧭 TEST - 4: Coğrafi Konum ve Jeopolitik',
            icon: '🧭',
            desc: 'Türkiye\'nin Jeopolitik Konumu, Sınır Kapıları, Boğazlar ve Stratejik Önemi.',
            filterKey: 'cogr_test_4',
            badge: '18 Soru'
          }
        ]
      },
      'cogr-tarama-subtopics': {
        parentKey: 'cografya-subtopics',
        title: '🎥 Coğrafya Video Tarama Testleri',
        desc: 'Çözmek istediğiniz Video Tarama Testini seçin (Tüm testler ortalama 15-20 sorudur):',
        items: [
          {
            id: 'cogr1',
            name: '🎥 EKYS Coğrafya Video Tarama 1',
            icon: '🗺️',
            desc: 'Türkiye\'nin Coğrafi Konumu, Sınırları, Enlem-Boylam ve Yerel Saat.',
            filterKey: 'cogr1',
            badge: '20 Soru'
          },
          {
            id: 'cogr2',
            name: '🎥 EKYS Coğrafya Video Tarama 2',
            icon: '🏔️',
            desc: 'Türkiye\'nin Yer Şekilleri, Jeolojik Yapı, Dağlar, Ovalar ve Platolar.',
            filterKey: 'cogr2',
            badge: '20 Soru'
          },
          {
            id: 'cogr3',
            name: '🎥 EKYS Coğrafya Video Tarama 3',
            icon: '🌍',
            desc: 'Türkiye\'nin İklimi, Bitki Örtüsü, Akarsuları ve Doğal Kaynakları.',
            filterKey: 'cogr3',
            badge: '20 Soru'
          },
          {
            id: 'cogr4',
            name: '🎥 4. Ders Video İçi Soruları',
            icon: '🏔️',
            desc: 'Türkiye\'nin Yer Şekilleri, Dağlar, Fay Kuşakları, Karstik Şekiller, Rüzgarlar ve Kıyı Tipleri.',
            filterKey: 'cogr4',
            badge: '22 Soru'
          },
          {
            id: 'cogr5_1',
            name: '🎥 Tarama 5: Bölüm 1 (Dış Kuvvetler & Karstik)',
            icon: '🌊',
            desc: 'Bitki Örtüsü, Rüzgâr Aşındırma-Biriktirme, Karstik Aşınım ve Kanyon Vadiler (17 Soru).',
            filterKey: 'cogr5_1',
            badge: '17 Soru'
          },
          {
            id: 'cogr5_2',
            name: '🎥 Tarama 5: Bölüm 2 (Dağlar, Faylar & Platolar)',
            icon: '🏔️',
            desc: 'Orojenez, Kırık ve Kıvrım Dağlar, Horst-Graben, Fay Hatları ve Platolar (17 Soru).',
            filterKey: 'cogr5_2',
            badge: '17 Soru'
          },
          {
            id: 'cogr5_3',
            name: '🎥 Tarama 5: Bölüm 3 (Akarsular, Göller & Kıyılar)',
            icon: '🏞️',
            desc: 'Akarsu Rejimleri, Doğal Göller, Kıyı Tipleri ve Plajlar (16 Soru).',
            filterKey: 'cogr5_3',
            badge: '16 Soru'
          },
          {
            id: 'cogr_hafta1_1',
            name: '🎥 1. Hafta Kampı: Bölüm 1 (Konum & Enlem)',
            icon: '🧭',
            desc: 'Türkiye\'nin Matematik ve Özel Konumu, Enlem Etkileri, Saat Dilimleri ve Sınırlar (20 Soru).',
            filterKey: 'cogr_hafta1_1',
            badge: '20 Soru'
          },
          {
            id: 'cogr_hafta1_2',
            name: '🎥 1. Hafta Kampı: Bölüm 2 (Yer Şekilleri & Dağlar)',
            icon: '🏔️',
            desc: 'Jeolojik Zamanlar, Dağ Kuşakları, Masif Araziler ve Jeomorfolojik Dağılış (20 Soru).',
            filterKey: 'cogr_hafta1_2',
            badge: '20 Soru'
          },
          {
            id: 'cogr_hafta3_1',
            name: '🎥 3. Hafta Kampı: Bölüm 1 (İklim & Sıcaklık)',
            icon: '🌦️',
            desc: 'Türkiye\'nin İklimi, Sıcaklık Dağılışı, İndirgenmiş Sıcaklık ve Basınç Merkezleri (17 Soru).',
            filterKey: 'cogr_hafta3_1',
            badge: '17 Soru'
          },
          {
            id: 'cogr_hafta3_2',
            name: '🎥 3. Hafta Kampı: Bölüm 2 (Nüfus & Demografi)',
            icon: '👥',
            desc: 'Türkiye\'de Nüfusun Dağılışı, Yoğunluk Türleri, Demografik Yapı ve Göç Hareketleri (17 Soru).',
            filterKey: 'cogr_hafta3_2',
            badge: '17 Soru'
          },
          {
            id: 'cogr_hafta3_3',
            name: '🎥 3. Hafta Kampı: Bölüm 3 (Nüfus, Yerleşme & Göç)',
            icon: '👥',
            desc: 'Demografik Yapı, Nüfus Dağılışı, Köy Altı Yerleşmeleri ve Göç Dinamikleri (16 Soru).',
            filterKey: 'cogr_hafta3_3',
            badge: '16 Soru'
          },
          {
            id: 'cogr_hafta4_1',
            name: '🎥 4. Hafta Kampı: Bölüm 1 (Ulaşım & Dış Ticaret)',
            icon: '🚢',
            desc: 'Ulaşım Ağları, Enerji Koridorları, Sanayi Odakları ve Tarım-Hayvancılık (20 Soru).',
            filterKey: 'cogr_hafta4_1',
            badge: '20 Soru'
          },
          {
            id: 'cogr_hafta4_2',
            name: '🎥 4. Hafta Kampı: Bölüm 2 (Tarım & Hayvancılık)',
            icon: '🌾',
            desc: 'Hayvancılık Türleri, Stratejik Madenler, Enerji Santralleri ve Sanayi (20 Soru).',
            filterKey: 'cogr_hafta4_2',
            badge: '20 Soru'
          },
          {
            id: 'cogr_hafta4_3',
            name: '🎥 4. Hafta Kampı: Bölüm 3 (Madenler & Sanayi)',
            icon: '⛏️',
            desc: 'Bölgesel Projeler (DAP, KOP, ZBK), Ulaşım Ağları ve Türkiye Turizm Değerleri (20 Soru).',
            filterKey: 'cogr_hafta4_3',
            badge: '20 Soru'
          },
          {
            id: 'cogr_video_ders7_1',
            name: '🎥 7. Ders: Tarım ve Hayvancılık',
            icon: '🌾',
            desc: 'Ekonomik Coğrafya 1. Bölüm: Tarım Metotları, Ürünler ve Hayvancılık.',
            filterKey: 'cogr_ders7_1',
            badge: '15 Soru'
          },
          {
            id: 'cogr_video_ders7_2',
            name: '🎥 7. Ders: Madenler ve Sanayi Tesisleri',
            icon: '⛏️',
            desc: 'Ekonomik Coğrafya 2. Bölüm: Madenler, Enerji Kaynakları ve Ağır Sanayi Tesisleri.',
            filterKey: 'cogr_ders7_2',
            badge: '15 Soru'
          }
        ]
      },
      'cogr-cikmis-subtopics': {
        parentKey: 'cografya-subtopics',
        title: '📜 MEB EKYS Çıkmış Coğrafya Soruları',
        desc: 'Çözmek istediğiniz Çıkmış Coğrafya sınavını seçin:',
        items: [
          {
            id: 'ekys_2026_cogr',
            name: '2026 EKYS Coğrafya Çıkmış Soruları',
            icon: '📜',
            desc: '2026 Mart MEB EKYS sınavında çıkmış resmî Coğrafya soruları (Soru 7-12).',
            filterKey: 'ekys_2026_cogr',
            badge: '2026 Çıkmış'
          },
          {
            id: 'ekys_2025_cogr',
            name: '2025 EKYS Coğrafya Çıkmış Soruları',
            icon: '📜',
            desc: '2025 MEB EKYS sınavında çıkmış resmî Coğrafya soruları ve detaylı çözümleri.',
            filterKey: 'ekys_2025_cogr',
            badge: '2025 Çıkmış'
          },
          {
            id: 'ekys_2024_cogr',
            name: '2024 EKYS Coğrafya Çıkmış Soruları',
            icon: '📜',
            desc: '2024 MEB EKYS sınavında çıkmış resmî Coğrafya soruları ve harita çözümleri (Soru 7-12).',
            filterKey: 'ekys_2024_cogr',
            badge: '2024 Çıkmış'
          },
          {
            id: 'ekys_2023_cogr',
            name: '2023 EKYS Coğrafya Çıkmış Soruları',
            icon: '📜',
            desc: '2023 MEB EKYS sınavında çıkmış resmî Coğrafya soruları ve harita çözümleri (Soru 6-10).',
            filterKey: 'ekys_2023_cogr',
            badge: '2023 Çıkmış'
          },
          {
            id: 'ekys_2022_cogr',
            name: '2022 EKYS Coğrafya Çıkmış Soruları',
            icon: '📜',
            desc: '2022 MEB EKYS sınavında çıkmış resmî Coğrafya soruları ve harita çözümleri (Soru 7-12).',
            filterKey: 'ekys_2022_cogr',
            badge: '2022 Çıkmış'
          },
          {
            id: 'ekys_2021_cogr',
            name: '2021 EKYS Coğrafya Çıkmış Soruları',
            icon: '📜',
            desc: '2021 MEB EKYS sınavında çıkmış resmî Coğrafya soruları ve harita çözümleri (Soru 6-10).',
            filterKey: 'ekys_2021_cogr',
            badge: '2021 Çıkmış'
          },
          {
            id: 'ekys_2020_cogr',
            name: '2020 EKYS Coğrafya Çıkmış Soruları',
            icon: '📜',
            desc: '2020 MEB EKYS sınavında çıkmış Coğrafya soruları ve harita çözümleri (Soru 6-10).',
            filterKey: 'ekys_2020_cogr',
            badge: '2020 Çıkmış'
          },
          {
            id: 'ekys_2019_cogr',
            name: '2019 EKYS Coğrafya Çıkmış Soruları',
            icon: '📜',
            desc: '2019 MEB EKYS sınavında çıkmış Coğrafya soruları, harita ve grafik çözümleri (Soru 6-10).',
            filterKey: 'ekys_2019_cogr',
            badge: '2019 Çıkmış'
          }
        ]
      },
      'yurttaslik-subtopics': {
        parentKey: 'genel-kultur',
        title: '🏛️ Temel Yurttaşlık Çıkmış & Konu Testleri',
        desc: 'Çözmek istediğiniz Yurttaşlık testini seçin:',
        items: [
          {
            id: 'yurttaslik_anayasa_test_6_1',
            name: '⚖️ 1982 Anayasası Test 6.1: Temel Hakların Sınıflandırılması (16 Soru)',
            icon: '🆕',
            desc: 'Negatif, Pozitif ve Aktif Statü Hakları; Kişi, Sosyal-Ekonomik ve Siyasi Haklar Ayrımı (16 Soru • 2027 Özel).',
            filterKey: 'anayasa_2027_test_6_1',
            badge: '16 Soru • Test 6.1'
          },
          {
            id: 'yurttaslik_anayasa_test_6_2',
            name: '⚖️ 1982 Anayasası Test 6.2: Temel Hakların Sınırlandırılması & Vatandaşlık (15 Soru)',
            icon: '🆕',
            desc: 'Olağan ve Olağanüstü Dönem Sınırlandırma, Çekirdek Haklar, Özel Sınırlama Sebepleri ve Türk Vatandaşlığı (15 Soru • 2027 Özel).',
            filterKey: 'anayasa_2027_test_6_2',
            badge: '15 Soru • Test 6.2'
          },
          {
            id: 'yurttaslik_anayasa_test_6_3',
            name: '⚖️ 1982 Anayasası Test 6.3: Kamu Denetçiliği (KDK), Seçim & Siyasi Partiler (16 Soru)',
            icon: '🆕',
            desc: 'Kamu Başdenetçisi (KDK) Seçimi ve Görev Alanı, Seçmen Olma Şartları ve Siyasi Partiler Hukuku (16 Soru • 2027 Özel).',
            filterKey: 'anayasa_2027_test_6_3',
            badge: '16 Soru • Test 6.3'
          },
          {
            id: 'ekys_2026_yurttaslik',
            name: '2026 EKYS Yurttaşlık Çıkmış Soruları',
            icon: '📜',
            desc: '2026 Mart MEB EKYS sınavında çıkmış resmî Temel Yurttaşlık soruları.',
            filterKey: 'ekys_2026_yurttaslik',
            badge: '2026 Çıkmış'
          },
          {
            id: 'ekys_2025_yurttaslik',
            name: '2025 EKYS Yurttaşlık Çıkmış Soruları',
            icon: '📜',
            desc: '2025 MEB EKYS sınavında çıkmış resmî Temel Yurttaşlık soruları.',
            filterKey: 'ekys_2025_yurttaslik',
            badge: '2025 Çıkmış'
          },
          {
            id: 'ekys_2024_yurttaslik',
            name: '2024 EKYS Yurttaşlık Çıkmış Soruları',
            icon: '📜',
            desc: '2024 MEB EKYS sınavında çıkmış resmî Temel Yurttaşlık soruları.',
            filterKey: 'ekys_2024_yurttaslik',
            badge: '2024 Çıkmış'
          },
          {
            id: 'ekys_2023_yurttaslik',
            name: '2023 EKYS Yurttaşlık Çıkmış Soruları',
            icon: '📜',
            desc: '2023 MEB EKYS sınavında çıkmış resmî Temel Yurttaşlık soruları.',
            filterKey: 'ekys_2023_yurttaslik',
            badge: '2023 Çıkmış'
          },
          {
            id: 'ekys_2022_yurttaslik',
            name: '2022 EKYS Yurttaşlık Çıkmış Soruları',
            icon: '📜',
            desc: '2022 MEB EKYS sınavında çıkmış resmî Temel Yurttaşlık soruları.',
            filterKey: 'ekys_2022_yurttaslik',
            badge: '2022 Çıkmış'
          },
          {
            id: 'ekys_2021_yurttaslik',
            name: '2021 EKYS Yurttaşlık Çıkmış Soruları',
            icon: '📜',
            desc: '2021 MEB EKYS sınavında çıkmış resmî Temel Yurttaşlık soruları (Soru 11-14).',
            filterKey: 'ekys_2021_yurttaslik',
            badge: '2021 Çıkmış'
          },
          {
            id: 'ekys_2020_yurttaslik',
            name: '2020 EKYS Yurttaşlık Çıkmış Soruları',
            icon: '📜',
            desc: '2020 MEB EKYS sınavında çıkmış Temel Yurttaşlık soruları (Soru 11-14).',
            filterKey: 'ekys_2020_yurttaslik',
            badge: '2020 Çıkmış'
          },
          {
            id: 'ekys_2019_yurttaslik',
            name: '2019 EKYS Yurttaşlık Çıkmış Soruları',
            icon: '📜',
            desc: '2019 MEB EKYS sınavında çıkmış Temel Yurttaşlık soruları (Soru 11-14).',
            filterKey: 'ekys_2019_yurttaslik',
            badge: '2019 Çıkmış'
          }
        ]
      },
      'guncel-subtopics': {
        parentKey: 'genel-kultur',
        title: '🌐 Güncel Bilgiler & Kültürel Olaylar Testleri',
        desc: 'Çözmek istediğiniz Güncel Bilgiler testini seçin:',
        items: [
          {
            id: 'ekys_2026_guncel',
            name: '2026 EKYS Güncel Bilgiler Çıkmış Soruları',
            icon: '📜',
            desc: '2026 Mart MEB EKYS sınavında çıkmış resmî Güncel Bilgiler soruları.',
            filterKey: 'ekys_2026_guncel',
            badge: '2026 Çıkmış'
          },
          {
            id: 'ekys_2025_guncel',
            name: '2025 EKYS Güncel Bilgiler Çıkmış Soruları',
            icon: '📜',
            desc: '2025 MEB EKYS sınavında çıkmış resmî Güncel Bilgiler soruları.',
            filterKey: 'ekys_2025_guncel',
            badge: '2025 Çıkmış'
          },
          {
            id: 'ekys_2024_guncel',
            name: '2024 EKYS Güncel Bilgiler Çıkmış Soruları',
            icon: '📜',
            desc: '2024 MEB EKYS sınavında çıkmış resmî Güncel Bilgiler soruları.',
            filterKey: 'ekys_2024_guncel',
            badge: '2024 Çıkmış'
          },
          {
            id: 'ekys_2023_guncel',
            name: '2023 EKYS Güncel Bilgiler Çıkmış Soruları',
            icon: '📜',
            desc: '2023 MEB EKYS sınavında çıkmış resmî Güncel Bilgiler soruları.',
            filterKey: 'ekys_2023_guncel',
            badge: '2023 Çıkmış'
          },
          {
            id: 'ekys_2022_guncel',
            name: '2022 EKYS Güncel Bilgiler Çıkmış Soruları',
            icon: '📜',
            desc: '2022 MEB EKYS sınavında çıkmış resmî Güncel Bilgiler soruları.',
            filterKey: 'ekys_2022_guncel',
            badge: '2022 Çıkmış'
          },
          {
            id: 'ekys_2021_guncel',
            name: '2021 EKYS Güncel Bilgiler Çıkmış Soruları',
            icon: '📜',
            desc: '2021 MEB EKYS sınavında çıkmış resmî Güncel Bilgiler soruları (Soru 15-16).',
            filterKey: 'ekys_2021_guncel',
            badge: '2021 Çıkmış'
          },
          {
            id: 'ekys_2020_guncel',
            name: '2020 EKYS Güncel Bilgiler Çıkmış Soruları',
            icon: '📜',
            desc: '2020 MEB EKYS sınavında çıkmış resmî Güncel Bilgiler soruları (Soru 15-16).',
            filterKey: 'ekys_2020_guncel',
            badge: '2020 Çıkmış'
          },
          {
            id: 'ekys_2019_guncel',
            name: '2019 EKYS Güncel Bilgiler Çıkmış Soruları',
            icon: '📜',
            desc: '2019 MEB EKYS sınavında çıkmış resmî Güncel Bilgiler soruları (Soru 15-16).',
            filterKey: 'ekys_2019_guncel',
            badge: '2019 Çıkmış'
          }
        ]
      },
      'degerler': {
        title: '💎 Değerler Eğitimi ve Etik (Soru 29-32)',
        desc: 'Milli Manevi Değerler, Mesleki ve Kamusal Etik İlkeleri testleri:',
        items: [
          {
            id: 'ekys_2026_degerler',
            name: '2026 EKYS Değerler & Etik Çıkmış Soruları',
            icon: '📜',
            desc: '2026 Mart MEB EKYS sınavında çıkmış resmî Değerler Eğitimi ve Etik soruları.',
            filterKey: 'ekys_2026_degerler',
            badge: '2026 Çıkmış'
          },
          {
            id: 'ekys_2025_degerler',
            name: '2025 EKYS Değerler & Etik Çıkmış Soruları',
            icon: '📜',
            desc: '2025 MEB EKYS sınavında çıkmış resmî Değerler Eğitimi ve Etik soruları.',
            filterKey: 'ekys_2025_degerler',
            badge: '2025 Çıkmış'
          },
          {
            id: 'ekys_2024_degerler',
            name: '2024 EKYS Değerler & Etik Çıkmış Soruları',
            icon: '📜',
            desc: '2024 MEB EKYS sınavında çıkmış resmî Değerler Eğitimi ve Etik soruları.',
            filterKey: 'ekys_2024_degerler',
            badge: '2024 Çıkmış'
          },
          {
            id: 'ekys_2023_degerler',
            name: '2023 EKYS Değerler & Etik Çıkmış Soruları',
            icon: '📜',
            desc: '2023 MEB EKYS sınavında çıkmış resmî Değerler Eğitimi ve Etik soruları.',
            filterKey: 'ekys_2023_degerler',
            badge: '2023 Çıkmış'
          },
          {
            id: 'ekys_2022_degerler',
            name: '2022 EKYS Değerler & Etik Çıkmış Soruları',
            icon: '📜',
            desc: '2022 MEB EKYS sınavında çıkmış resmî Değerler Eğitimi ve Etik soruları.',
            filterKey: 'ekys_2022_degerler',
            badge: '2022 Çıkmış'
          },
          {
            id: 'ekys_2021_degerler',
            name: '2021 EKYS Değerler & Etik Çıkmış Soruları',
            icon: '📜',
            desc: '2021 MEB EKYS sınavında çıkmış resmî Değerler Eğitimi ve Etik soruları (Soru 29-32).',
            filterKey: 'ekys_2021_degerler',
            badge: '2021 Çıkmış'
          },
          {
            id: 'ekys_2020_degerler',
            name: '2020 EKYS Değerler & Etik Çıkmış Soruları',
            icon: '📜',
            desc: '2020 MEB EKYS sınavında çıkmış Değerler Eğitimi ve Etik soruları (Soru 29-32).',
            filterKey: 'ekys_2020_degerler',
            badge: '2020 Çıkmış'
          },
          {
            id: 'ekys_2019_degerler',
            name: '2019 EKYS Değerler & Etik Çıkmış Soruları',
            icon: '📜',
            desc: '2019 MEB EKYS sınavında çıkmış Değerler Eğitimi ve Etik soruları (Soru 29-32).',
            filterKey: 'ekys_2019_degerler',
            badge: '2019 Çıkmış'
          },
          {
            id: 'degerler_tum',
            name: '🌟 Tüm Değerler & Etik Soruları (Karma Test)',
            icon: '🎯',
            desc: 'Tüm çıkmış Değerler Eğitimi ve Kamu Görevlileri Etik ilkeleri sorularından oluşan karma test.',
            filterKey: 'degerler_egitimi',
            badge: 'Karma Test'
          }
        ]
      },
      'egitim-soru-kampi': {
        parentKey: 'egitim',
        title: '🔥 Soru Kampı',
        desc: 'Eğitim Bilimleri Soru Kampı mini testleri (Program Okuryazarlığı, ÖYT, Ölçme-Değerlendirme ve Güvenli Okul — 8 Test • 100 Soru):',
        items: [
          {
            id: 'egitim_po_kamp_1_sk',
            name: '🔥 Soru Kampı 1: Program Okuryazarlığı — Eğitim Türleri ve Felsefeler',
            icon: '🔥',
            desc: 'Formal/İnformal Eğitim, Posner Program Türleri, Eğitim Felsefeleri (Daimicilik, Esasicilik, İlerlemecilik, Yeniden Kurmacılık) ve Delphi (13 Soru).',
            filterKey: 'egitim_po_kamp_1',
            badge: '13 Soru • Soru Kampı'
          },
          {
            id: 'egitim_po_kamp_2_sk',
            name: '🔥 Soru Kampı 2: Program Okuryazarlığı — İhtiyaç Belirleme ve Yaklaşımlar',
            icon: '🔥',
            desc: 'İhtiyaç Belirleme Yaklaşımları ve Teknikleri (Progel-DACUM, Delphi), Programın Ögeleri, Piramitsel/Çekirdek Tasarım ve Planlama (12 Soru).',
            filterKey: 'egitim_po_kamp_2',
            badge: '12 Soru • Soru Kampı'
          },
          {
            id: 'egitim_oyt_kamp_1_sk',
            name: '🔥 Soru Kampı 3: ÖYT — Öğretim İlkeleri, Stratejiler ve Modeller',
            icon: '🔥',
            desc: 'Öğretim İlkeleri, Bilimsel Süreç Şeması, Sunuş/Buluş/Araştırma Stratejileri, Çoklu Zekâ, Yapılandırmacılık ve Gagné Modeli (13 Soru).',
            filterKey: 'egitim_oyt_kamp_1',
            badge: '13 Soru • Soru Kampı'
          },
          {
            id: 'egitim_oyt_kamp_2_sk',
            name: '🔥 Soru Kampı 4: ÖYT — Öğretim Yöntem ve Teknikleri',
            icon: '🔥',
            desc: 'Mikro Öğretim, Altı Şapkalı Düşünme, Metafor, Kollegyum, İstasyon, Konuşma Halkası, Görüş Geliştirme ve Gösterip Yaptırma (12 Soru).',
            filterKey: 'egitim_oyt_kamp_2',
            badge: '12 Soru • Soru Kampı'
          },
          {
            id: 'egitim_olcme_kamp_1_sk',
            name: '🔥 Soru Kampı 5: Ölçme ve Değerlendirme — Temel Kavramlar, Hata, Güvenirlik & Geçerlik',
            icon: '🔥',
            desc: 'Değerlendirme Türleri (Mutlak/Bağıl), Hata Türleri, Güvenirlik-Geçerlik, Ölçme Araçları ve Madde Analizi (13 Soru).',
            filterKey: 'egitim_olcme_kamp_1',
            badge: '🔥 YENİ • 13 Soru'
          },
          {
            id: 'egitim_olcme_kamp_2_sk',
            name: '🔥 Soru Kampı 6: Ölçme ve Değerlendirme — İstatistik, Z-T Puanı ve Dağılımlar',
            icon: '🔥',
            desc: 'Merkezî Eğilim-Yayılım Ölçüleri, Çarpıklık, Madde Güçlüğü/Ayırt Ediciliği, Z-T Puanları ve Korelasyon (12 Soru).',
            filterKey: 'egitim_olcme_kamp_2',
            badge: '🔥 YENİ • 12 Soru'
          },
          {
            id: 'egitim_guvenli_kamp_1_sk',
            name: '🔥 Soru Kampı 7: Güvenli Okul — Okul Güvenliği, Zorbalık ve Önleyici Yaklaşımlar',
            icon: '🔥',
            desc: 'Fiziksel-Psikolojik Güvenlik, Akran/Siber Zorbalık, Önleyici Rehberlik, Risk Analizi ve Güvenli Okul Kültürü (13 Soru).',
            filterKey: 'egitim_guvenli_kamp_1',
            badge: '🔥 YENİ • 13 Soru'
          },
          {
            id: 'egitim_guvenli_kamp_2_sk',
            name: '🔥 Soru Kampı 8: Güvenli Okul — Kriz Yönetimi, Müdahale ve Doğal Karar Verme',
            icon: '🔥',
            desc: 'Kriz Öncesi-Anı-Sonrası Yönetim, Okul Kriz Müdahale Ekibi, Travma Sonrası Destek ve Doğal Karar Verme Modeli (12 Soru).',
            filterKey: 'egitim_guvenli_kamp_2',
            badge: '🔥 YENİ • 12 Soru'
          }
        ]
      },
      'egitim_bilimleri': {
        title: '📚 Eğitim Bilimleri & Pedagoji (Soru 33-40)',
        desc: 'Program Geliştirme, Öğretim İlke ve Yöntemleri, Ölçme ve Rehberlik testleri:',
        items: [
          {
            id: 'egitim_soru_kampi_card_eb',
            name: '🔥 Soru Kampı',
            icon: '🔥',
            desc: 'Program Okuryazarlığı, ÖYT, Ölçme-Değerlendirme ve Güvenli Okul Soru Kampı testleri (8 Test • 100 Soru).',
            filterKey: 'egitim_po_kamp_1',
            targetSubtopic: 'egitim-soru-kampi',
            badge: '🔥 8 Test • 100 Soru'
          },
          {
            id: 'egitim_olcme_test_1_eb',
            name: '📊 Ölçme ve Değerlendirme Testi 1 (GÜNCELLENDİ)',
            icon: '📊',
            desc: 'Ölçme-Değerlendirme, Ölçekler, Hata Türleri, Geçerlik-Güvenirlik, Madde Analizi, Test İstatistikleri, Tablo & Grafikler (23 Soru • Kapsamlı & Görselli).',
            filterKey: 'egitim_olcme_test_1',
            badge: '🌟 23 Soru • Kapsamlı & Grafikli'
          },
          {
            id: 'egitim_olcme_test_2_eb',
            name: '📊 Ölçme ve Değerlendirme Testi 2',
            icon: '📊',
            desc: 'Dallanmış Ağaç, Ölçme Türleri, Hata, Korelasyon, Madde Analizi, Z-T Puanları ve Dağılım Grafikleri (12 Soru • Görselli & Çözümlü).',
            filterKey: 'egitim_olcme_test_2',
            badge: '🔥 YENİ • 12 Soru'
          },
          {
            id: 'egitim_olcme_test_3_eb',
            name: '📊 Ölçme ve Değerlendirme Testi 3',
            icon: '📊',
            desc: 'Ölçekler, Saçılım Diyagramları, Kutu Grafikleri (Box-Plot), Mod-Medyan ve Z-T Puanları (12 Soru • Görselli & Çözümlü).',
            filterKey: 'egitim_olcme_test_3',
            badge: '🔥 YENİ • 12 Soru'
          },
          {
            id: 'egitim_olcme_test_4_eb',
            name: '📊 Ölçme ve Değerlendirme Testi 4',
            icon: '📊',
            desc: 'Geçerlik-Güvenirlik, Madde Güçlüğü-Ayırt Edicilik, Normal Dağılım ve Çarpıklık Analizi (12 Soru • Görselli & Çözümlü).',
            filterKey: 'egitim_olcme_test_4',
            badge: '🔥 YENİ • 12 Soru'
          },
          {
            id: 'egitim_yeterlilik_t1',
            name: '🎯 Eğitim Yöneticilerinin Yeterlilik Alanları Test 1 (18 Soru)',
            icon: '🎯',
            desc: 'Yönetici-Lider Ayrımı, Katz Yeterlilikleri, Johari Penceresi, İletişim ve Liderlik Yaklaşımları (18 Soru • Çözümlü).',
            filterKey: 'egitim_yeterlilik_t1',
            badge: '🔥 YENİ • 18 Soru'
          },
          {
            id: 'egitim_yeterlilik_t2',
            name: '🎯 Eğitim Yöneticilerinin Yeterlilik Alanları Test 2 (17 Soru)',
            icon: '🎯',
            desc: 'French & Raven Güç Kaynakları, Mentorluk, Koçluk, Akran Denetimi ve Güdümlü Liderlik Aşamaları (17 Soru • Çözümlü).',
            filterKey: 'egitim_yeterlilik_t2',
            badge: '🔥 YENİ • 17 Soru'
          },
          {
            id: 'egitim_yeterlilik_t3',
            name: '🎯 Eğitim Yöneticilerinin Yeterlilik Alanları Test 3: Pekiştirme (10 Soru)',
            icon: '🎯',
            desc: 'İşgören Geliştirme Teknikleri (Günlük Tutma, Yansıtma, Evrak Sepeti), Mentörlük Aşamaları, Liderlik Kuramları ve Disiplin Türleri (10 Soru • Çözümlü).',
            filterKey: 'egitim_yeterlilik_t3',
            badge: '🔥 YENİ • 10 Soru'
          },
          {
            id: 'egitim_iky_t1',
            name: '👥 Eğitimde İnsan Kaynakları Yönetimi Test 1 (11 Soru)',
            icon: '👥',
            desc: 'Personel Yönetimi vs İKY, Kaizen, İKY İlkeleri (Kariyer, Eşitlik, Tarafsızlık) ve Örgütsel Çatışma Yönetimi (11 Soru • Çözümlü).',
            filterKey: 'egitim_iky_t1',
            badge: '🔥 YENİ • 11 Soru'
          },
          {
            id: 'egitim_iky_t2',
            name: '👥 Eğitimde İnsan Kaynakları Yönetimi Test 2 (10 Soru)',
            icon: '👥',
            desc: 'İş Analizi, İş Tasarımı (Zenginleştirme/Basitleştirme), Eğitim Planlaması, Eğitim Ekonomisi, Sıfır Tabanlı Bütçe ve OAB (10 Soru • Çözümlü).',
            filterKey: 'egitim_iky_t2',
            badge: '🔥 YENİ • 10 Soru'
          },
          {
            id: 'egitim_iky_t3',
            name: '👥 Eğitimde İnsan Kaynakları Yönetimi Test 3: Pekiştirme (10 Soru)',
            icon: '👥',
            desc: 'İç/Dış Çevresel Etmenler, Personel Yönetimi–İKY, Kalite Çemberi & Akış Diyagramı, İKY İşlev/İlkeleri ve Disiplin Tutumları (10 Soru • Çözümlü).',
            filterKey: 'egitim_iky_t3',
            badge: '🔥 YENİ • 10 Soru'
          },
          {
            id: 'egitim_iky_t4',
            name: '👥 Eğitimde İnsan Kaynakları Yönetimi Test 4: Pekiştirme (10 Soru)',
            icon: '👥',
            desc: 'Örgütsel Çatışma Türleri & Stilleri, İş Tasarımı (Genişletme/Basitleştirme), Performans Yönetimi, Eğitim Planlaması ve Torba Bütçe (10 Soru • Çözümlü).',
            filterKey: 'egitim_iky_t4',
            badge: '🔥 YENİ • 10 Soru'
          },
          {
            id: 'egitim_guvenli_okul_kriz_1_eb',
            name: '🛡️ Güvenli Okul, Akran Zorbalığı ve Kriz Yönetimi Testi (16 Soru)',
            icon: '🛡️',
            desc: 'Miles Örgüt Sağlığı, Zorbalıkta Dalga Etkisi ve Önleme, Doğal Karar Verme Modeli ve Acil Kriz Yönetim Aşamaları (16 Soru • Çözümlü).',
            filterKey: 'egitim_guvenli_okul_kriz_1',
            badge: '🛡️ 16 Soru • Konu Testi'
          },
          {
            id: 'egitim_guvenli_okul_kriz_2_eb',
            name: '🛡️ Güvenli Okul ve Kriz Yönetimi Testi 2',
            icon: '🛡️',
            desc: 'Örgüt Sağlığı, Akran Zorbalığı, Doğal Karar Verme, Kriz Ekibi ve Acil Durum Tahliye Yönetimi (16 Soru • Çözümlü).',
            filterKey: 'egitim_guvenli_okul_kriz_2',
            badge: '🔥 YENİ • 16 Soru'
          },
          {
            id: 'egitim_guvenli_okul_kriz_3_eb',
            name: '🛡️ Güvenli Okul ve Kriz Yönetimi Testi 3',
            icon: '🛡️',
            desc: 'Okul Güvenliği Politikaları, Çatışma Çözümü, Psikolojik İlk Yardım ve Kriz Sonrası İyileştirme (16 Soru • Çözümlü).',
            filterKey: 'egitim_guvenli_okul_kriz_3',
            badge: '🔥 YENİ • 16 Soru'
          },
          {
            id: 'egitim_prog_okur_eb',
            name: '🎯 Program Okuryazarlığı Testi',
            icon: '🎯',
            desc: 'Eğitim Türleri, Program Çeşitleri, Posner Sınıflandırması, Felsefi Temeller ve Program Tasarımı (19 Soru • Konu Anlatımı Sunu Testi).',
            filterKey: 'egitim_program_okuryazarligi',
            badge: '19 Soru • Konu Testi'
          },
          {
            id: 'egitim_oyt_ders_3_eb',
            name: '🎓 Öğretim Teknikleri 3. Ders Soruları',
            icon: '🎓',
            desc: 'Öğretim İlkeleri (Yakından Uzağa, Yaparak Yaşayarak vb.), Sunuş & Buluş Stratejisi, Tam Öğrenme, Gagne ve Çoklu Zekâ (9 Soru • 3. Ders Özel Tarama).',
            filterKey: 'egitim_oyt_ders_3',
            badge: '9 Soru • 3. Ders'
          },
          {
            id: 'egitim_oyt_konu_eb',
            name: '🎯 Öğretim Yöntem ve Teknikleri Testi (Tümü)',
            icon: '🎯',
            desc: 'Öğretim İlkeleri, Stratejiler (Sunuş, Buluş, Araştırma), Modeller (Tam Öğrenme, Yapılandırmacılık, Çoklu Zekâ, Basamaklı) ve Teknikler (16 Soru • Konu Anlatımı Sunu Testi).',
            filterKey: 'egitim_oyt_konu_testi',
            badge: '16 Soru • Konu Testi'
          },
          {
            id: 'egitim_oyt_test_4_eb',
            name: '🎯 ÖYT Test 4: İlkeler, Düşünme Becerileri ve Stratejiler',
            icon: '🎯',
            desc: 'Öğretim İlkeleri (Somuttan Soyuta, Yakından Uzağa), Metabilişsel Düşünme, Sunuş & Buluş Stratejisi, Tam Öğrenme, Gagné ve 5E Modeli (20 Soru • Yaprak Test 04).',
            filterKey: 'egitim_oyt_test_4',
            badge: '20 Soru • Test 04'
          },
          {
            id: 'egitim_oyt_test_5_eb',
            name: '🎯 ÖYT Test 5: Öğretim Yöntemleri ve Teknikleri',
            icon: '🎯',
            desc: 'Örnek Olay, Gösterip Yaptırma, Tartışma Teknikleri (Münazara, Panel, Vızıltı 66), Mikro Öğretim, İstasyon, Harmanlanmış Öğrenme ve Tutor (20 Soru • Yaprak Test 05).',
            filterKey: 'egitim_oyt_test_5',
            badge: '20 Soru • Test 05'
          },
          {
            id: 'egitim_oyt_test_6_eb',
            name: '🌟 ÖYT Test 6: Maarif Modeli ve ÖYT Karma Tekrar Testi',
            icon: '🌟',
            desc: 'Maarif Modeli Öğrenci Profili, Erdem-Değer-Eylem Çerçevesi, Bütünlük Alanları, Eğilimler, Üst Düşünme Becerileri (KAP) ile ÖYT Kapsamlı Karma Tekrarı (24 Soru • Karma Test 06).',
            filterKey: 'egitim_oyt_test_6',
            badge: '🌟 24 Soru • Karma Test'
          },
          {
            id: 'egitim_olcme_ders_5_eb',
            name: '📊 Ölçme ve Değerlendirme 5. Ders Soruları',
            icon: '📊',
            desc: 'Ölçme Türleri, Ölçekler, Hata Türleri, Sınav Araçları ve Korelasyon Tablosu (10 Soru • 5. Ders Özel Tarama).',
            filterKey: 'egitim_olcme_ders_5',
            badge: '10 Soru • 5. Ders'
          },
          {
            id: 'egitim_oyt_olcme_karma_7_eb',
            name: '🎯 05. TYMM - Eğitim Bilimleri Soru Çözümü (ÖYT & Ölçme 15 Soru)',
            icon: '🎯',
            desc: '05. TYMM - Eğitim Bilimleri Soru Çözümü PDF (Soru 26-40): Eğitim Felsefeleri, Posner, Gagne, Tam Öğrenme, İstasyon ve Tablo/Grafik Analizleri (15 Soru • A-E Çözümlü).',
            filterKey: 'egitim_oyt_olcme_karma_7',
            badge: '📊 15 Soru • Soru 26-40'
          },
          {
            id: 'egitim_video_test_1_eb',
            name: '🎯 Eğitim Bilimleri Video Tarama Testi 1',
            icon: '🎯',
            desc: 'Temel Kavramlar: Eğitim, Öğretim, Öğrenme, Kültürleme ve Eğitimin İşlevleri (20 Soru).',
            filterKey: 'egitim_video_test_1',
            badge: '20 Soru • Video Test 1'
          },
          {
            id: 'egitim_video_test_2_eb',
            name: '🎯 Eğitim Bilimleri Video Tarama Testi 2',
            icon: '🎯',
            desc: 'Eğitim Türleri: Formal Eğitim (Örgün & Yaygın), İnformal Eğitim ve Hizmet İçi Eğitim (20 Soru).',
            filterKey: 'egitim_video_test_2',
            badge: '20 Soru • Video Test 2'
          },
          {
            id: 'egitim_video_test_3_eb',
            name: '🎯 Eğitim Bilimleri Video Tarama Testi 3',
            icon: '🎯',
            desc: 'Program Türleri (Posner: Resmî, İşlevsel, Örtük, Ekstra, Geçersiz) & Program Temelleri (20 Soru).',
            filterKey: 'egitim_video_test_3',
            badge: '20 Soru • Video Test 3'
          },
          {
            id: 'egitim_video_test_4_1_eb',
            name: '🎯 Video Tarama 4: Bölüm 1 (Felsefi Akımlar)',
            icon: '🎯',
            desc: 'Felsefe Alanları, İdealizm, Realizm, Pragmatizm, Varoluşçuluk ve Eğitim Felsefeleri (15 Soru).',
            filterKey: 'egitim_video_test_4_1',
            badge: '15 Soru • Video Test 4.1'
          },
          {
            id: 'egitim_video_test_4_2_eb',
            name: '🎯 Video Tarama 4: Bölüm 2 (İhtiyaç Belirleme)',
            icon: '🎯',
            desc: 'Program Geliştirme İhtiyaç Belirleme Yaklaşımları & Teknikleri (Delphi, DACUM vb.) (15 Soru).',
            filterKey: 'egitim_video_test_4_2',
            badge: '15 Soru • Video Test 4.2'
          },
          {
            id: 'egitim_video_test_5_eb',
            name: '🎯 Eğitim Bilimleri Video Tarama Testi 5',
            icon: '🎯',
            desc: 'Eğitimin Temelleri, Örgün & Yaygın Eğitim, Posner Program Türleri (16 Soru • 2. Video).',
            filterKey: 'egitim_video_test_5',
            badge: '16 Soru • Video Test 5'
          },
          {
            id: 'egitim_video_test_6_eb',
            name: '🎯 Eğitim Bilimleri Video Tarama Testi 6',
            icon: '🎯',
            desc: 'Eğitim Felsefeleri (Daimicilik, Esasicilik, İlerlemecilik) & İhtiyaç Belirleme (15 Soru • 2. Video).',
            filterKey: 'egitim_video_test_6',
            badge: '15 Soru • Video Test 6'
          },
          {
            id: 'egitim_video_test_7_eb',
            name: '🎯 Eğitim Bilimleri Video Tarama Testi 7',
            icon: '🎯',
            desc: 'Programın Ögeleri: Hedef Kavramı, Hedeflerin Nitelikleri, Uzak-Genel-Özel Hedefler (16 Soru • 2. Video).',
            filterKey: 'egitim_video_test_7',
            badge: '16 Soru • Video Test 7'
          },
          {
            id: 'egitim_video_test_8_eb',
            name: '🎯 Eğitim Bilimleri Video Tarama Testi 8',
            icon: '🎯',
            desc: 'Yenilenmiş Bloom Taksonomisi (Bilişsel Süreç & Bilgi Boyutu), Duyuşsal ve Devinişsel Alan (15 Soru • 2. Video).',
            filterKey: 'egitim_video_test_8',
            badge: '15 Soru • Video Test 8'
          },
          {
            id: 'ekys_2026_egitim',
            name: '2026 EKYS Eğitim Bilimleri Çıkmış Soruları',
            icon: '📜',
            desc: '2026 Mart MEB EKYS sınavında çıkmış resmî Eğitim Bilimleri soruları.',
            filterKey: 'ekys_2026_egitim',
            badge: '2026 Çıkmış'
          },
          {
            id: 'ekys_2025_egitim',
            name: '2025 EKYS Eğitim Bilimleri Çıkmış Soruları',
            icon: '📜',
            desc: '2025 MEB EKYS sınavında çıkmış resmî Eğitim Bilimleri soruları.',
            filterKey: 'ekys_2025_egitim',
            badge: '2025 Çıkmış'
          },
          {
            id: 'ekys_2024_egitim',
            name: '2024 EKYS Eğitim Bilimleri Çıkmış Soruları',
            icon: '📜',
            desc: '2024 MEB EKYS sınavında çıkmış resmî Eğitim Bilimleri soruları.',
            filterKey: 'ekys_2024_egitim',
            badge: '2024 Çıkmış'
          },
          {
            id: 'ekys_2023_egitim',
            name: '2023 EKYS Eğitim Bilimleri Çıkmış Soruları',
            icon: '📜',
            desc: '2023 MEB EKYS sınavında çıkmış resmî Eğitim Bilimleri soruları.',
            filterKey: 'ekys_2023_egitim',
            badge: '2023 Çıkmış'
          },
          {
            id: 'ekys_2022_egitim',
            name: '2022 EKYS Eğitim Bilimleri Çıkmış Soruları',
            icon: '📜',
            desc: '2022 MEB EKYS sınavında çıkmış resmî Eğitim Bilimleri soruları.',
            filterKey: 'ekys_2022_egitim',
            badge: '2022 Çıkmış'
          },
          {
            id: 'ekys_2021_egitim',
            name: '2021 EKYS Eğitim Bilimleri Çıkmış Soruları',
            icon: '📜',
            desc: '2021 MEB EKYS sınavında çıkmış resmî Eğitim Bilimleri soruları (Soru 33-40).',
            filterKey: 'ekys_2021_egitim',
            badge: '2021 Çıkmış'
          },
          {
            id: 'ekys_2020_egitim',
            name: '2020 EKYS Eğitim Bilimleri Çıkmış Soruları',
            icon: '📜',
            desc: '2020 MEB EKYS sınavında çıkmış Eğitim Bilimleri soruları (Soru 33-40).',
            filterKey: 'ekys_2020_egitim',
            badge: '2020 Çıkmış'
          },
          {
            id: 'ekys_2019_egitim',
            name: '2019 EKYS Eğitim Bilimleri Çıkmış Soruları',
            icon: '📜',
            desc: '2019 MEB EKYS sınavında çıkmış Eğitim Bilimleri soruları (Soru 33-40).',
            filterKey: 'ekys_2019_egitim',
            badge: '2019 Çıkmış'
          }
        ]
      },
      'egitim_yonetimi': {
        title: '🏫 Eğitim Yönetimi ve Denetimi (Soru 41-64)',
        desc: 'Liderlik Modelleri, Örgütsel Davranış, Okul Güvenliği, Kriz Yönetimi ve Okul Denetimi testleri:',
        items: [
          {
            id: 'egitim_iky_t1_ey',
            name: '👥 Eğitimde İnsan Kaynakları Yönetimi Test 1 (11 Soru)',
            icon: '👥',
            desc: 'Personel Yönetimi vs İKY, Kaizen, İKY İlkeleri (Kariyer, Eşitlik, Tarafsızlık) ve Örgütsel Çatışma Yönetimi (11 Soru • Çözümlü).',
            filterKey: 'egitim_iky_t1',
            badge: '🔥 YENİ • 11 Soru'
          },
          {
            id: 'egitim_iky_t2_ey',
            name: '👥 Eğitimde İnsan Kaynakları Yönetimi Test 2 (10 Soru)',
            icon: '👥',
            desc: 'İş Analizi, İş Tasarımı (Zenginleştirme/Basitleştirme), Eğitim Planlaması, Eğitim Ekonomisi, Sıfır Tabanlı Bütçe ve OAB (10 Soru • Çözümlü).',
            filterKey: 'egitim_iky_t2',
            badge: '🔥 YENİ • 10 Soru'
          },
          {
            id: 'egitim_iky_t3_ey',
            name: '👥 Eğitimde İnsan Kaynakları Yönetimi Test 3: Pekiştirme (10 Soru)',
            icon: '👥',
            desc: 'İç/Dış Çevresel Etmenler, Personel Yönetimi–İKY, Kalite Çemberi & Akış Diyagramı, İKY İşlev/İlkeleri ve Disiplin Tutumları (10 Soru • Çözümlü).',
            filterKey: 'egitim_iky_t3',
            badge: '🔥 YENİ • 10 Soru'
          },
          {
            id: 'egitim_iky_t4_ey',
            name: '👥 Eğitimde İnsan Kaynakları Yönetimi Test 4: Pekiştirme (10 Soru)',
            icon: '👥',
            desc: 'Örgütsel Çatışma Türleri & Stilleri, İş Tasarımı (Genişletme/Basitleştirme), Performans Yönetimi, Eğitim Planlaması ve Torba Bütçe (10 Soru • Çözümlü).',
            filterKey: 'egitim_iky_t4',
            badge: '🔥 YENİ • 10 Soru'
          },
          {
            id: 'egitim_yeterlilik_t1_ey',
            name: '🎯 Eğitim Yöneticilerinin Yeterlilik Alanları Test 1 (18 Soru)',
            icon: '🎯',
            desc: 'Yönetici-Lider Ayrımı, Katz Yeterlilikleri, Johari Penceresi, İletişim ve Liderlik Yaklaşımları (18 Soru • Çözümlü).',
            filterKey: 'egitim_yeterlilik_t1',
            badge: '🔥 YENİ • 18 Soru'
          },
          {
            id: 'egitim_yeterlilik_t2_ey',
            name: '🎯 Eğitim Yöneticilerinin Yeterlilik Alanları Test 2 (17 Soru)',
            icon: '🎯',
            desc: 'French & Raven Güç Kaynakları, Mentorluk, Koçluk, Akran Denetimi ve Güdümlü Liderlik Aşamaları (17 Soru • Çözümlü).',
            filterKey: 'egitim_yeterlilik_t2',
            badge: '🔥 YENİ • 17 Soru'
          },
          {
            id: 'egitim_yeterlilik_t3_ey',
            name: '🎯 Eğitim Yöneticilerinin Yeterlilik Alanları Test 3: Pekiştirme (10 Soru)',
            icon: '🎯',
            desc: 'İşgören Geliştirme Teknikleri (Günlük Tutma, Yansıtma, Evrak Sepeti), Mentörlük Aşamaları, Liderlik Kuramları ve Disiplin Türleri (10 Soru • Çözümlü).',
            filterKey: 'egitim_yeterlilik_t3',
            badge: '🔥 YENİ • 10 Soru'
          },
          {
            id: 'egitim_guvenli_okul_kriz_1',
            name: '🛡️ Güvenli Okul, Akran Zorbalığı ve Kriz Yönetimi Testi (16 Soru)',
            icon: '🛡️',
            desc: 'Miles Örgüt Sağlığı, Zorbalıkta Dalga Etkisi ve Önleme, Doğal Karar Verme Modeli ve Acil Kriz Yönetim Aşamaları (16 Soru • Çözümlü).',
            filterKey: 'egitim_guvenli_okul_kriz_1',
            badge: '🔥 YENİ • 16 Soru'
          },
          {
            id: 'egitim_guvenli_okul_kriz_2',
            name: '🛡️ Güvenli Okul ve Kriz Yönetimi Testi 2',
            icon: '🛡️',
            desc: 'Örgüt Sağlığı, Akran Zorbalığı, Doğal Karar Verme, Kriz Ekibi ve Acil Durum Tahliye Yönetimi (16 Soru • Çözümlü).',
            filterKey: 'egitim_guvenli_okul_kriz_2',
            badge: '🔥 YENİ • 16 Soru'
          },
          {
            id: 'egitim_guvenli_okul_kriz_3',
            name: '🛡️ Güvenli Okul ve Kriz Yönetimi Testi 3',
            icon: '🛡️',
            desc: 'Okul Güvenliği Politikaları, Çatışma Çözümü, Psikolojik İlk Yardım ve Kriz Sonrası İyileştirme (16 Soru • Çözümlü).',
            filterKey: 'egitim_guvenli_okul_kriz_3',
            badge: '🔥 YENİ • 16 Soru'
          },
          {
            id: 'egitim_yonetimi_kuram_1',
            name: '🏛️ Eğitim Yönetimi ve Denetimi Test 1: Örgüt Yapısı, İklim ve Süreçler',
            icon: '🏛️',
            desc: 'Örgütlenme İlkeleri, Etkililik-Verimlilik, Örgüt Kültürü, İklim, Sessizlik, Bağlılık ve Yönetim Süreçleri (17 Soru • Çözümlü).',
            filterKey: 'egitim_yonetimi_kuram_1',
            badge: '🔥 YENİ • 17 Soru • Test 1'
          },
          {
            id: 'egitim_yonetimi_kuram_2',
            name: '🏛️ Eğitim Yönetimi ve Denetimi Test 2: Karar Verme, Klasik-Neoklasik ve Motivasyon',
            icon: '🏛️',
            desc: 'Nominal Grup, Fayol, Weber Bürokrasi, X-Y Kuramı, Öz Yeterlik, Beklenti, Herzberg ve Adams Eşitlik (17 Soru • Çözümlü).',
            filterKey: 'egitim_yonetimi_kuram_2',
            badge: '🔥 YENİ • 17 Soru • Test 2'
          },
          {
            id: 'egitim_yonetimi_kuram_3',
            name: '🏛️ Eğitim Yönetimi ve Denetimi Test 3: Modern Kuramlar ve Eğitim Denetimi',
            icon: '🏛️',
            desc: 'Sistem, Durumsallık, Sibernetik, Sosyal Ağ, Bilimsel-Klinik-Sanatsal-Gelişimsel ve Farklılaştırılmış Denetim (18 Soru • Çözümlü).',
            filterKey: 'egitim_yonetimi_kuram_3',
            badge: '🔥 YENİ • 18 Soru • Test 3'
          },
          {
            id: 'egitim_yonetimi_kuram_4',
            name: '🏛️ Eğitim Yönetimi ve Denetimi Test 4: Klasik, Neoklasik & Motivasyon Kuramları',
            icon: '🆕',
            desc: 'Taylor, Fayol (Komuta Birliği), Weber Bürokrasi, Hawthorne, X-Y-Z, Maslow, Herzberg, ERG, McClelland, Bandura, Locke, Vroom & Adams (15 Soru • 2027 Özel).',
            filterKey: 'egitim_yonetimi_kuram_4',
            badge: '🔥 YENİ • 15 Soru • Test 4'
          },
          {
            id: 'ekys_2025_yonetim',
            name: '2025 EKYS Eğitim Yönetimi Çıkmış Soruları',
            icon: '📜',
            desc: '2025 MEB EKYS sınavında çıkmış resmî Eğitim Yönetimi soruları.',
            filterKey: 'ekys_2025_yonetim',
            badge: '2025 Çıkmış'
          },
          {
            id: 'ekys_2024_yonetim',
            name: '2024 EKYS Eğitim Yönetimi Çıkmış Soruları',
            icon: '📜',
            desc: '2024 MEB EKYS sınavında çıkmış resmî Eğitim Yönetimi soruları.',
            filterKey: 'ekys_2024_yonetim',
            badge: '2024 Çıkmış'
          },
          {
            id: 'ekys_2023_yonetim',
            name: '2023 EKYS Eğitim Yönetimi Çıkmış Soruları',
            icon: '📜',
            desc: '2023 MEB EKYS sınavında çıkmış resmî Eğitim Yönetimi soruları.',
            filterKey: 'ekys_2023_yonetim',
            badge: '2023 Çıkmış'
          },
          {
            id: 'ekys_2022_yonetim',
            name: '2022 EKYS Eğitim Yönetimi Çıkmış Soruları',
            icon: '📜',
            desc: '2022 MEB EKYS sınavında çıkmış resmî Eğitim Yönetimi soruları.',
            filterKey: 'ekys_2022_yonetim',
            badge: '2022 Çıkmış'
          },
          {
            id: 'ekys_2021_yonetim',
            name: '2021 EKYS Eğitim Yönetimi Çıkmış Soruları',
            icon: '📜',
            desc: '2021 MEB EKYS sınavında çıkmış resmî Eğitim Yönetimi soruları (Soru 41-64).',
            filterKey: 'ekys_2021_yonetim',
            badge: '2021 Çıkmış'
          },
          {
            id: 'ekys_2020_yonetim',
            name: '2020 EKYS Eğitim Yönetimi Çıkmış Soruları',
            icon: '📜',
            desc: '2020 MEB EKYS sınavında çıkmış Eğitim Yönetimi soruları (Soru 41-64).',
            filterKey: 'ekys_2020_yonetim',
            badge: '2020 Çıkmış'
          },
          {
            id: 'ekys_2019_yonetim',
            name: '2019 EKYS Eğitim Yönetimi Çıkmış Soruları',
            icon: '📜',
            desc: '2019 MEB EKYS sınavında çıkmış Eğitim Yönetimi soruları (Soru 41-64).',
            filterKey: 'ekys_2019_yonetim',
            badge: '2019 Çıkmış'
          }
        ]
      },
      'maarif': {
        title: '🌟 Türkiye Yüzyılı Maarif Modeli (%30 • 24 Soru)',
        desc: 'Türkiye Yüzyılı Maarif Modeli Öğrenci Profili, Temel Yaklaşım, Beceriler, Eğilimler ve Çıkmış Sorular:',
        items: [
          {
            id: 'egitim_tymm_1',
            name: '🌱 TYMM Test 1: Yetkin ve Erdemli İnsan Özellikleri',
            icon: '🌱',
            desc: 'Modelin Öğrenci Profili: Bilge, Ahlaklı, Estetik, Üretken, Sağlıklı, Cesaretli, İnisiyatif Alma ve Merhamet (16 Soru • Çözümlü).',
            filterKey: 'egitim_tymm_1',
            badge: '🌱 16 Soru • Test 1'
          },
          {
            id: 'egitim_tymm_2',
            name: '🌱 TYMM Test 2: Temel Yaklaşım ve Program Yapısı',
            icon: '🌱',
            desc: 'Bütüncül İnsan Yaklaşımı, Farklılaştırılmış Öğretim (Zenginleştirme & Destekleme), Süreç Odaklı Ölçme (15 Soru • Çözümlü).',
            filterKey: 'egitim_tymm_2',
            badge: '🌱 15 Soru • Test 2'
          },
          {
            id: 'egitim_tymm_3',
            name: '🌱 TYMM Test 3: Beceriler ve Eğilimler',
            icon: '🌱',
            desc: 'Kavramsal Beceriler (Temel, Bütünleşik, Üst Düzey Düşünme: Karar Verme, Çözümleme), Eğilimler ve SDÖ (15 Soru • Çözümlü).',
            filterKey: 'egitim_tymm_3',
            badge: '🌱 15 Soru • Test 3'
          },
          {
            id: 'egitim_tymm_4',
            name: '🌱 TYMM Test 4: Kavramsal Beceriler ve Eğilimler',
            icon: '🌱',
            desc: 'Kavramsal Beceriler (Temel, Bütünleşik, KAP Üst Düzey), Benlik, Sosyal ve Entelektüel Eğilimler, SDÖB (18 Soru • Yaprak Test 13).',
            filterKey: 'egitim_tymm_4',
            badge: '🌱 18 Soru • Test 4'
          },
          {
            id: 'egitim_tymm_5',
            name: '🌱 TYMM Test 5: Alan Becerileri ve İçerik Çerçevesi',
            icon: '🌱',
            desc: '10 Alan Becerisi (Türkçe Anlama/Anlatma, Din Tatbik/Tilavet, Bilgi İşlemsel Düşünme), Öğrenme Çıktıları ve Bilgi Türleri (18 Soru • Yaprak Test 14).',
            filterKey: 'egitim_tymm_5',
            badge: '🌱 18 Soru • Test 5'
          },
          {
            id: 'egitim_tymm_6',
            name: '🌱 TYMM Test 6: 05. TYMM Soru Çözümü - Bölüm 1 (Soru 1-25)',
            icon: '🌱',
            desc: '05. TYMM - Eğitim Bilimleri Soru Çözümü PDF (Soru 1-25): Öğrenci Profili, Beceriler, Eğilimler, Okul Temelli Planlama ve Farklılaştırılmış Öğretim (25 Soru • A-E Çözümlü).',
            filterKey: 'egitim_tymm_6',
            badge: '🌱 25 Soru • Test 6'
          },
          {
            id: 'maarif_2026',
            name: '🌟 2026 EKYS Maarif Modeli Çıkmış Soruları (Soru 41-64)',
            icon: '🌟',
            desc: '2026 Mart MEB EKYS sınavında sorulan 24 resmî Türkiye Yüzyılı Maarif Modeli sorusunun tamamı.',
            filterKey: 'maarif',
            badge: '24 Soru • Resmî Sınav'
          }
        ]
      },
      'mevzuat-soru-kampi': {
        parentKey: 'mevzuat',
        title: '🔥 Soru Kampı',
        desc: 'Mevzuat Soru Kampı mini testleri (1 Sayılı CBK — 3 Test • 51 Soru):',
        items: [
          {
            id: 'mevzuat_sk_1cbk_t1',
            name: '🔥 Soru Kampı 1: 1 Sayılı CBK — MEB Görevleri & Temel Eğitim',
            icon: '🔥',
            desc: 'MEB Görev ve Yetkileri, Merkez-Taşra Teşkilatı, Temel Eğitim, Ortaöğretim ve Din Öğretimi (17 Soru).',
            filterKey: 'mevzuat_1cbk_t1',
            badge: '17 Soru • Soru Kampı'
          },
          {
            id: 'mevzuat_sk_1cbk_t2',
            name: '🔥 Soru Kampı 2: 1 Sayılı CBK — Hizmet Birimleri & Öğretim Müdürlükleri',
            icon: '🔥',
            desc: 'Özel Eğitim, Hayat Boyu Öğrenme, Özel Öğretim, YEĞİTEK, ÖDSGM, Yükseköğretim ve AB Dış İlişkiler (17 Soru).',
            filterKey: 'mevzuat_1cbk_t2',
            badge: '17 Soru • Soru Kampı'
          },
          {
            id: 'mevzuat_sk_1cbk_t3',
            name: '🔥 Soru Kampı 3: 1 Sayılı CBK — TTKB, Teftiş Kurulu & Destek Birimleri',
            icon: '🔥',
            desc: 'Personel, Destek Hizmetleri, Bilgi İşlem, İnşaat-Emlak, TTKB, Teftiş Kurulu, SGB ve Emeklilik Hükümleri (17 Soru).',
            filterKey: 'mevzuat_1cbk_t3',
            badge: '17 Soru • Soru Kampı'
          },
          {
            id: 'mevzuat_sk_4688_peki_1',
            name: '🔥 Soru Kampı 4: 4688 Sayılı Kanun — Üyelik, Hizmet Kolları & Kuruluş',
            icon: '🤝',
            desc: 'Üyelik, Sendika Yasakları, 11 Hizmet Kolu, Kuruluş, Zorunlu Organlar ve Genel Kurul (18 Soru • A-E Çözümlü).',
            filterKey: 'mevzuat_4688_peki_1',
            badge: '🔥 YENİ • 18 Soru'
          },
          {
            id: 'mevzuat_sk_4688_peki_2',
            name: '🔥 Soru Kampı 5: 4688 Sayılı Kanun — Kurullar, 15 Mayıs & Hakem Kurulu',
            icon: '🤝',
            desc: 'Yönetim/Denetim/Disiplin Kurulları, Çekilme, Gelir-Gider, 15 Mayıs, Hakem Kurulu ve İzin Süreleri (16 Soru).',
            filterKey: 'mevzuat_4688_peki_2',
            badge: '🔥 YENİ • 16 Soru'
          },
          {
            id: 'mevzuat_sk_4688_peki_3',
            name: '🔥 Soru Kampı 6: 4688 Sayılı Kanun — Delege, Şube, Temsilci & Süreler',
            icon: '🤝',
            desc: 'Genel Kurul, Hakem Kurulu Yeter Sayısı, Delege/Şube/Temsilci Sayıları, Kapatma ve Süreler (16 Soru).',
            filterKey: 'mevzuat_4688_peki_3',
            badge: '🔥 YENİ • 16 Soru'
          },
          {
            id: 'mevzuat_sk_4688_quiz_1',
            name: '🔥 Soru Kampı 7: 4688 Sayılı Kanun — Kapsam, Tanımlar & Tüzük',
            icon: '🤝',
            desc: 'Kapsam, Amaç, Tanımlar, 11 Hizmet Kolu, Kuruluş, Tüzük, Zorunlu Organlar ve Genel Kurul (15 Soru).',
            filterKey: 'mevzuat_4688_quiz_1',
            badge: '🔥 YENİ • 15 Soru'
          },
          {
            id: 'mevzuat_sk_4688_quiz_2',
            name: '🔥 Soru Kampı 8: 4688 Sayılı Kanun — DSİ İstisnası, KPDK & Toplu Sözleşme',
            icon: '🤝',
            desc: 'Üyelik, DSİ İstisnası, Emeklilik, 400 Şube Barajı, Yasaklar, KPDK, Temsilci ve Toplu Sözleşme (15 Soru).',
            filterKey: 'mevzuat_4688_quiz_2',
            badge: '🔥 YENİ • 15 Soru'
          }
        ]
      },
      'mevzuat': {
        title: '⚖️ Mevzuat Alt Konu Testleri (Soru 65-80)',
        desc: '1982 Anayasası, MEB Temel Kanunları ve İlgili Mevzuattan dilediğiniz kanunun çıkmış sorularına ulaşın:',
        items: [
          {
            id: 'mevzuat_soru_kampi_card',
            name: '🔥 Soru Kampı',
            icon: '🔥',
            desc: 'Mevzuat Soru Kampı mini testleri — 1 Sayılı CBK (51 Soru) ve 4688 Sayılı Kanun (80 Soru) (8 Test • 131 Soru).',
            filterKey: 'mevzuat_1cbk_t1',
            targetSubtopic: 'mevzuat-soru-kampi',
            badge: '🔥 8 Test • 131 Soru'
          },
          {
            id: 'mevzuat_anayasa',
            name: '1982 T.C. Anayasası',
            icon: '📘',
            desc: 'Temel Hak ve Ödevler, Yasama, Yürütme, Yargı ve İdare Esasları.',
            filterKey: 'mevzuat_anayasa',
            targetSubtopic: 'mevzuat-anayasa-subtopics',
            badge: 'Çıkmış Sorular'
          },
          {
            id: 'mevzuat_657',
            name: '657 Sayılı Devlet Memurları Kanunu',
            icon: '📕',
            desc: 'Genel İlkeler, Ödev ve Sorumluluklar, Haklar, İzinler, Disiplin ve Cezalar.',
            filterKey: 'mevzuat_657',
            targetSubtopic: 'mevzuat-657-subtopics',
            badge: '8 Konu Testi • Çıkmış'
          },
          {
            id: 'mevzuat_1739',
            name: '1739 Sayılı Millî Eğitim Temel Kanunu',
            icon: '📙',
            desc: 'Türk Millî Eğitiminin Temel İlkeleri, Okul Kademeleri ve Öğretmenlik Mesleği.',
            filterKey: 'mevzuat_1739',
            targetSubtopic: 'mevzuat-1739-subtopics',
            badge: 'Çıkmış Sorular'
          },
          {
            id: 'mevzuat_222',
            name: '222 Sayılı İlköğretim ve Eğitim Kanunu',
            icon: '📗',
            desc: 'İlköğretim Çağı, Kayıt-Kabul, Devam Takibi, Okul Gelirleri ve Cezalar.',
            filterKey: 'mevzuat_222',
            targetSubtopic: 'mevzuat-222-subtopics',
            badge: 'Çıkmış Sorular'
          },
          {
            id: 'mevzuat_5018',
            name: '5018 Sayılı Kamu Mali Yönetimi Kanunu',
            icon: '💰',
            desc: 'Kamu Bütçesi, I–IV Cetveller, Harcama Yetkilisi, İç Kontrol ve Sayıştay Denetimi (6 Mini Test • 82 Soru + Çıkmış).',
            filterKey: 'mevzuat_5018',
            targetSubtopic: 'mevzuat-5018-subtopics',
            badge: '6 Mini Test + Çıkmış'
          },
          {
            id: 'mevzuat_4483',
            name: '4483 Sayılı Memurların Yargılanması Kanunu',
            icon: '⚖️',
            desc: 'Ön İnceleme, İzin Vermeye Yetkili Merciler ve Yargılama Usulü.',
            filterKey: 'mevzuat_4483',
            targetSubtopic: 'mevzuat-4483-subtopics',
            badge: 'Çıkmış Sorular'
          },
          {
            id: 'mevzuat_4688',
            name: '4688 Sayılı Kamu Görevlileri Sendikaları',
            icon: '🤝',
            desc: 'Sendika Kurulması, Organları, Toplu Sözleşme ve Sendikal Güvenceler.',
            filterKey: 'mevzuat_4688',
            targetSubtopic: 'mevzuat-4688-subtopics',
            badge: 'Çıkmış Sorular'
          },
          {
            id: 'mevzuat_5442',
            name: '5442 Sayılı İl İdaresi Kanunu',
            icon: '🏢',
            desc: 'Vali ve Kaymakamın Yetkileri, İl ve İlçe İdare Teşkilatı.',
            filterKey: 'mevzuat_5442',
            targetSubtopic: 'mevzuat-5442-subtopics',
            badge: 'Çıkmış Sorular'
          },
          {
            id: 'mevzuat_3071',
            name: '3071 Sayılı Dilekçe Hakkı Kanunu',
            icon: '📄',
            desc: 'Dilekçe Hakkının Kullanımı, Başvuru ve Cevap Verme Süreleri.',
            filterKey: 'mevzuat_3071',
            targetSubtopic: 'mevzuat-3071-subtopics',
            badge: 'Çıkmış Sorular'
          },
          {
            id: 'mevzuat_1cbk',
            name: '1 Sayılı CBK (Millî Eğitim Bakanlığı)',
            icon: '🏛️',
            desc: 'MEB Hizmet Birimleri, Görev ve Yetkileri ve Teşkilat Yapısı.',
            filterKey: 'mevzuat_1cbk',
            targetSubtopic: 'mevzuat-1cbk-subtopics',
            badge: 'Çıkmış Sorular'
          },
          {
            id: 'ekys_2026_mevzuat_card',
            name: '2026 EKYS Mevzuat Çıkmış Testi',
            icon: '⚖️',
            desc: '2026 Mart MEB EKYS sınavındaki tüm mevzuat soruları (Soru 65-80).',
            filterKey: 'ekys_2026_mevzuat_all',
            badge: '16 Soru • 2026 Çıkmış'
          },
          {
            id: 'ekys_2025_mevzuat_card',
            name: '2025 EKYS Mevzuat Çıkmış Testi',
            icon: '⚖️',
            desc: '2025 MEB EKYS sınavındaki tüm mevzuat soruları (Soru 65-80).',
            filterKey: 'ekys_2025_mevzuat_all',
            badge: '16 Soru • 2025 Çıkmış'
          },
          {
            id: 'ekys_2024_mevzuat_card',
            name: '2024 EKYS Mevzuat Çıkmış Testi',
            icon: '⚖️',
            desc: '2024 MEB EKYS sınavındaki tüm mevzuat soruları (Soru 65-80).',
            filterKey: 'ekys_2024_mevzuat_all',
            badge: '16 Soru • 2024 Çıkmış'
          },
          {
            id: 'ekys_2023_mevzuat_card',
            name: '2023 EKYS Mevzuat Çıkmış Testi',
            icon: '⚖️',
            desc: '2023 MEB EKYS sınavındaki tüm mevzuat soruları (Soru 65-80).',
            filterKey: 'ekys_2023_mevzuat_all',
            badge: '16 Soru • 2023 Çıkmış'
          },
          {
            id: 'ekys_2022_mevzuat_card',
            name: '2022 EKYS Mevzuat Çıkmış Testi',
            icon: '⚖️',
            desc: '2022 MEB EKYS sınavındaki tüm mevzuat soruları (Soru 65-80).',
            filterKey: 'ekys_2022_mevzuat_all',
            badge: '16 Soru • 2022 Çıkmış'
          },
          {
            id: 'ekys_2021_mevzuat_card',
            name: '2021 EKYS Mevzuat Çıkmış Testi',
            icon: '⚖️',
            desc: '2021 MEB EKYS sınavındaki tüm mevzuat soruları (Soru 65-80).',
            filterKey: 'ekys_2021_mevzuat_all',
            badge: '16 Soru • 2021 Çıkmış'
          },
          {
            id: 'ekys_2020_mevzuat_card',
            name: '2020 EKYS Mevzuat Çıkmış Testi',
            icon: '⚖️',
            desc: '2020 MEB EKYS sınavındaki tüm mevzuat soruları (Soru 65-80).',
            filterKey: 'ekys_2020_mevzuat_all',
            badge: '16 Soru • 2020 Çıkmış'
          },
          {
            id: 'ekys_2019_mevzuat_card',
            name: '2019 EKYS Mevzuat Çıkmış Testi',
            icon: '⚖️',
            desc: '2019 MEB EKYS sınavındaki tüm mevzuat soruları (Soru 65-80).',
            filterKey: 'ekys_2019_mevzuat_all',
            badge: '16 Soru • 2019 Çıkmış'
          }
        ]
      },
      'mevzuat-anayasa-subtopics': {
        parentKey: 'mevzuat',
        title: '📘 1982 T.C. Anayasası Çıkmış & Konu Testleri',
        desc: '1982 Anayasası ile ilgili konu tarama ve çıkmış sınav soruları:',
        items: [
          {
            id: 'anayasa_video_tarama_1',
            name: '🌟 1982 Anayasası Video Konu Tarama Testi (21 Soru)',
            icon: '⚖️',
            desc: 'Genel Esaslar, Cumhuriyetin Nitelikleri, Normlar Hiyerarşisi ve Eşitlik İlkesi (Madde 1-11).',
            filterKey: 'anayasa_video_tarama_1',
            badge: '21 Soru • Konu Testi'
          },
          {
            id: 'anayasa_2027_test_1',
            name: '⚖️ 1982 Anayasası Test 1: Genel Esaslar & Temel İlkeler',
            icon: '⚖️',
            desc: 'Başlangıç Hükümleri, Değiştirilemez Maddeler (1-4), Devletin Nitelikleri ve Temel Haklar (20 Soru • 2027 Özel).',
            filterKey: 'anayasa_2027_test_1',
            badge: '20 Soru • 2027 Test 1'
          },
          {
            id: 'anayasa_2027_test_2',
            name: '⚖️ 1982 Anayasası Test 2: Temel İlkeler, Anayasa Tarihi & Siyasi Partiler',
            icon: '⚖️',
            desc: '1982 Yenilikleri, Anayasa Türleri, Başlangıç & 4. Madde Korunumu, Eşitlik ve Siyasi Partiler (20 Soru • 2027 Özel).',
            filterKey: 'anayasa_2027_test_2',
            badge: '20 Soru • 2027 Test 2'
          },
          {
            id: 'anayasa_2027_test_3',
            name: '⚖️ 1982 Anayasası Test 3: TBMM ve Yasama Yetkisi',
            icon: '⚖️',
            desc: 'Yasama Yetkisinin Özellikleri, TBMM Görev ve Yetkileri, Kanun Teklif ve Kabul Usulü (17 Soru • 2027 Özel).',
            filterKey: 'anayasa_2027_test_3',
            badge: '17 Soru • 2027 Test 3'
          },
          {
            id: 'anayasa_2027_test_4',
            name: '⚖️ 1982 Anayasası Test 4: Milletvekilliği Statüsü & Meclis İşleyişi',
            icon: '⚖️',
            desc: 'Adaylık Şartları, Yasama Dokunulmazlığı & Sorumsuzluğu, Meclis Toplantı ve Karar Yeter Sayıları (20 Soru • 2027 Özel).',
            filterKey: 'anayasa_2027_test_4',
            badge: '20 Soru • 2027 Test 4'
          },
          {
            id: 'anayasa_2027_test_5_1',
            name: '⚖️ 1982 Anayasası Test 5.1: TBMM Yasama, Seçim İlkeleri & Meclis Düzeni',
            icon: '⚖️',
            desc: 'Parti Grupları, Seçim İlkeleri, Yasama Sorumsuzluğu, Karar ve Toplantı Sayıları (20 Soru • 2027 Özel).',
            filterKey: 'anayasa_2027_test_5_1',
            badge: '20 Soru • 2027 Test 5.1'
          },
          {
            id: 'anayasa_2027_test_5_2',
            name: '⚖️ 1982 Anayasası Test 5.2: TBMM Denetim Yolları, Yüce Divan & Kanunlaşma',
            icon: '⚖️',
            desc: 'Yazılı Soru, Meclis Soruşturması, Yüce Divan, Bütçe ve Kanun Kabul Süreçleri (20 Soru • 2027 Özel).',
            filterKey: 'anayasa_2027_test_5_2',
            badge: '20 Soru • 2027 Test 5.2'
          },
          {
            id: 'anayasa_2027_test_6_1',
            name: '⚖️ 1982 Anayasası Test 6.1: Temel Hakların Sınıflandırılması',
            icon: '🆕',
            desc: 'Negatif, Pozitif ve Aktif Statü Hakları; Kişi, Sosyal-Ekonomik ve Siyasi Haklar Ayrımı (16 Soru • 2027 Özel).',
            filterKey: 'anayasa_2027_test_6_1',
            badge: '16 Soru • Test 6.1'
          },
          {
            id: 'anayasa_2027_test_6_2',
            name: '⚖️ 1982 Anayasası Test 6.2: Temel Hakların Sınırlandırılması, Durdurulması & Vatandaşlık',
            icon: '🆕',
            desc: 'Olağan ve Olağanüstü Dönem Sınırlandırma, Çekirdek Haklar, Özel Sınırlama Sebepleri ve Türk Vatandaşlığı (15 Soru • 2027 Özel).',
            filterKey: 'anayasa_2027_test_6_2',
            badge: '15 Soru • Test 6.2'
          },
          {
            id: 'anayasa_2027_test_6_3',
            name: '⚖️ 1982 Anayasası Test 6.3: Kamu Denetçiliği (KDK), Seçim İlkeleri & Siyasi Partiler',
            icon: '🆕',
            desc: 'Kamu Başdenetçisi (KDK) Seçimi ve Görev Alanı, Seçmen Olma Şartları ve Siyasi Partiler Hukuku (16 Soru • 2027 Özel).',
            filterKey: 'anayasa_2027_test_6_3',
            badge: '16 Soru • Test 6.3'
          },
          {
            id: 'anayasa_2027_test_7_1',
            name: '⚖️ 1982 Anayasası Test 7.1: Cumhurbaşkanlığı, Seçimi ve Yürütme Yetkisi',
            icon: '🆕',
            desc: 'Cumhurbaşkanı Seçilme Yeterliliği, Vekâlet, OHAL, MGK, DDK ve Yönetmelikler (21 Soru • 2027 Özel).',
            filterKey: 'anayasa_2027_test_7_1',
            badge: '🔥 YENİ • 21 Soru • Test 7.1'
          },
          {
            id: 'anayasa_2027_test_7_2',
            name: '⚖️ 1982 Anayasası Test 7.2: Olağanüstü Hâl, CBK, Bakanlıklar ve Bağlı Kurumlar',
            icon: '🆕',
            desc: 'Başkomutanlık, Bütçe, CBK Rejimi, Bakanlıklar, Üst Kademe Atamaları ve Bağlı Kuruluşlar (20 Soru • 2027 Özel).',
            filterKey: 'anayasa_2027_test_7_2',
            badge: '🔥 YENİ • 20 Soru • Test 7.2'
          },
          {
            id: 'anayasa_2027_test_7_3',
            name: '⚖️ 1982 Anayasası Test 7.3: MGK, DDK, Yüce Divan ve Yürütme İşlemleri',
            icon: '🆕',
            desc: 'Yüce Divan Süreci, MGK, DDK, Yasama-Yürütme İşlemleri ve Meclis İçi/Dışı Atamalar (20 Soru • 2027 Özel).',
            filterKey: 'anayasa_2027_test_7_3',
            badge: '🔥 YENİ • 20 Soru • Test 7.3'
          },
          {
            id: 'anayasa_2027_test_8_1',
            name: '⚖️ 1982 Anayasası Test 8.1: Yargının Bağımsızlığı ve Yargı Kolları',
            icon: '🆕',
            desc: 'Yargı Yetkisi, Hâkimlik-Savcılık Teminatı, Adli/İdari Yargı ve Uyuşmazlık Mahkemesi (15 Soru • 2027 Özel).',
            filterKey: 'anayasa_2027_test_8_1',
            badge: '🔥 YENİ • 15 Soru • Test 8.1'
          },
          {
            id: 'anayasa_2027_test_8_2',
            name: '⚖️ 1982 Anayasası Test 8.2: Anayasa Mahkemesinin Yapısı ve Bireysel Başvuru',
            icon: '🆕',
            desc: 'AYM Üye Seçimi (15 Üye), Görev Süresi, Bölümler ve Bireysel Başvuru Usulü (15 Soru • 2027 Özel).',
            filterKey: 'anayasa_2027_test_8_2',
            badge: '🔥 YENİ • 15 Soru • Test 8.2'
          },
          {
            id: 'anayasa_2027_test_8_3',
            name: '⚖️ 1982 Anayasası Test 8.3: Anayasa Değişikliği Usulü',
            icon: '🆕',
            desc: 'Teklif ve Kabul Çoğunlukları (200/360/400), Serinleme Süresi, Halkoylaması ve Şekil Denetimi (15 Soru • 2027 Özel).',
            filterKey: 'anayasa_2027_test_8_3',
            badge: '🔥 YENİ • 15 Soru • Test 8.3'
          },
          {
            id: 'anayasa_2027_test_8_4',
            name: '⚖️ 1982 Anayasası Test 8.4: Soyut ve Somut Norm Denetimi',
            icon: '🆕',
            desc: 'İptal Davası (10/60 Gün), İtiraz Yolu (5 Ay / 10 Yıl) ve Esas/Şekil Denetimi Farkları (15 Soru • 2027 Özel).',
            filterKey: 'anayasa_2027_test_8_4',
            badge: '🔥 YENİ • 15 Soru • Test 8.4'
          },
          {
            id: 'anayasa_2027_test_8_5',
            name: '⚖️ 1982 Anayasası Test 8.5: Yüce Divan ve Anayasa Mahkemesi Kararları',
            icon: '🆕',
            desc: 'Yüce Divanda Yargılananlar, Yeniden İnceleme, Siyasi Parti Kapatma ve AYM Kararlarının Etkisi (15 Soru • 2027 Özel).',
            filterKey: 'anayasa_2027_test_8_5',
            badge: '🔥 YENİ • 15 Soru • Test 8.5'
          },
          {
            id: 'anayasa_2027_test_8_6',
            name: '⚖️ 1982 Anayasası Test 8.6: Yüksek Mahkemeler ve Sayıştay',
            icon: '🆕',
            desc: 'Yargıtay, Danıştay, Uyuşmazlık Mahkemesi ve Sayıştayın Yapısı ile Görevleri (15 Soru • 2027 Özel).',
            filterKey: 'anayasa_2027_test_8_6',
            badge: '🔥 YENİ • 15 Soru • Test 8.6'
          },
          {
            id: 'anayasa_2027_test_8_7',
            name: '⚖️ 1982 Anayasası Test 8.7: Hâkimler ve Savcılar Kurulu (HSK) ve Yargı Denetimi',
            icon: '🆕',
            desc: 'HSK Yapısı (13 Üye), Yargı Yolu Kapalı İşlemler, YAŞ Kararları ve İnkılap Kanunları (10 Soru • 2027 Özel).',
            filterKey: 'anayasa_2027_test_8_7',
            badge: '🔥 YENİ • 10 Soru • Test 8.7'
          },
          {
            id: 'anayasa_2027_test_9_1',
            name: '⚖️ 1982 Anayasası Test 9.1: Yürütme Genel Tekrar – 1',
            icon: '🆕',
            desc: 'Cumhurbaşkanı Seçimi, Adaylık, Yetki ve Görevler, Üst Kademe Atamaları ve Yürütme Esasları (15 Soru • 2027 Özel).',
            filterKey: 'anayasa_2027_test_9_1',
            badge: '🔥 YENİ • 15 Soru • Test 9.1'
          },
          {
            id: 'anayasa_2027_test_9_2',
            name: '⚖️ 1982 Anayasası Test 9.2: Yürütme (OHAL/CBK) ve Yargıya Giriş',
            icon: '🆕',
            desc: 'Olağanüstü Hâl Sebepleri, CBK Sınırları, MGK/DDK ve Anayasa Mahkemesi Yapısına Giriş (15 Soru • 2027 Özel).',
            filterKey: 'anayasa_2027_test_9_2',
            badge: '🔥 YENİ • 15 Soru • Test 9.2'
          },
          {
            id: 'anayasa_2027_test_9_3',
            name: '⚖️ 1982 Anayasası Test 9.3: Yargı Genel Tekrar (AYM ve Yüksek Mahkemeler)',
            icon: '🆕',
            desc: 'AYM İptal ve Ret Kararları, Somut/Soyut Norm Denetimi, Yargıtay, Danıştay, Uyuşmazlık ve HSK (15 Soru • 2027 Özel).',
            filterKey: 'anayasa_2027_test_9_3',
            badge: '🔥 YENİ • 15 Soru • Test 9.3'
          },
          {
            id: 'anayasa_2027_test_9_4',
            name: '🏛️ 1982 Anayasası Test 9.4: Türk İdare Sistemi ve Mahallî İdareler',
            icon: '🆕',
            desc: 'Merkezden/Yerinden Yönetim, İdari Vesayet, Anayasa m. 127, 5393 Belediye, 5216 Büyükşehir, Mahalle ve Köy Kanunu (15 Soru • 2027 Özel).',
            filterKey: 'anayasa_2027_test_9_4',
            badge: '🔥 YENİ • 15 Soru • Test 9.4'
          },
          {
            id: 'anayasa_2027_deneme_1',
            name: '📝 1982 Anayasası 2027 Deneme 1 (10 Soru)',
            icon: '🆕',
            desc: 'Genel Esaslar, Temel Haklar, Yasama, Yürütme, MGK, CBK, Yargı ve İdare Karma Deneme Sınavı (10 Soru • 2027 Özel).',
            filterKey: 'anayasa_2027_deneme_1',
            badge: '🔥 YENİ • 10 Soru • Deneme 1'
          },
          {
            id: 'anayasa_2027_deneme_2',
            name: '📝 1982 Anayasası 2027 Deneme 2 (20 Soru)',
            icon: '🆕',
            desc: 'Temel İlkeler, TBMM, Cumhurbaşkanlığı, Yargı Kolları, İdare Hukuku ve 5216 Büyükşehir Karma Denemesi (20 Soru • 2027 Özel).',
            filterKey: 'anayasa_2027_deneme_2',
            badge: '🔥 YENİ • 20 Soru • Deneme 2'
          },
          {
            id: 'ekys_2026_mevzuat_anayasa',
            name: '2026 EKYS Anayasa Çıkmış Soruları',
            icon: '📜',
            desc: '2026 Mart MEB EKYS Anayasa Hukuku soruları ve çözümleri.',
            filterKey: 'ekys_2026_mevzuat_anayasa',
            badge: '2026 Çıkmış'
          },
          {
            id: 'ekys_2025_mevzuat_anayasa',
            name: '2025 EKYS Anayasa Çıkmış Soruları',
            icon: '📜',
            desc: '2025 MEB EKYS Anayasa Hukuku soruları ve çözümleri.',
            filterKey: 'ekys_2025_mevzuat_anayasa',
            badge: '2025 Çıkmış'
          },
          {
            id: 'ekys_2024_mevzuat_anayasa',
            name: '2024 EKYS Anayasa Çıkmış Soruları',
            icon: '📜',
            desc: '2024 MEB EKYS Anayasa Hukuku soruları ve çözümleri (Soru 65-66).',
            filterKey: 'ekys_2024_mevzuat_anayasa',
            badge: '2024 Çıkmış'
          },
          {
            id: 'ekys_2023_mevzuat_anayasa',
            name: '2023 EKYS Anayasa Çıkmış Soruları',
            icon: '📜',
            desc: '2023 MEB EKYS Anayasa Hukuku soruları ve çözümleri (Soru 65-66).',
            filterKey: 'ekys_2023_mevzuat_anayasa',
            badge: '2023 Çıkmış'
          }
        ]
      },
      'mevzuat-657-subtopics': {
        parentKey: 'mevzuat',
        title: '📕 657 Sayılı DMK Çıkmış & Konu Testleri',
        desc: '657 sayılı Devlet Memurları Kanunu 2027 güncel konu testleri (8 Mini Test • 111 Soru) ve çıkmış sınav soruları:',
        items: [
          {
            id: 'mevzuat_657_t1',
            name: '📕 657 Sayılı DMK Test 1: Kapsam, Temel İlkeler, İstihdam, Haklar ve Ödevler',
            icon: '🆕',
            desc: 'Kanun Kapsamı (m.1), Sınıflandırma-Kariyer-Liyakat, İstihdam Şekilleri, Genel Haklar ve Ödevler (16 Soru • 2027 Özel).',
            filterKey: 'mevzuat_657_t1',
            badge: '🔥 YENİ • 16 Soru • Test 1'
          },
          {
            id: 'mevzuat_657_t2',
            name: '📕 657 Sayılı DMK Test 2: Hizmet Sınıfları, Giriş Derece/Kademeleri ve Alınma',
            icon: '🆕',
            desc: 'Öğrenim Durumuna Göre Giriş Derece/Kademeleri (m.36), Yaş ve Genel Şartlar, Staj/Hizmet Değerlendirmesi (14 Soru • 2027 Özel).',
            filterKey: 'mevzuat_657_t2',
            badge: '🔥 YENİ • 14 Soru • Test 2'
          },
          {
            id: 'mevzuat_657_t3',
            name: '📕 657 Sayılı DMK Test 3: Adaylık, İşe Başlama, Kademe ve Derece Yükselmesi',
            icon: '🆕',
            desc: 'Adaylık Süresi ve Yemin, İstisnai Memurluklar, Atamada İşe Başlama Süreleri, Kademe/Derece İlerlemesi (13 Soru • 2027 Özel).',
            filterKey: 'mevzuat_657_t3',
            badge: '🔥 YENİ • 13 Soru • Test 3'
          },
          {
            id: 'mevzuat_657_t4',
            name: '📕 657 Sayılı DMK Test 4: Dış Görev, Askerlik, Çekilme ve Sona Erme',
            icon: '🆕',
            desc: 'Yurt Dışı Görevlendirme, Askerlik Dönüşü, Kadrosu Kaldırılanlar, Çekilme ve Yeniden Atanma Süreleri (14 Soru • 2027 Özel).',
            filterKey: 'mevzuat_657_t4',
            badge: '🔥 YENİ • 14 Soru • Test 4'
          },
          {
            id: 'mevzuat_657_t5',
            name: '📕 657 Sayılı DMK Test 5: Çalışma Saatleri, Yıllık, Analık, Doğum ve Mazeret İzinleri',
            icon: '🆕',
            desc: 'Haftalık 40 Saat, Yıllık İzinler, 2026 Güncel Analık (8+16 Hafta) Hesaplamaları, Süt ve Mazeret İzinleri (15 Soru • 2027 Özel).',
            filterKey: 'mevzuat_657_t5',
            badge: '🔥 YENİ • 15 Soru • Test 5'
          },
          {
            id: 'mevzuat_657_t6',
            name: '📕 657 Sayılı DMK Test 6: Hastalık, Refakat, Aylıksız İzinler, Özlük ve Mali Haklar',
            icon: '🆕',
            desc: 'Hastalık (18/12 Ay), Refakat, Aylıksız İzinler, Özlük Dosyası, Üstün Başarı Ödülü ve Aile/Çocuk Yardımı (14 Soru • 2027 Özel).',
            filterKey: 'mevzuat_657_t6',
            badge: '🔥 YENİ • 14 Soru • Test 6'
          },
          {
            id: 'mevzuat_657_t7',
            name: '📕 657 Sayılı DMK Test 7: Disiplin Cezaları – I (Uyarma, Kınama ve Temel Fiiller)',
            icon: '🆕',
            desc: 'Uyarma, Kınama, Aylıktan Kesme ve Temel Disiplin Fiillerinin Karşılaştırmalı Analizi (13 Soru • 2027 Özel).',
            filterKey: 'mevzuat_657_t7',
            badge: '🔥 YENİ • 13 Soru • Test 7'
          },
          {
            id: 'mevzuat_657_t8',
            name: '📕 657 Sayılı DMK Test 8: Disiplin Cezaları – II (Kademe Durdurma, Usul ve Zamanaşımı)',
            icon: '🆕',
            desc: 'Aylıktan Kesme, Kademe İlerlemesinin Durdurulması, Yüksek Disiplin Kurulu, İtiraz, Zamanaşımı ve Mal Bildirimi (12 Soru • 2027 Özel).',
            filterKey: 'mevzuat_657_t8',
            badge: '🔥 YENİ • 12 Soru • Test 8'
          },
          {
            id: 'ekys_2026_mevzuat_657',
            name: '2026 EKYS 657 Çıkmış Soruları',
            icon: '📜',
            desc: '2026 Mart MEB EKYS 657 DMK soruları ve çözümleri.',
            filterKey: 'ekys_2026_mevzuat_657',
            badge: '2026 Çıkmış'
          },
          {
            id: 'ekys_2025_mevzuat_657',
            name: '2025 EKYS 657 Çıkmış Soruları',
            icon: '📜',
            desc: '2025 MEB EKYS 657 DMK soruları ve çözümleri.',
            filterKey: 'ekys_2025_mevzuat_657',
            badge: '2025 Çıkmış'
          },
          {
            id: 'ekys_2024_mevzuat_657',
            name: '2024 EKYS 657 Çıkmış Soruları',
            icon: '📜',
            desc: '2024 MEB EKYS 657 DMK soruları ve çözümleri (Soru 67-68).',
            filterKey: 'ekys_2024_mevzuat_657',
            badge: '2024 Çıkmış'
          },
          {
            id: 'ekys_2023_mevzuat_657',
            name: '2023 EKYS 657 Çıkmış Soruları',
            icon: '📜',
            desc: '2023 MEB EKYS 657 DMK soruları ve çözümleri (Soru 67-68, 80).',
            filterKey: 'ekys_2023_mevzuat_657',
            badge: '2023 Çıkmış'
          },
          {
            id: 'ekys_2022_mevzuat_657',
            name: '2022 EKYS 657 Çıkmış Soruları',
            icon: '📜',
            desc: '2022 MEB EKYS 657 DMK soruları ve çözümleri (Soru 67-68, 80).',
            filterKey: 'ekys_2022_mevzuat_657',
            badge: '2022 Çıkmış'
          }
        ]
      },
      'mevzuat-1739-subtopics': {
        parentKey: 'mevzuat',
        title: '📙 1739 Sayılı Millî Eğitim Temel Kanunu Testleri',
        desc: '1739 sayılı Millî Eğitim Temel Kanunu ile ilgili çıkmış sınav soruları:',
        items: [
          {
            id: 'ekys_2026_mevzuat_1739',
            name: '2026 EKYS 1739 Çıkmış Soruları',
            icon: '📜',
            desc: '2026 Mart MEB EKYS 1739 Millî Eğitim Temel Kanunu soruları.',
            filterKey: 'ekys_2026_mevzuat_1739',
            badge: '2026 Çıkmış'
          },
          {
            id: 'ekys_2025_mevzuat_1739',
            name: '2025 EKYS 1739 Çıkmış Soruları',
            icon: '📜',
            desc: '2025 MEB EKYS 1739 Millî Eğitim Temel Kanunu soruları.',
            filterKey: 'ekys_2025_mevzuat_1739',
            badge: '2025 Çıkmış'
          },
          {
            id: 'ekys_2024_mevzuat_1739',
            name: '2024 EKYS 1739 Çıkmış Soruları',
            icon: '📜',
            desc: '2024 MEB EKYS 1739 Millî Eğitim Temel Kanunu soruları (Soru 69-70).',
            filterKey: 'ekys_2024_mevzuat_1739',
            badge: '2024 Çıkmış'
          },
          {
            id: 'ekys_2023_mevzuat_1739',
            name: '2023 EKYS 1739 Çıkmış Soruları',
            icon: '📜',
            desc: '2023 MEB EKYS 1739 Millî Eğitim Temel Kanunu soruları (Soru 69-70).',
            filterKey: 'ekys_2023_mevzuat_1739',
            badge: '2023 Çıkmış'
          },
          {
            id: 'ekys_2022_mevzuat_1739',
            name: '2022 EKYS 1739 Çıkmış Soruları',
            icon: '📜',
            desc: '2022 MEB EKYS 1739 Millî Eğitim Temel Kanunu soruları (Soru 69-70).',
            filterKey: 'ekys_2022_mevzuat_1739',
            badge: '2022 Çıkmış'
          }
        ]
      },
      'mevzuat-222-subtopics': {
        parentKey: 'mevzuat',
        title: '📗 222 Sayılı İlköğretim ve Eğitim Kanunu Testleri',
        desc: '222 sayılı İlköğretim ve Eğitim Kanunu ile ilgili çıkmış sınav soruları:',
        items: [
          {
            id: 'ekys_2026_mevzuat_222',
            name: '2026 EKYS 222 Çıkmış Soruları',
            icon: '📜',
            desc: '2026 Mart MEB EKYS 222 İlköğretim Kanunu soruları.',
            filterKey: 'ekys_2026_mevzuat_222',
            badge: '2026 Çıkmış'
          },
          {
            id: 'ekys_2025_mevzuat_222',
            name: '2025 EKYS 222 Çıkmış Soruları',
            icon: '📜',
            desc: '2025 MEB EKYS 222 İlköğretim Kanunu soruları.',
            filterKey: 'ekys_2025_mevzuat_222',
            badge: '2025 Çıkmış'
          },
          {
            id: 'ekys_2024_mevzuat_222',
            name: '2024 EKYS 222 Çıkmış Soruları',
            icon: '📜',
            desc: '2024 MEB EKYS 222 İlköğretim Kanunu soruları (Soru 71-72).',
            filterKey: 'ekys_2024_mevzuat_222',
            badge: '2024 Çıkmış'
          },
          {
            id: 'ekys_2023_mevzuat_222',
            name: '2023 EKYS 222 Çıkmış Soruları',
            icon: '📜',
            desc: '2023 MEB EKYS 222 İlköğretim Kanunu soruları (Soru 71-72).',
            filterKey: 'ekys_2023_mevzuat_222',
            badge: '2023 Çıkmış'
          },
          {
            id: 'ekys_2022_mevzuat_222',
            name: '2022 EKYS 222 Çıkmış Soruları',
            icon: '📜',
            desc: '2022 MEB EKYS 222 İlköğretim Kanunu soruları (Soru 71-72).',
            filterKey: 'ekys_2022_mevzuat_222',
            badge: '2022 Çıkmış'
          }
        ]
      },
      'mevzuat-5018-subtopics': {
        parentKey: 'mevzuat',
        title: '💰 5018 Sayılı Kamu Mali Yönetimi Kanunu Testleri',
        desc: '5018 sayılı Kamu Malî Yönetimi ve Kontrol Kanunu 2027 güncel konu testleri (6 Mini Test • 82 Soru) ve çıkmış sınav soruları:',
        items: [
          {
            id: 'mevzuat_5018_t1',
            name: '💰 5018 Sayılı Kanun Test 1: Kapsam, Temel İlkeler & Sorumluluk',
            icon: '📘',
            desc: 'Amaç, kapsam, temel kavramlar, mali saydamlık ve hesap verme sorumluluğu (14 Soru).',
            filterKey: 'mevzuat_5018_t1',
            badge: '2027 Yeni • 14 Soru'
          },
          {
            id: 'mevzuat_5018_t2',
            name: '💰 5018 Sayılı Kanun Test 2: I–IV Sayılı Cetveller & Bütçe Türleri',
            icon: '📊',
            desc: 'Genel, özel, DDK ve sosyal güvenlik bütçeleri ile cetvel kapsamları (14 Soru).',
            filterKey: 'mevzuat_5018_t2',
            badge: '2027 Yeni • 14 Soru'
          },
          {
            id: 'mevzuat_5018_t3',
            name: '💰 5018 Sayılı Kanun Test 3: Bütçe Süreci, Ödenek & Yüklenme',
            icon: '📅',
            desc: 'OVP, bütçe hazırlama/görüşme takvimi, ödenek aktarma, yedek/örtülü ödenek ve yüklenme (14 Soru).',
            filterKey: 'mevzuat_5018_t3',
            badge: '2027 Yeni • 14 Soru'
          },
          {
            id: 'mevzuat_5018_t4',
            name: '💰 5018 Sayılı Kanun Test 4: Harcama Yetkilisi, Gerçekleştirme & Muhasebe',
            icon: '👥',
            desc: 'Üst yönetici, harcama talimatı, gerçekleştirme görevlisi, muhasebe yetkilisi ve DMSK (14 Soru).',
            filterKey: 'mevzuat_5018_t4',
            badge: '2027 Yeni • 14 Soru'
          },
          {
            id: 'mevzuat_5018_t5',
            name: '💰 5018 Sayılı Kanun Test 5: Faaliyet Raporları, Kesin Hesap & İstatistik',
            icon: '📑',
            desc: 'Birim/idare faaliyet raporları, kesin hesap kanunu, genel uygunluk bildirimi ve malî istatistikler (13 Soru).',
            filterKey: 'mevzuat_5018_t5',
            badge: '2027 Yeni • 13 Soru'
          },
          {
            id: 'mevzuat_5018_t6',
            name: '💰 5018 Sayılı Kanun Test 6: İç Kontrol, İç Denetim, Sayıştay & Kamu Zararı',
            icon: '🔍',
            desc: 'Ön malî kontrol, iç denetim, İDKK, Sayıştay dış denetimi, kamu zararı ve zamanaşımı (13 Soru).',
            filterKey: 'mevzuat_5018_t6',
            badge: '2027 Yeni • 13 Soru'
          },
          {
            id: 'mevzuat_5018_t7',
            name: '🔥 5018 Sayılı Kanun Test 7: Pekiştirme & Bitirme Testi (20 Özgün Soru)',
            icon: '🏆',
            desc: 'Malî istatistikler, ertesi yıla yüklenme, FATİH 15 yıl, ödenek üstü para cezası (2 katı), taşınmaz satış/tahsis ve stratejik plan (20 Benzersiz Soru).',
            filterKey: 'mevzuat_5018_t7',
            badge: '🔥 YENİ • 20 Soru'
          },
          {
            id: 'ekys_2026_mevzuat_5018',
            name: '2026 EKYS 5018 Çıkmış Soruları',
            icon: '📜',
            desc: '2026 Mart MEB EKYS 5018 Kamu Mali Yönetimi soruları.',
            filterKey: 'ekys_2026_mevzuat_5018',
            badge: '2026 Çıkmış'
          },
          {
            id: 'ekys_2025_mevzuat_5018',
            name: '2025 EKYS 5018 Çıkmış Soruları',
            icon: '📜',
            desc: '2025 MEB EKYS 5018 Kamu Mali Yönetimi soruları.',
            filterKey: 'ekys_2025_mevzuat_5018',
            badge: '2025 Çıkmış'
          },
          {
            id: 'ekys_2024_mevzuat_5018',
            name: '2024 EKYS 5018 Çıkmış Soruları',
            icon: '📜',
            desc: '2024 MEB EKYS 5018 Kamu Mali Yönetimi soruları (Soru 73).',
            filterKey: 'ekys_2024_mevzuat_5018',
            badge: '2024 Çıkmış'
          },
          {
            id: 'ekys_2023_mevzuat_5018',
            name: '2023 EKYS 5018 Çıkmış Soruları',
            icon: '📜',
            desc: '2023 MEB EKYS 5018 Kamu Mali Yönetimi soruları (Soru 73).',
            filterKey: 'ekys_2023_mevzuat_5018',
            badge: '2023 Çıkmış'
          },
          {
            id: 'ekys_2022_mevzuat_5018',
            name: '2022 EKYS 5018 Çıkmış Soruları',
            icon: '📜',
            desc: '2022 MEB EKYS 5018 Kamu Mali Yönetimi soruları (Soru 73).',
            filterKey: 'ekys_2022_mevzuat_5018',
            badge: '2022 Çıkmış'
          }
        ]
      },
      'mevzuat-4483-subtopics': {
        parentKey: 'mevzuat',
        title: '⚖️ 4483 Sayılı Memurların Yargılanması Kanunu Testleri',
        desc: '4483 sayılı Memurlar ve Diğer Kamu Görevlilerinin Yargılanması Hakkında Kanun çıkmış soruları:',
        items: [
          {
            id: 'ekys_2026_mevzuat_4483',
            name: '2026 EKYS 4483 Çıkmış Soruları',
            icon: '📜',
            desc: '2026 Mart MEB EKYS 4483 Memurların Yargılanması soruları.',
            filterKey: 'ekys_2026_mevzuat_4483',
            badge: '2026 Çıkmış'
          },
          {
            id: 'ekys_2025_mevzuat_4483',
            name: '2025 EKYS 4483 Çıkmış Soruları',
            icon: '📜',
            desc: '2025 MEB EKYS 4483 Memurların Yargılanması soruları.',
            filterKey: 'ekys_2025_mevzuat_4483',
            badge: '2025 Çıkmış'
          },
          {
            id: 'ekys_2024_mevzuat_4483',
            name: '2024 EKYS 4483 Çıkmış Soruları',
            icon: '📜',
            desc: '2024 MEB EKYS 4483 Memurların Yargılanması soruları (Soru 74, 80).',
            filterKey: 'ekys_2024_mevzuat_4483',
            badge: '2024 Çıkmış'
          },
          {
            id: 'ekys_2023_mevzuat_4483',
            name: '2023 EKYS 4483 Çıkmış Soruları',
            icon: '📜',
            desc: '2023 MEB EKYS 4483 Memurların Yargılanması soruları (Soru 74).',
            filterKey: 'ekys_2023_mevzuat_4483',
            badge: '2023 Çıkmış'
          },
          {
            id: 'ekys_2022_mevzuat_4483',
            name: '2022 EKYS 4483 Çıkmış Soruları',
            icon: '📜',
            desc: '2022 MEB EKYS 4483 Memurların Yargılanması soruları (Soru 74).',
            filterKey: 'ekys_2022_mevzuat_4483',
            badge: '2022 Çıkmış'
          }
        ]
      },
      'mevzuat-4688-subtopics': {
        parentKey: 'mevzuat',
        title: '🤝 4688 Sayılı Kamu Görevlileri Sendikaları Testleri',
        desc: '4688 sayılı Kamu Görevlileri Sendikaları ve Toplu Sözleşme Kanunu pekiştirme ve çıkmış soruları:',
        items: [
          {
            id: 'mevzuat_4688_peki_1',
            name: '🤝 4688 Sayılı Kanun Pekiştirme Testi 1 (18 Soru)',
            icon: '🤝',
            desc: 'Üyelik, Sendika Yasakları, 11 Hizmet Kolu, Kuruluş, Zorunlu Organlar ve Genel Kurul (Soru 1–18 • A-E Çözümlü).',
            filterKey: 'mevzuat_4688_peki_1',
            badge: '🔥 18 Soru • Test 1'
          },
          {
            id: 'mevzuat_4688_peki_2',
            name: '🤝 4688 Sayılı Kanun Pekiştirme Testi 2 (16 Soru)',
            icon: '🤝',
            desc: 'Yönetim/Denetim/Disiplin Kurulları, Çekilme, Gelir-Gider, 15 Mayıs, Hakem Kurulu ve İzin Süreleri (Soru 19–34 • A-E Çözümlü).',
            filterKey: 'mevzuat_4688_peki_2',
            badge: '🔥 16 Soru • Test 2'
          },
          {
            id: 'mevzuat_4688_peki_3',
            name: '🤝 4688 Sayılı Kanun Pekiştirme Testi 3 (16 Soru)',
            icon: '🤝',
            desc: 'Genel Kurul, Hakem Kurulu Yeter Sayısı, Delege/Şube/Temsilci Sayıları, Kapatma ve Süreler (Soru 35–50 • A-E Çözümlü).',
            filterKey: 'mevzuat_4688_peki_3',
            badge: '🔥 16 Soru • Test 3'
          },
          {
            id: 'mevzuat_4688_quiz_1',
            name: '🤝 4688 Sayılı Kanun Pekiştirme Testi 4 (15 Soru)',
            icon: '🤝',
            desc: 'Kapsam, Amaç, Tanımlar, 11 Hizmet Kolu, Kuruluş, Tüzük, Zorunlu Organlar ve Genel Kurul (Soru 1–15 • A-E Çözümlü).',
            filterKey: 'mevzuat_4688_quiz_1',
            badge: '🔥 YENİ • 15 Soru • Test 4'
          },
          {
            id: 'mevzuat_4688_quiz_2',
            name: '🤝 4688 Sayılı Kanun Pekiştirme Testi 5 (15 Soru)',
            icon: '🤝',
            desc: 'Üyelik, DSİ İstisnası, Emeklilik, 400 Şube Barajı, Yasaklar, KPDK, Temsilci ve Toplu Sözleşme/Hakem Kurulu (Soru 16–30 • A-E Çözümlü).',
            filterKey: 'mevzuat_4688_quiz_2',
            badge: '🔥 YENİ • 15 Soru • Test 5'
          },
          {
            id: 'ekys_2026_mevzuat_4688',
            name: '2026 EKYS 4688 Çıkmış Soruları',
            icon: '📜',
            desc: '2026 Mart MEB EKYS 4688 Sendikalar Kanunu soruları.',
            filterKey: 'ekys_2026_mevzuat_4688',
            badge: '2026 Çıkmış'
          },
          {
            id: 'ekys_2025_mevzuat_4688',
            name: '2025 EKYS 4688 Çıkmış Soruları',
            icon: '📜',
            desc: '2025 MEB EKYS 4688 Sendikalar Kanunu soruları.',
            filterKey: 'ekys_2025_mevzuat_4688',
            badge: '2025 Çıkmış'
          },
          {
            id: 'ekys_2024_mevzuat_4688',
            name: '2024 EKYS 4688 Çıkmış Soruları',
            icon: '📜',
            desc: '2024 MEB EKYS 4688 Sendikalar Kanunu soruları (Soru 75).',
            filterKey: 'ekys_2024_mevzuat_4688',
            badge: '2024 Çıkmış'
          },
          {
            id: 'ekys_2023_mevzuat_4688',
            name: '2023 EKYS 4688 Çıkmış Soruları',
            icon: '📜',
            desc: '2023 MEB EKYS 4688 Sendikalar Kanunu soruları (Soru 75).',
            filterKey: 'ekys_2023_mevzuat_4688',
            badge: '2023 Çıkmış'
          },
          {
            id: 'ekys_2022_mevzuat_4688',
            name: '2022 EKYS 4688 Çıkmış Soruları',
            icon: '📜',
            desc: '2022 MEB EKYS 4688 Sendikalar Kanunu soruları (Soru 75).',
            filterKey: 'ekys_2022_mevzuat_4688',
            badge: '2022 Çıkmış'
          }
        ]
      },
      'mevzuat-5442-subtopics': {
        parentKey: 'mevzuat',
        title: '🏢 5442 Sayılı İl İdaresi Kanunu Testleri',
        desc: '5442 sayılı İl İdaresi Kanunu ile ilgili çıkmış sınav soruları:',
        items: [
          {
            id: 'ekys_2026_mevzuat_5442',
            name: '2026 EKYS 5442 Çıkmış Soruları',
            icon: '📜',
            desc: '2026 Mart MEB EKYS 5442 İl İdaresi Kanunu soruları.',
            filterKey: 'ekys_2026_mevzuat_5442',
            badge: '2026 Çıkmış'
          },
          {
            id: 'ekys_2025_mevzuat_5442',
            name: '2025 EKYS 5442 Çıkmış Soruları',
            icon: '📜',
            desc: '2025 MEB EKYS 5442 İl İdaresi Kanunu soruları.',
            filterKey: 'ekys_2025_mevzuat_5442',
            badge: '2025 Çıkmış'
          },
          {
            id: 'ekys_2024_mevzuat_5442',
            name: '2024 EKYS 5442 Çıkmış Soruları',
            icon: '📜',
            desc: '2024 MEB EKYS 5442 İl İdaresi Kanunu soruları (Soru 76).',
            filterKey: 'ekys_2024_mevzuat_5442',
            badge: '2024 Çıkmış'
          },
          {
            id: 'ekys_2023_mevzuat_5442',
            name: '2023 EKYS 5442 Çıkmış Soruları',
            icon: '📜',
            desc: '2023 MEB EKYS 5442 İl İdaresi Kanunu soruları (Soru 76).',
            filterKey: 'ekys_2023_mevzuat_5442',
            badge: '2023 Çıkmış'
          },
          {
            id: 'ekys_2022_mevzuat_5442',
            name: '2022 EKYS 5442 Çıkmış Soruları',
            icon: '📜',
            desc: '2022 MEB EKYS 5442 İl İdaresi Kanunu soruları (Soru 76).',
            filterKey: 'ekys_2022_mevzuat_5442',
            badge: '2022 Çıkmış'
          }
        ]
      },
      'mevzuat-3071-subtopics': {
        parentKey: 'mevzuat',
        title: '📄 3071 Sayılı Dilekçe Hakkı Kanunu Testleri',
        desc: '3071 sayılı Dilekçe Hakkının Kullanılmasına Dair Kanun çıkmış soruları:',
        items: [
          {
            id: 'ekys_2026_mevzuat_3071',
            name: '2026 EKYS 3071 Çıkmış Soruları',
            icon: '📜',
            desc: '2026 Mart MEB EKYS 3071 Dilekçe Kanunu soruları.',
            filterKey: 'ekys_2026_mevzuat_3071',
            badge: '2026 Çıkmış'
          },
          {
            id: 'ekys_2025_mevzuat_3071',
            name: '2025 EKYS 3071 Çıkmış Soruları',
            icon: '📜',
            desc: '2025 MEB EKYS 3071 Dilekçe Kanunu soruları.',
            filterKey: 'ekys_2025_mevzuat_3071',
            badge: '2025 Çıkmış'
          },
          {
            id: 'ekys_2024_mevzuat_3071',
            name: '2024 EKYS 3071 Çıkmış Soruları',
            icon: '📜',
            desc: '2024 MEB EKYS 3071 Dilekçe Kanunu soruları (Soru 77).',
            filterKey: 'ekys_2024_mevzuat_3071',
            badge: '2024 Çıkmış'
          },
          {
            id: 'ekys_2023_mevzuat_3071',
            name: '2023 EKYS 3071 Çıkmış Soruları',
            icon: '📜',
            desc: '2023 MEB EKYS 3071 Dilekçe Kanunu soruları (Soru 77).',
            filterKey: 'ekys_2023_mevzuat_3071',
            badge: '2023 Çıkmış'
          },
          {
            id: 'ekys_2022_mevzuat_3071',
            name: '2022 EKYS 3071 Çıkmış Soruları',
            icon: '📜',
            desc: '2022 MEB EKYS 3071 Dilekçe Kanunu soruları (Soru 77).',
            filterKey: 'ekys_2022_mevzuat_3071',
            badge: '2022 Çıkmış'
          }
        ]
      },
      'mevzuat-1cbk-subtopics': {
        parentKey: 'mevzuat',
        title: '🏛️ 1 Sayılı CBK (Millî Eğitim Bakanlığı) Testleri',
        desc: '1 sayılı Cumhurbaşkanlığı Teşkilatı Kararnamesi MEB teşkilat ve birimleri soruları:',
        items: [
          {
            id: 'mevzuat_1cbk_t1',
            name: '📜 1 Sayılı CBK Test 1: Bakanlık Teşkilatı, Genel İlkeler & Temel Eğitim',
            icon: '🏛️',
            desc: 'MEB Görev ve Yetkileri, Merkez-Taşra Teşkilatı, Temel Eğitim, Ortaöğretim ve Din Öğretimi (17 Soru • Özgün Pekiştirme).',
            filterKey: 'mevzuat_1cbk_t1',
            badge: '17 Soru • Test 1'
          },
          {
            id: 'mevzuat_1cbk_t2',
            name: '📜 1 Sayılı CBK Test 2: Hizmet Birimleri & Öğretim Genel Müdürlükleri',
            icon: '🏛️',
            desc: 'Mesleki Eğitim, Özel Eğitim, YEĞİTEK, Ölçme Sınav Hizmetleri, Yükseköğretim ve AB Dış İlişkiler (17 Soru • Özgün Pekiştirme).',
            filterKey: 'mevzuat_1cbk_t2',
            badge: '17 Soru • Test 2'
          },
          {
            id: 'mevzuat_1cbk_t3',
            name: '📜 1 Sayılı CBK Test 3: TTKB, Teftiş Kurulu, Destek, Bilgi İşlem & Personel',
            icon: '🏛️',
            desc: 'Talim ve Terbiye Kurulu, Teftiş Kurulu, Taşınır/Taşınmaz, Bilgi İşlem ve Personel Mevzuatı (17 Soru • Özgün Pekiştirme).',
            filterKey: 'mevzuat_1cbk_t3',
            badge: '17 Soru • Test 3'
          },
          {
            id: 'mevzuat_1cbk_quizizz_card',
            name: '⚡ 1 Sayılı CBK Quizizz Pekiştirme Testi (28 Soru • MEB Teşkilatı)',
            icon: '⚡',
            desc: '1 Sayılı CBK Quizizz Testi: Bakanlık Teşkilat Şeması, Hizmet Birimleri Görev Dağılımı, SGB, Taşra ve Emeklilik (28 Soru • Çözümlü).',
            filterKey: 'mevzuat_1cbk_quizizz_28',
            badge: '🔥 YENİ • 28 Soru'
          },
          {
            id: 'mevzuat_1cbk_t4_1',
            name: '📜 1 Sayılı CBK Test 4.1: MEB Görevleri, Öğretim Birimleri, YEĞİTEK & ÖDSGM',
            icon: '🆕',
            desc: 'On Birinci Bölüm Test 4.1 (16 Soru): MEB Görevleri, Teşkilat Yapısı, Temel Eğitim, Ortaöğretim, Mesleki/Din/Özel Eğitim, YEĞİTEK ve Sınav Hizmetleri.',
            filterKey: 'mevzuat_1cbk_t4_1',
            badge: '16 Soru • Test 4.1'
          },
          {
            id: 'mevzuat_1cbk_t4_2',
            name: '📜 1 Sayılı CBK Test 4.2: Dış İlişkiler, Personel, Akademi, Destek, Bilişim & TTKB',
            icon: '🆕',
            desc: 'On Birinci Bölüm Test 4.2 (15 Soru): AB/Dış İlişkiler, Personel ve Milli Eğitim Akademisi, Hukuk, Destek Hizmetleri, Bilgi İşlem, İnşaat ve TTKB.',
            filterKey: 'mevzuat_1cbk_t4_2',
            badge: '15 Soru • Test 4.2'
          },
          {
            id: 'mevzuat_1cbk_t4_3',
            name: '📜 1 Sayılı CBK Test 4.3: Teftiş Kurulu, SGB, Taşra Teşkilatı & Emeklilik',
            icon: '🆕',
            desc: 'On Birinci Bölüm Test 4.3 (16 Soru): Teftiş Kurulu Başkanlığı, Strateji Geliştirme, Bilgi Edinme, Özel Kalem, İlçe MEM, Çalışma Grupları ve Öğretmen Emekliliği.',
            filterKey: 'mevzuat_1cbk_t4_3',
            badge: '16 Soru • Test 4.3'
          },
          {
            id: 'ekys_2026_mevzuat_1cbk',
            name: '2026 EKYS 1 Nolu CBK Çıkmış Soruları',
            icon: '📜',
            desc: '2026 Mart MEB EKYS 1 Sayılı CBK soruları.',
            filterKey: 'ekys_2026_mevzuat_1cbk',
            badge: '2026 Çıkmış'
          },
          {
            id: 'ekys_2025_mevzuat_1cbk',
            name: '2025 EKYS 1 Nolu CBK Çıkmış Soruları',
            icon: '📜',
            desc: '2025 MEB EKYS 1 Sayılı CBK soruları.',
            filterKey: 'ekys_2025_mevzuat_1cbk',
            badge: '2025 Çıkmış'
          },
          {
            id: 'ekys_2024_mevzuat_1cbk',
            name: '2024 EKYS 1 Nolu CBK Çıkmış Soruları',
            icon: '📜',
            desc: '2024 MEB EKYS 1 Sayılı CBK soruları (Soru 78-79).',
            filterKey: 'ekys_2024_mevzuat_1cbk',
            badge: '2024 Çıkmış'
          },
          {
            id: 'ekys_2023_mevzuat_1cbk',
            name: '2023 EKYS 1 Nolu CBK Çıkmış Soruları',
            icon: '📜',
            desc: '2023 MEB EKYS 1 Sayılı CBK soruları (Soru 78-79).',
            filterKey: 'ekys_2023_mevzuat_1cbk',
            badge: '2023 Çıkmış'
          }
        ]
      },
      'cikmis': {
        title: '📜 MEB EKYS Çıkmış Sınav Soruları (2019 - 2026)',
        desc: '2019–2026 ÖSYM MEB EKYS resmî sınav kitapçıkları ve ayrıntılı pedagojik çözümleri. Yıllara göre çözün, 100 üzerinden puanınızı görün.',
        items: [
          {
            id: 'ekys_2026',
            name: '2026 EKYS Çıkmış Sınavı',
            icon: '📜',
            desc: '2026 Mart MEB Yönetici Seçme Sınavı soruları ve resmî cevap anahtarı.',
            filterKey: 'ekys_2026',
            badge: '80 Soru Hazır 🎯'
          },
          {
            id: 'ekys_2025',
            name: '2025 EKYS Çıkmış Sınavı',
            icon: '📜',
            desc: '2025 MEB Yönetici Seçme Sınavı soruları ve detaylı çözümleri.',
            filterKey: 'ekys_2025',
            badge: '80 Soru Hazır 🎯'
          },
          {
            id: 'ekys_2024',
            name: '2024 EKYS Çıkmış Sınavı',
            icon: '📜',
            desc: '2024 MEB Yönetici Seçme Sınavı soruları ve detaylı çözümleri.',
            filterKey: 'ekys_2024',
            badge: '80 Soru Hazır 🎯'
          },
          {
            id: 'ekys_2023',
            name: '2023 EKYS Çıkmış Sınavı',
            icon: '📜',
            desc: '2023 MEB Yönetici Seçme Sınavı soruları ve detaylı çözümleri.',
            filterKey: 'ekys_2023',
            badge: '80 Soru Hazır 🎯'
          },
          {
            id: 'ekys_2022',
            name: '2022 EKYS Çıkmış Sınavı',
            icon: '📜',
            desc: '2022 MEB Yönetici Seçme Sınavı soruları ve detaylı çözümleri.',
            filterKey: 'ekys_2022',
            badge: '80 Soru Hazır 🎯'
          },
          {
            id: 'ekys_2021',
            name: '2021 EKYS Çıkmış Sınavı',
            icon: '📜',
            desc: '2021 MEB Yönetici Seçme Sınavı soruları ve detaylı çözümleri.',
            filterKey: 'ekys_2021',
            badge: '80 Soru Hazır 🎯'
          },
          {
            id: 'ekys_2020',
            name: '2020 EKYS Çıkmış Sınavı',
            icon: '📜',
            desc: '2020 MEB Yönetici Seçme Sınavı soruları ve detaylı çözümleri.',
            filterKey: 'ekys_2020',
            badge: '80 Soru Hazır 🎯'
          },
          {
            id: 'ekys_2019',
            name: '2019 EKYS Çıkmış Sınavı',
            icon: '📜',
            desc: '2019 MEB Yönetici Seçme Sınavı soruları ve detaylı çözümleri.',
            filterKey: 'ekys_2019',
            badge: '80 Soru Hazır 🎯'
          }
        ]
      },
      'egitim': {
        title: '🎓 Eğitim Bilimleri ve Yönetimi Testleri',
        desc: 'ÖYT ve Program Okuryazarlığı Sunu Testleri, Video Tarama Testleri, Eğitim Yönetimi ve Çıkmış Sorular:',
        items: [
          {
            id: 'egitim_soru_kampi_card_main',
            name: '🔥 Soru Kampı',
            icon: '🔥',
            desc: 'Program Okuryazarlığı, ÖYT, Ölçme-Değerlendirme ve Güvenli Okul Soru Kampı testleri (8 Test • 100 Soru).',
            filterKey: 'egitim_po_kamp_1',
            targetSubtopic: 'egitim-soru-kampi',
            badge: '🔥 8 Test • 100 Soru'
          },
          {
            id: 'egitim_iky_t1_main',
            name: '👥 Eğitimde İnsan Kaynakları Yönetimi Test 1 (11 Soru)',
            icon: '👥',
            desc: 'Personel Yönetimi vs İKY, Kaizen, İKY İlkeleri (Kariyer, Eşitlik, Tarafsızlık) ve Örgütsel Çatışma Yönetimi (11 Soru • Çözümlü).',
            filterKey: 'egitim_iky_t1',
            badge: '🔥 YENİ • 11 Soru'
          },
          {
            id: 'egitim_iky_t2_main',
            name: '👥 Eğitimde İnsan Kaynakları Yönetimi Test 2 (10 Soru)',
            icon: '👥',
            desc: 'İş Analizi, İş Tasarımı (Zenginleştirme/Basitleştirme), Eğitim Planlaması, Eğitim Ekonomisi, Sıfır Tabanlı Bütçe ve OAB (10 Soru • Çözümlü).',
            filterKey: 'egitim_iky_t2',
            badge: '🔥 YENİ • 10 Soru'
          },
          {
            id: 'egitim_iky_t3_main',
            name: '👥 Eğitimde İnsan Kaynakları Yönetimi Test 3: Pekiştirme (10 Soru)',
            icon: '👥',
            desc: 'İç/Dış Çevresel Etmenler, Personel Yönetimi–İKY, Kalite Çemberi & Akış Diyagramı, İKY İşlev/İlkeleri ve Disiplin Tutumları (10 Soru • Çözümlü).',
            filterKey: 'egitim_iky_t3',
            badge: '🔥 YENİ • 10 Soru'
          },
          {
            id: 'egitim_iky_t4_main',
            name: '👥 Eğitimde İnsan Kaynakları Yönetimi Test 4: Pekiştirme (10 Soru)',
            icon: '👥',
            desc: 'Örgütsel Çatışma Türleri & Stilleri, İş Tasarımı (Genişletme/Basitleştirme), Performans Yönetimi, Eğitim Planlaması ve Torba Bütçe (10 Soru • Çözümlü).',
            filterKey: 'egitim_iky_t4',
            badge: '🔥 YENİ • 10 Soru'
          },
          {
            id: 'egitim_yeterlilik_t1_main',
            name: '🎯 Eğitim Yöneticilerinin Yeterlilik Alanları Test 1 (18 Soru)',
            icon: '🎯',
            desc: 'Yönetici-Lider Ayrımı, Katz Yeterlilikleri, Johari Penceresi, İletişim ve Liderlik Yaklaşımları (18 Soru • Çözümlü).',
            filterKey: 'egitim_yeterlilik_t1',
            badge: '🔥 YENİ • 18 Soru'
          },
          {
            id: 'egitim_yeterlilik_t2_main',
            name: '🎯 Eğitim Yöneticilerinin Yeterlilik Alanları Test 2 (17 Soru)',
            icon: '🎯',
            desc: 'French & Raven Güç Kaynakları, Mentorluk, Koçluk, Akran Denetimi ve Güdümlü Liderlik Aşamaları (17 Soru • Çözümlü).',
            filterKey: 'egitim_yeterlilik_t2',
            badge: '🔥 YENİ • 17 Soru'
          },
          {
            id: 'egitim_yeterlilik_t3_main',
            name: '🎯 Eğitim Yöneticilerinin Yeterlilik Alanları Test 3: Pekiştirme (10 Soru)',
            icon: '🎯',
            desc: 'İşgören Geliştirme Teknikleri (Günlük Tutma, Yansıtma, Evrak Sepeti), Mentörlük Aşamaları, Liderlik Kuramları ve Disiplin Türleri (10 Soru • Çözümlü).',
            filterKey: 'egitim_yeterlilik_t3',
            badge: '🔥 YENİ • 10 Soru'
          },
          {
            id: 'egitim_olcme_test_1',
            name: '📊 Ölçme ve Değerlendirme Testi 1 (YENİ)',
            icon: '📊',
            desc: 'Ölçme-Değerlendirme, Ölçekler, Hata Türleri, Geçerlik-Güvenirlik, Rubrikler, Portfolyo ve Korelasyon (15 Soru • Çözümlü Konu Testi).',
            filterKey: 'egitim_olcme_test_1',
            badge: '🌟 15 Soru • Yeni Test'
          },
          {
            id: 'egitim_olcme_test_2',
            name: '📊 Ölçme ve Değerlendirme Testi 2',
            icon: '📊',
            desc: 'Dallanmış Ağaç, Ölçme Türleri, Hata, Korelasyon, Madde Analizi, Z-T Puanları ve Dağılım Grafikleri (12 Soru • Görselli & Çözümlü).',
            filterKey: 'egitim_olcme_test_2',
            badge: '🔥 YENİ • 12 Soru'
          },
          {
            id: 'egitim_olcme_test_3',
            name: '📊 Ölçme ve Değerlendirme Testi 3',
            icon: '📊',
            desc: 'Ölçekler, Saçılım Diyagramları, Kutu Grafikleri (Box-Plot), Mod-Medyan ve Z-T Puanları (12 Soru • Görselli & Çözümlü).',
            filterKey: 'egitim_olcme_test_3',
            badge: '🔥 YENİ • 12 Soru'
          },
          {
            id: 'egitim_olcme_test_4',
            name: '📊 Ölçme ve Değerlendirme Testi 4',
            icon: '📊',
            desc: 'Geçerlik-Güvenirlik, Madde Güçlüğü-Ayırt Edicilik, Normal Dağılım ve Çarpıklık Analizi (12 Soru • Görselli & Çözümlü).',
            filterKey: 'egitim_olcme_test_4',
            badge: '🔥 YENİ • 12 Soru'
          },
          {
            id: 'egitim_prog_okur',
            name: '🎯 Program Okuryazarlığı Testi',
            icon: '🎯',
            desc: 'Eğitim Türleri, Program Çeşitleri, Posner Sınıflandırması, Felsefi Temeller ve Program Tasarımı (19 Soru • Konu Anlatımı Sunu Testi).',
            filterKey: 'egitim_program_okuryazarligi',
            badge: '19 Soru • Konu Testi'
          },
          {
            id: 'egitim_oyt_ders_3',
            name: '🎓 Öğretim Teknikleri 3. Ders Soruları',
            icon: '🎓',
            desc: 'Öğretim İlkeleri (Yakından Uzağa, Yaparak Yaşayarak vb.), Sunuş & Buluş Stratejisi, Tam Öğrenme, Gagne ve Çoklu Zekâ (9 Soru • 3. Ders Özel Tarama).',
            filterKey: 'egitim_oyt_ders_3',
            badge: '9 Soru • 3. Ders'
          },
          {
            id: 'egitim_oyt_konu',
            name: '🎯 Öğretim Yöntem ve Teknikleri Testi (Tümü)',
            icon: '🎯',
            desc: 'Öğretim İlkeleri, Stratejiler (Sunuş, Buluş, Araştırma), Modeller (Tam Öğrenme, Yapılandırmacılık, Çoklu Zekâ, Basamaklı) ve Teknikler (16 Soru • Konu Anlatımı Sunu Testi).',
            filterKey: 'egitim_oyt_konu_testi',
            badge: '16 Soru • Konu Testi'
          },
          {
            id: 'egitim_oyt_test_4',
            name: '🎯 ÖYT Test 4: İlkeler, Düşünme Becerileri ve Stratejiler',
            icon: '🎯',
            desc: 'Öğretim İlkeleri (Somuttan Soyuta, Yakından Uzağa), Metabilişsel Düşünme, Sunuş & Buluş Stratejisi, Tam Öğrenme, Gagné ve 5E Modeli (20 Soru • Yaprak Test 04).',
            filterKey: 'egitim_oyt_test_4',
            badge: '20 Soru • Test 04'
          },
          {
            id: 'egitim_oyt_test_5',
            name: '🎯 ÖYT Test 5: Öğretim Yöntemleri ve Teknikleri',
            icon: '🎯',
            desc: 'Örnek Olay, Gösterip Yaptırma, Tartışma Teknikleri (Münazara, Panel, Vızıltı 66), Mikro Öğretim, İstasyon, Harmanlanmış Öğrenme ve Tutor (20 Soru • Yaprak Test 05).',
            filterKey: 'egitim_oyt_test_5',
            badge: '20 Soru • Test 05'
          },
          {
            id: 'egitim_oyt_test_6',
            name: '🌟 ÖYT Test 6: Maarif Modeli ve ÖYT Karma Tekrar Testi',
            icon: '🌟',
            desc: 'Maarif Modeli Öğrenci Profili, Erdem-Değer-Eylem Çerçevesi, Bütünlük Alanları, Eğilimler, Üst Düşünme Becerileri (KAP) ile ÖYT Kapsamlı Karma Tekrarı (24 Soru • Karma Test 06).',
            filterKey: 'egitim_oyt_test_6',
            badge: '🌟 24 Soru • Karma Test'
          },
          {
            id: 'egitim_olcme_ders_5',
            name: '📊 Ölçme ve Değerlendirme 5. Ders Soruları',
            icon: '📊',
            desc: 'Ölçme Türleri, Ölçekler, Hata Türleri, Sınav Araçları ve Korelasyon Tablosu (10 Soru • 5. Ders Özel Tarama).',
            filterKey: 'egitim_olcme_ders_5',
            badge: '10 Soru • 5. Ders'
          },
          {
            id: 'egitim_video_test_1',
            name: '🎯 Eğitim Bilimleri Video Tarama Testi 1',
            icon: '🎯',
            desc: 'Temel Kavramlar: Eğitim, Öğretim, Öğrenme, Kültürleme ve Eğitimin İşlevleri (20 Soru).',
            filterKey: 'egitim_video_test_1',
            badge: '20 Soru • Video Test 1'
          },
          {
            id: 'egitim_video_test_2',
            name: '🎯 Eğitim Bilimleri Video Tarama Testi 2',
            icon: '🎯',
            desc: 'Eğitim Türleri: Formal Eğitim (Örgün & Yaygın), İnformal Eğitim ve Hizmet İçi Eğitim (20 Soru).',
            filterKey: 'egitim_video_test_2',
            badge: '20 Soru • Video Test 2'
          },
          {
            id: 'egitim_video_test_3',
            name: '🎯 Eğitim Bilimleri Video Tarama Testi 3',
            icon: '🎯',
            desc: 'Program Türleri (Posner: Resmî, İşlevsel, Örtük, Ekstra, Geçersiz) & Program Temelleri (20 Soru).',
            filterKey: 'egitim_video_test_3',
            badge: '20 Soru • Video Test 3'
          },
          {
            id: 'egitim_video_test_4_1',
            name: '🎯 Video Tarama 4: Bölüm 1 (Felsefi Akımlar)',
            icon: '🎯',
            desc: 'Felsefe Alanları, İdealizm, Realizm, Pragmatizm, Varoluşçuluk ve Eğitim Felsefeleri (15 Soru).',
            filterKey: 'egitim_video_test_4_1',
            badge: '15 Soru • Video Test 4.1'
          },
          {
            id: 'egitim_video_test_4_2',
            name: '🎯 Video Tarama 4: Bölüm 2 (İhtiyaç Belirleme)',
            icon: '🎯',
            desc: 'Program Geliştirme İhtiyaç Belirleme Yaklaşımları & Teknikleri (Delphi, DACUM vb.) (15 Soru).',
            filterKey: 'egitim_video_test_4_2',
            badge: '15 Soru • Video Test 4.2'
          },
          {
            id: 'egitim_video_test_5',
            name: '🎯 Eğitim Bilimleri Video Tarama Testi 5',
            icon: '🎯',
            desc: 'Eğitimin Temelleri, Örgün & Yaygın Eğitim, Posner Program Türleri (16 Soru • 2. Video).',
            filterKey: 'egitim_video_test_5',
            badge: '16 Soru • Video Test 5'
          },
          {
            id: 'egitim_video_test_6',
            name: '🎯 Eğitim Bilimleri Video Tarama Testi 6',
            icon: '🎯',
            desc: 'Eğitim Felsefeleri (Daimicilik, Esasicilik, İlerlemecilik) & İhtiyaç Belirleme (15 Soru • 2. Video).',
            filterKey: 'egitim_video_test_6',
            badge: '15 Soru • Video Test 6'
          },
          {
            id: 'egitim_video_test_7',
            name: '🎯 Eğitim Bilimleri Video Tarama Testi 7',
            icon: '🎯',
            desc: 'Programın Ögeleri: Hedef Kavramı, Hedeflerin Nitelikleri, Uzak-Genel-Özel Hedefler (16 Soru • 2. Video).',
            filterKey: 'egitim_video_test_7',
            badge: '16 Soru • Video Test 7'
          },
          {
            id: 'egitim_video_test_8',
            name: '🎯 Eğitim Bilimleri Video Tarama Testi 8',
            icon: '🎯',
            desc: 'Yenilenmiş Bloom Taksonomisi (Bilişsel Süreç & Bilgi Boyutu), Duyuşsal ve Devinişsel Alan (15 Soru • 2. Video).',
            filterKey: 'egitim_video_test_8',
            badge: '15 Soru • Video Test 8'
          },
          {
            id: 'egitim_guvenli_okul_kriz_1_card',
            name: '🛡️ Güvenli Okul, Akran Zorbalığı ve Kriz Yönetimi Testi (16 Soru)',
            icon: '🛡️',
            desc: 'Miles Örgüt Sağlığı, Zorbalıkta Dalga Etkisi ve Önleme, Doğal Karar Verme Modeli ve Acil Kriz Yönetim Aşamaları (16 Soru • Çözümlü).',
            filterKey: 'egitim_guvenli_okul_kriz_1',
            badge: '🛡️ 16 Soru • Konu Testi'
          },
          {
            id: 'egitim_guvenli_okul_kriz_2_card',
            name: '🛡️ Güvenli Okul ve Kriz Yönetimi Testi 2',
            icon: '🛡️',
            desc: 'Örgüt Sağlığı, Akran Zorbalığı, Doğal Karar Verme, Kriz Ekibi ve Acil Durum Tahliye Yönetimi (16 Soru • Çözümlü).',
            filterKey: 'egitim_guvenli_okul_kriz_2',
            badge: '🔥 YENİ • 16 Soru'
          },
          {
            id: 'egitim_guvenli_okul_kriz_3_card',
            name: '🛡️ Güvenli Okul ve Kriz Yönetimi Testi 3',
            icon: '🛡️',
            desc: 'Okul Güvenliği Politikaları, Çatışma Çözümü, Psikolojik İlk Yardım ve Kriz Sonrası İyileştirme (16 Soru • Çözümlü).',
            filterKey: 'egitim_guvenli_okul_kriz_3',
            badge: '🔥 YENİ • 16 Soru'
          },
          {
            id: 'egitim_yonetimi_kuram_1_card',
            name: '🏛️ Eğitim Yönetimi ve Denetimi Test 1: Örgüt Yapısı, İklim ve Süreçler',
            icon: '🏛️',
            desc: 'Örgütlenme İlkeleri, Etkililik-Verimlilik, Örgüt Kültürü, İklim, Sessizlik, Bağlılık ve Yönetim Süreçleri (17 Soru • Çözümlü).',
            filterKey: 'egitim_yonetimi_kuram_1',
            badge: '🔥 YENİ • 17 Soru • Test 1'
          },
          {
            id: 'egitim_yonetimi_kuram_2_card',
            name: '🏛️ Eğitim Yönetimi ve Denetimi Test 2: Karar Verme, Klasik-Neoklasik ve Motivasyon',
            icon: '🏛️',
            desc: 'Nominal Grup, Fayol, Weber Bürokrasi, X-Y Kuramı, Öz Yeterlik, Beklenti, Herzberg ve Adams Eşitlik (17 Soru • Çözümlü).',
            filterKey: 'egitim_yonetimi_kuram_2',
            badge: '🔥 YENİ • 17 Soru • Test 2'
          },
          {
            id: 'egitim_yonetimi_kuram_3_card',
            name: '🏛️ Eğitim Yönetimi ve Denetimi Test 3: Modern Kuramlar ve Eğitim Denetimi',
            icon: '🏛️',
            desc: 'Sistem, Durumsallık, Sibernetik, Sosyal Ağ, Bilimsel-Klinik-Sanatsal-Gelişimsel ve Farklılaştırılmış Denetim (18 Soru • Çözümlü).',
            filterKey: 'egitim_yonetimi_kuram_3',
            badge: '🔥 YENİ • 18 Soru • Test 3'
          },
          {
            id: 'egitim_yonetimi_kuram_4_card',
            name: '🏛️ Eğitim Yönetimi ve Denetimi Test 4: Klasik, Neoklasik & Motivasyon Kuramları',
            icon: '🆕',
            desc: 'Taylor, Fayol (Komuta Birliği), Weber Bürokrasi, Hawthorne, X-Y-Z, Maslow, Herzberg, ERG, McClelland, Bandura, Locke, Vroom & Adams (15 Soru • 2027 Özel).',
            filterKey: 'egitim_yonetimi_kuram_4',
            badge: '🔥 YENİ • 15 Soru • Test 4'
          },
          {
            id: 'ekys_2026_egitim_card',
            name: '📜 2026 EKYS Çıkmış Değerler & Eğitim Bilimleri',
            icon: '📜',
            desc: '2026 Mart MEB EKYS sınavında çıkmış resmî Değerler Eğitimi (29-32) ve Eğitim Bilimleri (33-40) soruları (12 Soru • TYMM hariç).',
            filterKey: 'ekys_2026_egitim_all',
            badge: '12 Soru • 2026 Çıkmış'
          },
          {
            id: 'ekys_2025_egitim_card',
            name: '📜 2025 EKYS Çıkmış Eğitim Yönetimi & Bilimleri',
            icon: '📜',
            desc: '2025 MEB EKYS sınavında çıkmış resmî Değerler Eğitimi, Eğitim Bilimleri ve Eğitim Yönetimi soruları (36 Soru).',
            filterKey: 'ekys_2025_egitim_all',
            badge: '36 Soru • 2025 Çıkmış'
          },
          {
            id: 'ekys_2024_egitim_card',
            name: '📜 2024 EKYS Çıkmış Eğitim Yönetimi & Bilimleri',
            icon: '📜',
            desc: '2024 MEB EKYS sınavında çıkmış resmî Değerler Eğitimi, Eğitim Bilimleri ve Eğitim Yönetimi soruları (36 Soru).',
            filterKey: 'ekys_2024_egitim_all',
            badge: '36 Soru • 2024 Çıkmış'
          },
          {
            id: 'ekys_2023_egitim_card',
            name: '📜 2023 EKYS Çıkmış Eğitim Yönetimi & Bilimleri',
            icon: '📜',
            desc: '2023 MEB EKYS sınavında çıkmış resmî Değerler Eğitimi, Eğitim Bilimleri ve Eğitim Yönetimi soruları (36 Soru).',
            filterKey: 'ekys_2023_egitim_all',
            badge: '36 Soru • 2023 Çıkmış'
          },
          {
            id: 'ekys_2022_egitim_card',
            name: '📜 2022 EKYS Çıkmış Eğitim Yönetimi & Bilimleri',
            icon: '📜',
            desc: '2022 MEB EKYS sınavında çıkmış resmî Değerler Eğitimi, Eğitim Bilimleri ve Eğitim Yönetimi soruları (36 Soru).',
            filterKey: 'ekys_2022_egitim_all',
            badge: '36 Soru • 2022 Çıkmış'
          },
          {
            id: 'ekys_2021_egitim_card',
            name: '📜 2021 EKYS Çıkmış Eğitim Yönetimi & Bilimleri',
            icon: '📜',
            desc: '2021 MEB EKYS sınavında çıkmış resmî Değerler Eğitimi, Eğitim Bilimleri ve Eğitim Yönetimi soruları (36 Soru).',
            filterKey: 'ekys_2021_egitim_all',
            badge: '36 Soru • 2021 Çıkmış'
          },
          {
            id: 'ekys_2020_egitim_card',
            name: '📜 2020 EKYS Çıkmış Eğitim Yönetimi & Bilimleri',
            icon: '📜',
            desc: '2020 MEB EKYS sınavında çıkmış resmî Değerler Eğitimi, Eğitim Bilimleri ve Eğitim Yönetimi soruları (36 Soru).',
            filterKey: 'ekys_2020_egitim_all',
            badge: '36 Soru • 2020 Çıkmış'
          },
          {
            id: 'ekys_2019_egitim_card',
            name: '📜 2019 EKYS Çıkmış Eğitim Yönetimi & Bilimleri',
            icon: '📜',
            desc: '2019 MEB EKYS sınavında çıkmış resmî Değerler Eğitimi, Eğitim Bilimleri ve Eğitim Yönetimi soruları (36 Soru).',
            filterKey: 'ekys_2019_egitim_all',
            badge: '36 Soru • 2019 Çıkmış'
          }
        ]
      },
      'denemeler': {
        title: '🎯 EKYS Deneme Sınavları (100 Tam Puan)',
        desc: 'Gerçek ÖSYM EKYS sınav standartlarında, 100 tam puan üzerinden değerlendirilen genel ve branş deneme sınavları:',
        items: [
          {
            id: 'deneme_80_genel',
            name: '🏆 80 Soruluk Resmî Format EKYS Genel Deneme Sınavı',
            icon: '🏆',
            desc: 'Tüm sınav konularından dengeli 80 soru (GK 16, İnkılap 12, Eğitim 12, Maarif 24, Mevzuat 16), 150 dakika ve 100 tam puan simülasyonu.',
            filterKey: 'all_mock_80',
            badge: '80 Soru • 150 Dk • Tam Sınav'
          },
          {
            id: 'deneme_maarif',
            name: '🌟 Türkiye Yüzyılı Maarif Modeli Branş Denemesi',
            icon: '🌟',
            desc: '2026-2027 EKYS yeni müfredat Maarif Modeli ve Ortak Metin odaklı 24 soruluk resmî branş denemesi (%30).',
            filterKey: 'maarif_deneme_24',
            badge: '24 Soru • %30 Maarif'
          },
          {
            id: 'deneme_mevzuat',
            name: '⚖️ Mevzuat & Kanunlar Branş Denemesi',
            icon: '⚖️',
            desc: 'Anayasa, 657, 1739, 222, 5018, 4483, 4688, 5442, 3071 ve 1 Sayılı CBK odaklı 16 soruluk resmî branş denemesi (%20).',
            filterKey: 'mevzuat_deneme_16',
            badge: '16 Soru • %20 Mevzuat'
          },
          {
            id: 'deneme_tarih',
            name: '⚔️ T.C. İnkılâp Tarihi ve Atatürkçülük Branş Denemesi',
            icon: '⚔️',
            desc: 'Milli Mücadele, Atatürk İlkeleri ve İnkılap Tarihi odaklı 12 soruluk resmî branş denemesi (%15).',
            filterKey: 'inkilap_deneme_12',
            badge: '12 Soru • %15 İnkılap'
          },
          {
            id: 'deneme_egitim',
            name: '🎓 Eğitim Bilimleri Branş Denemesi',
            icon: '🎓',
            desc: 'Eğitim Yönetimi, Ölçme ve Değerlendirme, ÖYT ve Program Geliştirme odaklı 12 soruluk resmî branş denemesi (%15).',
            filterKey: 'egitim_deneme_12',
            badge: '12 Soru • %15 Eğitim'
          },
          {
            id: 'deneme_genel_kultur',
            name: '🌍 Genel Kültür Branş Denemesi',
            icon: '🌍',
            desc: 'Türkiye Coğrafyası (6), Temel Yurttaşlık (6) ve Güncel Olaylar (4) odaklı 16 soruluk resmî branş denemesi (%20).',
            filterKey: 'genel_kultur_deneme_16',
            badge: '16 Soru • %20 GK'
          }
        ]
      }
    };
  }

  isScoreApplicable(test) {
    if (!test) return false;
    if (test.isScored !== undefined && typeof test.isScored === 'boolean') return test.isScored;
    if (test.isDeneme || test.isCikmis) return true;
    const title = (test.title || test.name || '').toLowerCase();
    const filterKey = (test.filterKey || test.topicId || '').toLowerCase();
    
    // Çıkmış sorular (Örn: 2026 EKYS Çıkmış Sınavı, ekys_2025, ekys_2024 vb.)
    if (title.includes('çıkmış') || title.includes('ekys') || filterKey.includes('ekys') || filterKey.includes('cikmis')) {
      return true;
    }
    // Deneme testleri (Örn: Genel Deneme, Maarif Deneme Sınavı vb.)
    if (title.includes('deneme') || filterKey.includes('deneme') || (test.totalQuestions && test.totalQuestions >= 80)) {
      return true;
    }
    return false;
  }

  getQuestionsForFilter(filterKey) {
    const rawPool = (typeof window !== 'undefined') ? (window.EKYS_EXTRACTED_QUESTIONS || window.QUESTIONS_DB) : null;
    const poolLen = (rawPool && Array.isArray(rawPool)) ? rawPool.length : 0;

    if (!this._filterCache || this._filterCacheLen !== poolLen) {
      this._filterCache = new Map();
      this._filterCacheLen = poolLen;
      this._byTestId = new Map();
      if (poolLen > 0) {
        for (let i = 0; i < poolLen; i++) {
          const q = rawPool[i];
          if (q && q.testId) {
            let arr = this._byTestId.get(q.testId);
            if (!arr) { arr = []; this._byTestId.set(q.testId, arr); }
            arr.push(q);
          }
        }
      }
    }

    const isRandomMock = filterKey === 'all_mock_80' || (filterKey && filterKey.includes('_deneme_') && !this._byTestId.has(filterKey));
    if (!isRandomMock) {
      const cacheKey = filterKey || 'all';
      if (this._filterCache.has(cacheKey)) {
        return this._filterCache.get(cacheKey);
      }
      // Doğrudan testId eşleşmesi (O(1) anında dönüş)
      if (filterKey && this._byTestId.has(filterKey)) {
        const direct = this._byTestId.get(filterKey);
        this._filterCache.set(cacheKey, direct);
        return direct;
      }
      const computed = this._computeQuestionsForFilter(filterKey, rawPool);
      this._filterCache.set(cacheKey, computed);
      return computed;
    }

    return this._computeQuestionsForFilter(filterKey, rawPool);
  }

  _computeQuestionsForFilter(filterKey, rawPool) {
    let allQuestions = [];
    if (rawPool && Array.isArray(rawPool) && rawPool.length > 0) {
      allQuestions = rawPool;
    } else if (window.storageService && typeof window.storageService.getQuestions === 'function') {
      allQuestions = window.storageService.getQuestions();
    }

    if (!filterKey || filterKey === 'all') {
      return allQuestions.slice();
    }

    // 00. 20 Soruluk Sabit Ücretsiz Tanıtım Denemesi (GK 4, Eğitim 4, Maarif 6, Mevzuat 6 — 4 Parçalı Açıklamalı)
    if (filterKey === 'ucretsiz_tanitim') {
      const DEMO_IDS = [
        'ekys_2023_q18', 'tarih17_q17', 'cogr_hafta4_3-q1', 'ekys_2024_q12',
        'egitim_yonetimi_kuram_3_q2', 'ekys_2024_q63', 'ekys_2023_q59', 'egitim_yonetimi_kuram_4_q2',
        'egitim_tymm1-q2', 'egitim_tymm3-q12', 'egitim_tymm5-q11', 'egitim_tymm2-q12', 'egitim_tymm4-q12', 'egitim_tymm1-q8',
        'anayasa_2027_test_7_2_q4', 'mevzuat_1cbk_t4_1_q10', 'ekys2025-q73', 'anayasa_2027_test_6_1_q13', 'mevzuat_657_t3_q13', 'anayasa_2027_test_7_3_q18'
      ];
      const byId = new Map(allQuestions.map(q => [q.id, q]));
      return DEMO_IDS.map(id => byId.get(id)).filter(Boolean);
    }

    // 0. Resmî EKYS Deneme Sınavları (80 Soruluk Genel Deneme & Branş Denemeleri)
    if (filterKey === 'all_mock_80') {
      const gk = [], ink = [], egt = [], mrf = [], mvz = [];
      for (let i = 0; i < allQuestions.length; i++) {
        const q = allQuestions[i];
        const qNum = q.questionNumber || 0;
        const tName = (q.topicName || q.testTitle || '').toLowerCase();
        const tId = (q.topicId || q.testId || '').toLowerCase();
        const isCik = tName.includes('ekys') || tName.includes('çıkmış') || tId.includes('ekys');

        if (tName.includes('2026') && qNum >= 41 && qNum <= 64) {
          mrf.push(q);
        } else if ((isCik && qNum >= 65 && qNum <= 80) || tId.includes('mevzuat')) {
          mvz.push(q);
        } else if ((isCik && qNum >= 29 && qNum <= 40) || tId.includes('egitim') || tId.includes('olcme') || tId.includes('oyt')) {
          egt.push(q);
        } else if ((isCik && qNum >= 17 && qNum <= 28) || tId.includes('inkilap')) {
          ink.push(q);
        } else if ((isCik && qNum >= 1 && qNum <= 16) || tId.includes('cogr') || tId.includes('yurttaslik') || tId.includes('guncel')) {
          gk.push(q);
        }
      }
      return [
        ...this.shuffleArray(gk).slice(0, 16),
        ...this.shuffleArray(ink).slice(0, 12),
        ...this.shuffleArray(egt).slice(0, 12),
        ...this.shuffleArray(mrf).slice(0, 24),
        ...this.shuffleArray(mvz).slice(0, 16)
      ];
    }

    if (filterKey === 'maarif_deneme_24') {
      const mrf = allQuestions.filter(q => {
        const qNum = q.questionNumber || 0;
        const tName = (q.topicName || q.testTitle || '').toLowerCase();
        return tName.includes('2026') && qNum >= 41 && qNum <= 64;
      });
      return this.shuffleArray(mrf).slice(0, 24);
    }

    if (filterKey === 'mevzuat_deneme_16') {
      const mvz = allQuestions.filter(q => {
        const qNum = q.questionNumber || 0;
        const tName = (q.topicName || q.testTitle || '').toLowerCase();
        const tId = (q.topicId || q.testId || '').toLowerCase();
        const isCik = tName.includes('ekys') || tName.includes('çıkmış') || tId.includes('ekys');
        return (isCik && qNum >= 65 && qNum <= 80) || tId.includes('mevzuat');
      });
      return this.shuffleArray(mvz).slice(0, 16);
    }

    if (filterKey === 'inkilap_deneme_12') {
      const ink = allQuestions.filter(q => {
        const qNum = q.questionNumber || 0;
        const tId = (q.topicId || q.testId || '').toLowerCase();
        const isOfficial = (q.testId && q.testId.startsWith('ekys')) || (q.id && q.id.startsWith('ekys'));
        return (isOfficial && qNum >= 17 && qNum <= 28) || tId.includes('inkilap');
      });
      return this.shuffleArray(ink).slice(0, 12);
    }

    if (filterKey === 'egitim_deneme_12') {
      const egt = allQuestions.filter(q => {
        const qNum = q.questionNumber || 0;
        const tName = (q.topicName || q.testTitle || '').toLowerCase();
        const tId = (q.topicId || q.testId || '').toLowerCase();
        const isCik = tName.includes('ekys') || tName.includes('çıkmış') || tId.includes('ekys');
        return (isCik && qNum >= 29 && qNum <= 40) || tId.includes('egitim') || tId.includes('olcme') || tId.includes('oyt');
      });
      return this.shuffleArray(egt).slice(0, 12);
    }

    if (filterKey === 'genel_kultur_deneme_16') {
      const gk = allQuestions.filter(q => {
        const qNum = q.questionNumber || 0;
        const tName = (q.topicName || q.testTitle || '').toLowerCase();
        const tId = (q.topicId || q.testId || '').toLowerCase();
        const isCik = tName.includes('ekys') || tName.includes('çıkmış') || tId.includes('ekys');
        return (isCik && qNum >= 1 && qNum <= 16) || tId.includes('cogr') || tId.includes('yurttaslik') || tId.includes('guncel');
      });
      return this.shuffleArray(gk).slice(0, 16);
    }

    const filtered = allQuestions.filter(q => {
      const qText = (q.questionText || q.question || '').toLowerCase();
      const tName = [(q.testTitle || ''), (q.testName || ''), (q.topicName || '')].join(' ').toLowerCase();
      const tId = [(q.testId || ''), (q.topicId || ''), (q.id || '')].join(' ').toLowerCase();
      const isCikmis = tName.includes('ekys') || tName.includes('çıkmış') || tId.includes('ekys');
      const qNum = q.questionNumber || 0;
      // TYMM (Türkiye Yüzyılı Maarif Modeli) Testleri
      if (filterKey === 'egitim_tymm_1' || filterKey === 'tymm_1') return (q.testId === 'egitim_tymm_1' || tId === 'egitim_tymm_1' || tName.includes('yetkin ve erdemli'));
      if (filterKey === 'egitim_tymm_2' || filterKey === 'tymm_2') return (q.testId === 'egitim_tymm_2' || tId === 'egitim_tymm_2' || tName.includes('temel yaklaşım'));
      if (filterKey === 'egitim_tymm_3' || filterKey === 'tymm_3') return (q.testId === 'egitim_tymm_3' || tId === 'egitim_tymm_3' || (tName.includes('beceriler ve eğilimler') && !tName.includes('kavramsal') && !tId.includes('tymm_4')));
      if (filterKey === 'egitim_tymm_4' || filterKey === 'tymm_4') return (q.testId === 'egitim_tymm_4' || tId === 'egitim_tymm_4');
      if (filterKey === 'egitim_tymm_5' || filterKey === 'tymm_5') return (q.testId === 'egitim_tymm_5' || tId === 'egitim_tymm_5');
      if (filterKey === 'egitim_tymm_6' || filterKey === 'tymm_6') return (q.testId === 'egitim_tymm_6' || tId === 'egitim_tymm_6');
      if (filterKey === 'egitim_tymm_tum' || filterKey === 'tymm_all') {
        return q.testId === 'egitim_tymm_1' || q.testId === 'egitim_tymm_2' || q.testId === 'egitim_tymm_3' || q.testId === 'egitim_tymm_4' || q.testId === 'egitim_tymm_5' || q.testId === 'egitim_tymm_6' || (q.testId && q.testId.startsWith('egitim_tymm_'));
      }

      // 1. Özel Video Tarama & Yeni Münferit Coğrafya & Eğitim Bilimleri Testleri
      if (filterKey === 'anayasa_video_tarama_1' || filterKey === 'anayasa_test_1') return (q.testId === 'anayasa_test_1' || tId === 'anayasa_test_1' || tId === 'anayasa_video_tarama_1');
      if (filterKey === 'anayasa_2027_test_1' || filterKey === 'anayasa_2027_1') return q.testId === 'anayasa_2027_test_1';
      if (filterKey === 'anayasa_2027_test_2' || filterKey === 'anayasa_2027_2') return q.testId === 'anayasa_2027_test_2';
      if (filterKey === 'anayasa_2027_test_3' || filterKey === 'anayasa_2027_3') return q.testId === 'anayasa_2027_test_3';
      if (filterKey === 'anayasa_2027_test_4' || filterKey === 'anayasa_2027_4') return q.testId === 'anayasa_2027_test_4';
      if (filterKey === 'anayasa_2027_test_5_1' || filterKey === 'anayasa_2027_5_1') return q.testId === 'anayasa_2027_test_5_1';
      if (filterKey === 'anayasa_2027_test_5_2' || filterKey === 'anayasa_2027_5_2') return q.testId === 'anayasa_2027_test_5_2';
      if (filterKey === 'anayasa_2027_test_6_1' || filterKey === 'anayasa_2027_6_1') return q.testId === 'anayasa_2027_test_6_1';
      if (filterKey === 'anayasa_2027_test_6_2' || filterKey === 'anayasa_2027_6_2') return q.testId === 'anayasa_2027_test_6_2';
      if (filterKey === 'anayasa_2027_test_6_3' || filterKey === 'anayasa_2027_6_3') return q.testId === 'anayasa_2027_test_6_3';
      if (filterKey === 'anayasa_2027_test_6_tam' || filterKey === 'anayasa_2027_6_tam') return (q.testId === 'anayasa_2027_test_6_1' || q.testId === 'anayasa_2027_test_6_2' || q.testId === 'anayasa_2027_test_6_3');
      if (filterKey === 'anayasa_2027_test_7_1' || filterKey === 'anayasa_2027_7_1') return q.testId === 'anayasa_2027_test_7_1';
      if (filterKey === 'anayasa_2027_test_7_2' || filterKey === 'anayasa_2027_7_2') return q.testId === 'anayasa_2027_test_7_2';
      if (filterKey === 'anayasa_2027_test_7_3' || filterKey === 'anayasa_2027_7_3') return q.testId === 'anayasa_2027_test_7_3';
      if (filterKey === 'anayasa_2027_test_7_tam' || filterKey === 'anayasa_2027_7_tam') return (q.testId === 'anayasa_2027_test_7_1' || q.testId === 'anayasa_2027_test_7_2' || q.testId === 'anayasa_2027_test_7_3');
      if (filterKey === 'anayasa_2027_test_8_1' || filterKey === 'anayasa_2027_8_1') return q.testId === 'anayasa_2027_test_8_1';
      if (filterKey === 'anayasa_2027_test_8_2' || filterKey === 'anayasa_2027_8_2') return q.testId === 'anayasa_2027_test_8_2';
      if (filterKey === 'anayasa_2027_test_8_3' || filterKey === 'anayasa_2027_8_3') return q.testId === 'anayasa_2027_test_8_3';
      if (filterKey === 'anayasa_2027_test_8_4' || filterKey === 'anayasa_2027_8_4') return q.testId === 'anayasa_2027_test_8_4';
      if (filterKey === 'anayasa_2027_test_8_5' || filterKey === 'anayasa_2027_8_5') return q.testId === 'anayasa_2027_test_8_5';
      if (filterKey === 'anayasa_2027_test_8_6' || filterKey === 'anayasa_2027_8_6') return q.testId === 'anayasa_2027_test_8_6';
      if (filterKey === 'anayasa_2027_test_8_7' || filterKey === 'anayasa_2027_8_7') return q.testId === 'anayasa_2027_test_8_7';
      if (filterKey === 'anayasa_2027_test_9_1' || filterKey === 'anayasa_2027_9_1') return q.testId === 'anayasa_2027_test_9_1';
      if (filterKey === 'anayasa_2027_test_9_2' || filterKey === 'anayasa_2027_9_2') return q.testId === 'anayasa_2027_test_9_2';
      if (filterKey === 'anayasa_2027_test_9_3' || filterKey === 'anayasa_2027_9_3') return q.testId === 'anayasa_2027_test_9_3';
      if (filterKey === 'anayasa_2027_test_9_4' || filterKey === 'anayasa_2027_9_4') return q.testId === 'anayasa_2027_test_9_4';
      if (filterKey === 'anayasa_2027_deneme_1') return q.testId === 'anayasa_2027_deneme_1';
      if (filterKey === 'anayasa_2027_deneme_2') return q.testId === 'anayasa_2027_deneme_2';
      if (filterKey === 'mevzuat_1cbk_t1') return q.testId === 'mevzuat_1cbk_t1';
      if (filterKey === 'mevzuat_1cbk_t2') return q.testId === 'mevzuat_1cbk_t2';
      if (filterKey === 'mevzuat_1cbk_t3') return q.testId === 'mevzuat_1cbk_t3';
      if (filterKey === 'mevzuat_1cbk_quizizz_28' || filterKey === 'mevzuat_1cbk_quizizz') return q.testId === 'mevzuat_1cbk_quizizz_28';
      if (filterKey === 'mevzuat_1cbk_t4_1') return q.testId === 'mevzuat_1cbk_t4_1';
      if (filterKey === 'mevzuat_1cbk_t4_2') return q.testId === 'mevzuat_1cbk_t4_2';
      if (filterKey === 'mevzuat_1cbk_t4_3') return q.testId === 'mevzuat_1cbk_t4_3';
      if (filterKey === 'mevzuat_1cbk_t4_tam') return (q.testId === 'mevzuat_1cbk_t4_1' || q.testId === 'mevzuat_1cbk_t4_2' || q.testId === 'mevzuat_1cbk_t4_3');
      if (filterKey === 'mevzuat_4688_peki_1') return q.testId === 'mevzuat_4688_peki_1';
      if (filterKey === 'mevzuat_4688_peki_2') return q.testId === 'mevzuat_4688_peki_2';
      if (filterKey === 'mevzuat_4688_peki_3') return q.testId === 'mevzuat_4688_peki_3';
      if (filterKey === 'mevzuat_4688_quiz_1') return q.testId === 'mevzuat_4688_quiz_1';
      if (filterKey === 'mevzuat_4688_quiz_2') return q.testId === 'mevzuat_4688_quiz_2';
      if (filterKey === 'mevzuat_657_t1') return q.testId === 'mevzuat_657_t1';
      if (filterKey === 'mevzuat_657_t2') return q.testId === 'mevzuat_657_t2';
      if (filterKey === 'mevzuat_657_t3') return q.testId === 'mevzuat_657_t3';
      if (filterKey === 'mevzuat_657_t4') return q.testId === 'mevzuat_657_t4';
      if (filterKey === 'mevzuat_657_t5') return q.testId === 'mevzuat_657_t5';
      if (filterKey === 'mevzuat_657_t6') return q.testId === 'mevzuat_657_t6';
      if (filterKey === 'mevzuat_657_t7') return q.testId === 'mevzuat_657_t7';
      if (filterKey === 'mevzuat_657_t8') return q.testId === 'mevzuat_657_t8';
      if (filterKey === 'egitim_guvenli_okul_kriz_1' || filterKey === 'guvenli_okul_1') return q.testId === 'egitim_guvenli_okul_kriz_1';
      if (filterKey === 'egitim_guvenli_okul_kriz_2') return q.testId === 'egitim_guvenli_okul_kriz_2';
      if (filterKey === 'egitim_guvenli_okul_kriz_3') return q.testId === 'egitim_guvenli_okul_kriz_3';
      if (filterKey === 'egitim_yonetimi_kuram_1') return q.testId === 'egitim_yonetimi_kuram_1';
      if (filterKey === 'egitim_yonetimi_kuram_2') return q.testId === 'egitim_yonetimi_kuram_2';
      if (filterKey === 'egitim_yonetimi_kuram_3') return q.testId === 'egitim_yonetimi_kuram_3';
      if (filterKey === 'egitim_yonetimi_kuram_4') return q.testId === 'egitim_yonetimi_kuram_4';
      if (filterKey === 'egitim_video_test_1') return (q.testId === 'egitim_video_test_1' || tId === 'egitim_video_test_1');
      if (filterKey === 'egitim_video_test_2') return (q.testId === 'egitim_video_test_2' || tId === 'egitim_video_test_2');
      if (filterKey === 'egitim_video_test_3') return (q.testId === 'egitim_video_test_3' || tId === 'egitim_video_test_3');
      if (filterKey === 'egitim_video_test_4_1') return (q.testId === 'egitim_video_test_4_1' || tId === 'egitim_video_tarama_4_1');
      if (filterKey === 'egitim_video_test_4_2') return (q.testId === 'egitim_video_test_4_2' || tId === 'egitim_video_tarama_4_2');
      if (filterKey === 'egitim_video_test_4') return (q.testId === 'egitim_video_test_4_1' || q.testId === 'egitim_video_test_4_2' || q.testId === 'egitim_video_test_4');
      if (filterKey === 'egitim_video_test_5') return (q.testId === 'egitim_video_test_5' || tId === 'egitim_video_test_5');
      if (filterKey === 'egitim_video_test_6') return (q.testId === 'egitim_video_test_6' || tId === 'egitim_video_test_6');
      if (filterKey === 'egitim_video_test_7') return (q.testId === 'egitim_video_test_7' || tId === 'egitim_video_test_7');
      if (filterKey === 'egitim_video_test_8') return (q.testId === 'egitim_video_test_8' || tId === 'egitim_video_test_8');
      if (filterKey === 'egitim_video_tarama_tum' || filterKey === 'egitim_video_tarama') {
        return (q.testId && q.testId.startsWith('egitim_video_test_'));
      }
      if (filterKey === 'egitim_po_kamp_1') return q.testId === 'egitim_po_kamp_1';
      if (filterKey === 'egitim_po_kamp_2') return q.testId === 'egitim_po_kamp_2';
      if (filterKey === 'egitim_oyt_kamp_1') return q.testId === 'egitim_oyt_kamp_1';
      if (filterKey === 'egitim_oyt_kamp_2') return q.testId === 'egitim_oyt_kamp_2';
      if (filterKey === 'egitim_olcme_kamp_1') return q.testId === 'egitim_olcme_kamp_1';
      if (filterKey === 'egitim_olcme_kamp_2') return q.testId === 'egitim_olcme_kamp_2';
      if (filterKey === 'egitim_guvenli_kamp_1') return q.testId === 'egitim_guvenli_kamp_1';
      if (filterKey === 'egitim_guvenli_kamp_2') return q.testId === 'egitim_guvenli_kamp_2';
      if (filterKey === 'egitim_program_okuryazarligi' || filterKey === 'egitim_prog_gel_1' || filterKey === 'prog_gel_test_1') {
        if (q.testId === 'egitim_po_kamp_1' || q.testId === 'egitim_po_kamp_2') return false;
        return (q.testId === 'egitim_program_okuryazarligi' || q.testId === 'egitim_prog_gel_1' || tId === 'egitim_program_okuryazarligi' || (tName.includes('program okuryazarlığı') || (tName.includes('program geliştirme') && tName.includes('1'))));
      }
      if (filterKey === 'egitim_oyt_ders_3' || filterKey === 'egitim_oyt_3' || filterKey === 'oyt_ders_3') {
        return (q.testId === 'egitim_oyt_konu_testi' || tId === 'egitim_oyt') && (qNum >= 1 && qNum <= 9);
      }
      if (filterKey === 'egitim_oyt_konu_testi' || filterKey === 'egitim_oyt_1' || filterKey === 'oyt_test_1') {
        if (q.testId === 'egitim_oyt_kamp_1' || q.testId === 'egitim_oyt_kamp_2') return false;
        return (q.testId === 'egitim_oyt_konu_testi' || tId === 'egitim_oyt' || tName.includes('öğretim yöntem ve teknikleri'));
      }
      if (filterKey === 'egitim_oyt_test_4' || filterKey === 'oyt_test_4' || filterKey === 'oyt4') {
        return (q.testId === 'egitim_oyt_test_4');
      }
      if (filterKey === 'egitim_oyt_test_5' || filterKey === 'oyt_test_5' || filterKey === 'oyt5') {
        return (q.testId === 'egitim_oyt_test_5');
      }
      if (filterKey === 'egitim_oyt_test_6' || filterKey === 'oyt_test_6' || filterKey === 'oyt6') {
        return (q.testId === 'egitim_oyt_test_6');
      }
      if (filterKey === 'egitim_olcme_test_1' || filterKey === 'egitim_olcme_1' || filterKey === 'olcme_test_1') {
        return (q.testId === 'egitim_olcme_test_1' || tId === 'egitim_olcme_test_1');
      }
      if (filterKey === 'egitim_olcme_test_2') return q.testId === 'egitim_olcme_test_2';
      if (filterKey === 'egitim_olcme_test_3') return q.testId === 'egitim_olcme_test_3';
      if (filterKey === 'egitim_olcme_test_4') return q.testId === 'egitim_olcme_test_4';
      if (filterKey === 'egitim_olcme_ders_5' || filterKey === 'olcme_ders_5') {
        return (q.testId === 'egitim_olcme_ders_5' || tId === 'egitim_olcme_ders_5');
      }
      if (filterKey === 'egitim_oyt_olcme_karma_7' || filterKey === 'oyt_olcme_7') {
        return (q.testId === 'egitim_oyt_olcme_karma_7' || tId === 'egitim_oyt_olcme_karma_7');
      }
      if (filterKey === 'cogr1') return (q.testId === 'cogr1' || tId === 'cogr_tarama_1' || (tName.includes('tarama 1') && tName.includes('coğrafya')));
      if (filterKey === 'cogr2') return (q.testId === 'cogr2' || tId === 'cogr_tarama_2' || (tName.includes('tarama 2') && tName.includes('coğrafya')));
      if (filterKey === 'cogr3') return (q.testId === 'cogr3' || tId === 'cogr_tarama_3' || (tName.includes('tarama 3') && tName.includes('coğrafya')));
      if (filterKey === 'cogr4') return (q.testId === 'cogr4' || tId === 'cogr_tarama_4' || (tName.includes('tarama 4') && tName.includes('coğrafya')));
      if (filterKey === 'cogr5' || filterKey.startsWith('cogr5_')) return (q.testId === filterKey || (filterKey === 'cogr5' && q.testId.startsWith('cogr5_')));
      if (filterKey.startsWith('cogr_hafta')) return q.testId === filterKey || (filterKey === 'cogr_hafta1' && q.testId.startsWith('cogr_hafta1_')) || (filterKey === 'cogr_hafta3' && q.testId.startsWith('cogr_hafta3_')) || (filterKey === 'cogr_hafta4' && q.testId.startsWith('cogr_hafta4_'));
      if (filterKey === 'cogr_ders7_1') return (q.testId === 'cogr_ders7_1' || tId === 'cogr_ders7_1');
      if (filterKey === 'cogr_ders7_2') return (q.testId === 'cogr_ders7_2' || tId === 'cogr_ders7_2');
      if (filterKey === 'cogr_tarama') return (['cogr1', 'cogr2', 'cogr3', 'cogr4', 'cogr_ders7_1', 'cogr_ders7_2'].includes(q.testId) || (q.testId && (q.testId.startsWith('cogr5') || q.testId.startsWith('cogr_hafta') || q.testId.startsWith('cogr_test_'))) || tId.startsWith('cogr_tarama') || tId.startsWith('cogr_hafta'));

      // Münferit Coğrafya Testleri (Örn: cogr_test_22 Tarım, cogr_test_23 Hayvancılık vb.)
      if (filterKey.startsWith('cogr_test_')) {
        return q.testId === filterKey;
      }

      // Konu Bazlı Coğrafya Karma Filtreleri
      if (filterKey === 'cogr_ekonomi') return q.topicId === 'cogr_ekonomi' || (q.testId && ['cogr_test_22', 'cogr_test_23', 'cogr_test_24', 'cogr_test_25', 'cogr_ders7_1', 'cogr_ders7_2'].includes(q.testId));
      if (filterKey === 'cogr_yer') return q.topicId === 'cogr_yer' || (q.testId && ['cogr_test_2', 'cogr_test_3', 'cogr_test_5', 'cogr_test_6', 'cogr_test_7', 'cogr_test_8', 'cogr_test_9', 'cogr_test_10', 'cogr_test_11', 'cogr_test_15', 'cogr_test_16'].includes(q.testId));
      if (filterKey === 'cogr_iklim') return q.topicId === 'cogr_iklim' || (q.testId && ['cogr_test_17', 'cogr_test_18_1', 'cogr_test_18_2'].includes(q.testId));
      if (filterKey === 'cogr_toprak_afet') return q.topicId === 'cogr_toprak_afet' || (q.testId && ['cogr_test_12', 'cogr_test_13', 'cogr_test_14'].includes(q.testId));
      if (filterKey === 'cogr_nufus') return q.topicId === 'cogr_nufus' || (q.testId && ['cogr_test_19', 'cogr_test_20', 'cogr_test_21'].includes(q.testId));
      if (filterKey === 'cogr_konum') return q.topicId === 'cogr_konum' || (q.testId && ['cogr_test_1', 'cogr_test_4'].includes(q.testId));
      if (filterKey === 'cogr_cikmis') {
        if (q.testId === 'cogr_test_cikmis_secki') return false; // Münferit seçki testidir, resmî çıkmış havuzuna karışmasın
        // Yalnızca resmî EKYS sınavları (ekys2019..2026) çıkmış coğrafya sorularını al
        const isOfficialCikmis = tId.includes('ekys') || (q.id && q.id.startsWith('ekys'));
        if (!isOfficialCikmis) return false;

        const yMatch = (tName + ' ' + tId + ' ' + (q.id || '')).match(/\b(2019|2020|2021|2022|2023|2024|2025|2026)\b/);
        const y = yMatch ? yMatch[1] : '';
        if (y === '2024') return (qNum >= 7 && qNum <= 10) || qNum === 12;
        if (y === '2022') return qNum >= 6 && qNum <= 12;
        return qNum >= 6 && qNum <= 10;
      }
      if (filterKey === 'tarih1') return (q.testId === 'tarih1' || tId === 'tarih_tarama_1' || (tName.includes('tarama 1') && tName.includes('tarih')));
      if (filterKey === 'tarih2') return (q.testId === 'tarih2' || tId === 'tarih_tarama_2' || (tName.includes('tarama 2') && tName.includes('tarih')));
      if (filterKey === 'tarih3') return (q.testId === 'tarih3' || tId === 'tarih_tarama_3' || (tName.includes('tarama 3') && tName.includes('tarih')));
      if (filterKey === 'tarih4_1') return (q.testId === 'tarih4_1' || tId === 'tarih_tarama_4_1');
      if (filterKey === 'tarih4_2') return (q.testId === 'tarih4_2' || tId === 'tarih_tarama_4_2');
      if (filterKey === 'tarih4_3') return (q.testId === 'tarih4_3' || tId === 'tarih_tarama_4_3');
      if (filterKey === 'tarih4') return (q.testId === 'tarih4_1' || q.testId === 'tarih4_2' || q.testId === 'tarih4_3' || q.testId === 'tarih4');
      if (filterKey === 'tarih5') return (q.testId === 'tarih5' || tId === 'tarih_tarama_5' || (tName.includes('tarama 5') && tName.includes('tarih')));
      if (filterKey === 'tarih6') return (q.testId === 'tarih6' || tId === 'tarih_tarama_6' || (tName.includes('tarama 6') && tName.includes('tarih')));
      if (filterKey === 'tarih7') return (q.testId === 'tarih7' || tId === 'tarih_tarama_7' || (tName.includes('tarama 7') && tName.includes('tarih')));
      if (filterKey === 'tarih8') return (q.testId === 'tarih8' || tId === 'tarih_tarama_8' || (tName.includes('tarama 8') && tName.includes('tarih')));
      if (filterKey === 'tarih9_1') return (q.testId === 'tarih9_1' || tId === 'tarih_tarama_9_1');
      if (filterKey === 'tarih9_2') return (q.testId === 'tarih9_2' || tId === 'tarih_tarama_9_2');
      if (filterKey === 'tarih9') return (q.testId === 'tarih9_1' || q.testId === 'tarih9_2' || q.testId === 'tarih9');
      if (filterKey === 'tarih10' || filterKey === 'tarih_turkiye') return (q.testId === 'tarih10' || tId === 'tarih_turkiye' || tName.includes('tarih 10'));
      if (filterKey === 'tarih11' || filterKey === 'tarih_osmanli_1') return (q.testId === 'tarih11' || tId === 'tarih_osmanli_1' || tName.includes('tarih 11'));
      if (filterKey === 'tarih12' || filterKey === 'tarih_osmanli_2') return (q.testId === 'tarih12' || tId === 'tarih_osmanli_2' || tName.includes('tarih 12'));
      if (filterKey === 'tarih13' || filterKey === 'tarih_osmanli_3') return (q.testId === 'tarih13' || tId === 'tarih_osmanli_3' || tName.includes('tarih 13'));
      if (filterKey === 'tarih14_1') return (q.testId === 'tarih14_1');
      if (filterKey === 'tarih14_2') return (q.testId === 'tarih14_2');
      if (filterKey === 'tarih14_3') return (q.testId === 'tarih14_3');
      if (filterKey === 'tarih14_4') return (q.testId === 'tarih14_4');
      if (filterKey === 'tarih14_5') return (q.testId === 'tarih14_5');
      if (filterKey === 'tarih14') return (q.testId && q.testId.startsWith('tarih14_'));
      if (filterKey === 'tarih15') return (q.testId === 'tarih15');
      if (filterKey === 'tarih16') return (q.testId === 'tarih16');
      if (filterKey.startsWith('inkilap_sk_')) return (q.testId === filterKey);
      if (filterKey.startsWith('inkilap_deneme_')) return (q.testId === filterKey);
      if (filterKey === 'inkilap_bolum1_t4') return (q.testId === 'inkilap_bolum1_t4');
      if (filterKey === 'inkilap_bolum1_t5') return (q.testId === 'inkilap_bolum1_t5');
      if (filterKey === 'inkilap_bolum1_t1') return (q.testId === 'inkilap_bolum1_t1');
      if (filterKey === 'inkilap_bolum1_t2') return (q.testId === 'inkilap_bolum1_t2');
      if (filterKey === 'inkilap_bolum1_t3') return (q.testId === 'inkilap_bolum1_t3');
      if (filterKey === 'tarih17') return (q.testId === 'tarih17');
      if (filterKey === 'tarih_video4') return (q.testId === 'tarih4_2' || q.testId === 'tarih4_3' || q.testId === 'tarih_video4');
      if (filterKey === 'tarih_tarama') return (q.testId && (q.testId.startsWith('tarih') || q.testId.startsWith('tarih_video')));

      // 2. Yıl + Konu Bazlı Çıkmış Soru Filtreleri (Örn: ekys_2024_mevzuat_222, ekys_2023_cogr, ekys_2025_tarih)
      const yrMatch = filterKey.match(/^ekys_(\d{4})_(.+)$/);
      if (yrMatch) {
        const year = yrMatch[1];
        const sub = yrMatch[2];
        const isYear = tName.includes(year) || tId.includes(year) || (q.testId && q.testId.includes(year)) || (q.id && q.id.includes(year));
        if (!isYear) return false;

        // 1. Tarih (2024'te Soru 1-6; diğer yıllarda Soru 1-5)
        if (sub === 'tarih') {
          if (q.testId === 'cogr_test_cikmis_secki') return false;
          if (tId.includes('tarih') && !tId.includes('inkilap')) return true;
          if (year === '2024') return qNum >= 1 && qNum <= 6;
          return qNum >= 1 && qNum <= 5;
        }
        if (sub === 'tarih_all' || sub === 'tarih_tam' || sub === 'tarih_inkilap') {
          if (q.testId === 'cogr_test_cikmis_secki') return false;
          return tId.includes('tarih') || tId.includes('inkilap');
        }

        // 2. Coğrafya
        if (sub === 'cogr' || sub === 'cografya') {
          if (q.testId === 'cogr_test_cikmis_secki') return false; // Münferit seçki havuzunu engelle
          return tId.includes('cogr');
        }

        // 3. Temel Yurttaşlık
        if (sub === 'yurttaslik') {
          if (q.testId === 'cogr_test_cikmis_secki') return false;
          return tId.includes('yurttaslik');
        }

        // 4. Güncel ve Kültürel Olaylar
        if (sub === 'guncel') {
          if (q.testId === 'cogr_test_cikmis_secki') return false;
          return tId.includes('guncel');
        }
        const isOfficialYr = (q.testId && q.testId.startsWith('ekys')) || (q.id && q.id.startsWith('ekys'));
        if (sub === 'inkilap') return isOfficialYr && tId.includes('inkilap');
        if (sub === 'degerler') return isOfficialYr && tId.includes('degerler');
        if (sub === 'egitim') return isOfficialYr && tId.includes('egitim') && !tId.includes('yonetim') && !tId.includes('degerler') && !tId.includes('etik');
        if (sub === 'yonetim') return isOfficialYr && tId.includes('yonetim');
        if (sub === 'egitim_all' || sub === 'egitim_tam' || sub === 'egitim_yonetim') {
          if (year === '2026') return isOfficialYr && tId.includes('yonetim');
          return isOfficialYr && (tId.includes('egitim') || tId.includes('yonetim')) && !tId.includes('degerler') && !tId.includes('etik');
        }
        if (sub === 'mevzuat_anayasa') return isOfficialYr && tId.includes('mevzuat_anayasa');
        if (sub === 'mevzuat_657') return isOfficialYr && tId.includes('mevzuat_657');
        if (sub === 'mevzuat_1739') return isOfficialYr && tId.includes('mevzuat_1739');
        if (sub === 'mevzuat_222') return isOfficialYr && tId.includes('mevzuat_222');
        if (sub === 'mevzuat_5018') return isOfficialYr && tId.includes('mevzuat_5018');
        if (sub === 'mevzuat_4483') return isOfficialYr && tId.includes('mevzuat_4483');
        if (sub === 'mevzuat_4688') return isOfficialYr && tId.includes('mevzuat_4688');
        if (sub === 'mevzuat_5442') return isOfficialYr && tId.includes('mevzuat_5442');
        if (sub === 'mevzuat_3071') return isOfficialYr && tId.includes('mevzuat_3071');
        if (sub === 'mevzuat_1cbk') return isOfficialYr && tId.includes('mevzuat_1cbk');
        if (sub === 'mevzuat_all' || sub === 'mevzuat_tam') return isOfficialYr && tId.includes('mevzuat');
      }

      // 3. Tam Yıl Çıkmış Sınavlar (Örn: ekys_2026, ekys_2025, ekys_2024, ekys_2023)
      if (/^ekys_\d{4}$/.test(filterKey)) {
        const year = filterKey.replace('ekys_', '');
        return q.testId === `ekys${year}_tam`;
      }
      if (filterKey.startsWith('ekys_')) {
        if (q.testId === 'cogr_test_cikmis_secki') return false;
        const year = filterKey.replace('ekys_', '');
        return (q.testId && q.testId.includes(year)) || (q.id && q.id.includes(year));
      }

      // 4. Genel Alan Filtreleri (Tüm Yıllar Karma Testler)
      if (filterKey === 'cografya') {
        if (tId.includes('cogr') || tName.includes('coğrafya')) return true;
        if (isCikmis && qNum >= 6 && qNum <= 12) return true;
        if (qText.includes('coğrafya') || qText.includes('iklim') || qText.includes('harita') || qText.includes('erozyon') || qText.includes('jeomorfoloji')) return true;
        return false;
      }

      if (filterKey === 'tarih') {
        if (tId.includes('cogr') || tName.includes('coğrafya')) return false;
        if (tId.includes('tarih') && !tId.includes('inkilap')) return true;
        const isOfficialTarih = (q.testId && q.testId.startsWith('ekys')) || (q.id && q.id.startsWith('ekys'));
        const is2024Tarih = tName.includes('2024') || (q.testId && q.testId.includes('2024'));
        if (isOfficialTarih && (is2024Tarih ? (qNum >= 1 && qNum <= 6) : (qNum >= 1 && qNum <= 5))) return true;
        if (qText.includes('osmanlı') || qText.includes('selçuklu') || qText.includes('göktürk') || qText.includes('türk-islam')) return true;
        return false;
      }

      if (filterKey === 'yurttaslik') {
        if (tId.includes('yurttaslik') || qText.includes('yurttaşlık') || qText.includes('normlar') || qText.includes('hukuk') || qText.includes('hsk')) return true;
        return false;
      }

      if (filterKey === 'guncel') {
        if (tId.includes('guncel') || qText.includes('unesco') || qText.includes('nobel') || qText.includes('güncel') || qText.includes('gordion') || qText.includes('mevlânâ') || qText.includes('togg')) return true;
        return false;
      }

      if (filterKey === 'inkilap') {
        if (tId.includes('cogr') || tName.includes('coğrafya')) return false;
        if (tId.includes('inkilap') || qText.includes('atatürk') || qText.includes('nutuk') || qText.includes('lozan') || qText.includes('amasya') || qText.includes('erzurum') || qText.includes('sivas') || qText.includes('cumhuriyetçilik') || qText.includes('laiklik')) return true;
        return false;
      }

      if (filterKey === 'inkilap_cikmis' || filterKey === 'tarih_cikmis') {
        const isOfficialTarih = (q.testId && q.testId.startsWith('ekys')) || (q.id && q.id.startsWith('ekys'));
        if (!isOfficialTarih) return false;
        return tId.includes('tarih') || tId.includes('inkilap');
      }

      if (filterKey === 'tarih_tum') {
        if (tId.includes('cogr') || tName.includes('coğrafya')) return false;
        return tId.includes('tarih') || tId.includes('inkilap');
      }

      if (filterKey === 'genel_kultur_tum') {
        return tId.includes('cogr') || tId.includes('yurttaslik') || tId.includes('guncel');
      }

      const isOfficialEgitim = (q.testId && q.testId.startsWith('ekys')) || (q.id && q.id.startsWith('ekys'));
      const isNonEgitimTest = tId.includes('cogr') || tId.includes('tarih') || tId.includes('anayasa') || tId.includes('mevzuat');

      if (filterKey === 'degerler' || filterKey === 'degerler_egitimi') {
        if (isNonEgitimTest) return false;
        return tId.includes('degerler');
      }

      const is2026 = tName.includes('2026') || tId.includes('2026') || (q.id && q.id.includes('2026'));

      if (filterKey === 'egitim_bilimleri' || filterKey === 'egitim') {
        if (isNonEgitimTest || tId.includes('degerler') || tId.includes('etik')) return false;
        if (isOfficialEgitim && tId.includes('egitim') && !tId.includes('yonetim')) return true;
        if (tId.includes('egitim_bilimleri') || (q.testId && q.testId.startsWith('egitim'))) return true;
        return false;
      }

      if (filterKey === 'egitim_yonetimi' || filterKey === 'yonetim') {
        if (isNonEgitimTest || tId.includes('degerler') || tId.includes('etik')) return false;
        if (tId.includes('egitim_yonetimi') || tId.includes('yonetim')) return true;
        return false;
      }

      if (filterKey === 'maarif' || filterKey === 'maarif_2026') {
        return isOfficialEgitim && is2026 && tId.includes('maarif');
      }

      if (filterKey === 'egitim_cikmis') {
        return isOfficialEgitim && (tId.includes('egitim') || tId.includes('yonetim')) && !tId.includes('degerler') && !tId.includes('etik');
      }

      if (filterKey === 'egitim_tum') {
        if (isNonEgitimTest || tId.includes('degerler') || tId.includes('etik')) return false;
        return tId.includes('egitim') || tId.includes('yonetim');
      }

      // 5. Kanun Bazlı Karma Filtreler
      const qTestId = (q.testId || '').toLowerCase();
      if (filterKey === 'mevzuat_anayasa') {
        return tId.includes('anayasa') || qTestId.includes('anayasa');
      }
      if (filterKey === 'mevzuat_657') {
        return tId.includes('657') || qTestId.includes('657');
      }
      if (filterKey === 'mevzuat_1739') {
        return tId.includes('1739') || qTestId.includes('1739');
      }
      if (filterKey === 'mevzuat_222') {
        return tId.includes('222') || qTestId.includes('222');
      }
      if (filterKey === 'mevzuat_5018') {
        return tId.includes('5018') || qTestId.includes('5018');
      }
      if (filterKey === 'mevzuat_4483') {
        return tId.includes('4483') || qTestId.includes('4483');
      }
      if (filterKey === 'mevzuat_4688') {
        return tId.includes('4688') || qTestId.includes('4688');
      }
      if (filterKey === 'mevzuat_5442') {
        return tId.includes('5442') || qTestId.includes('5442');
      }
      if (filterKey === 'mevzuat_3071') {
        return tId.includes('3071') || qTestId.includes('3071');
      }
      if (filterKey === 'mevzuat_1cbk') {
        return tId.includes('1cbk') || qTestId.includes('1cbk');
      }
      if (filterKey === 'mevzuat' || filterKey === 'mevzuat_tum') {
        return tId.includes('mevzuat') || tId.includes('anayasa') || qTestId.includes('mevzuat') || qTestId.includes('anayasa');
      }
      if (filterKey === 'inkilap_tum') {
        return tId.includes('inkilap');
      }

      return q.testId === filterKey || q.topicId === filterKey;
    });

    // Mükerrer soruları tekilleştir (karma tarama havuzlarında aynı sorunun iki kez çıkmasını engeller)
    if (filterKey === 'cogr_tarama' || filterKey === 'tarih_tarama' || filterKey.endsWith('_tarama')) {
      const seen = new Set();
      return filtered.filter(q => {
        const raw = (q.questionText || q.question || q.text || '').replace(/^Yukarıdaki\s+Türkiye\s+haritasında[^\n]*\n+/i, '').trim().replace(/\s+/g, ' ').toLowerCase();
        if (seen.has(raw)) return false;
        seen.add(raw);
        return true;
      });
    }

    return filtered;
  }

  getAllTestItemsForCategory(categoryKey) {
    const dataMap = this.getSubTopicData();
    const tests = [];
    const visited = new Set();

    const collect = (key) => {
      if (!key || visited.has(key) || !dataMap[key]) return;
      visited.add(key);
      const group = dataMap[key];
      if (group && Array.isArray(group.items)) {
        group.items.forEach(item => {
          if (item.targetSubtopic) {
            collect(item.targetSubtopic);
          } else {
            tests.push(item);
          }
        });
      }
    };

    collect(categoryKey);
    return tests;
  }

  isHistoryMatchForTest(h, testItem) {
    if (!h || !testItem) return false;

    const itemFilterKey = (testItem.filterKey || '').toLowerCase().trim();
    const itemId = (testItem.id || '').toLowerCase().trim();

    const hFilter = (h.filterKey || '').toLowerCase().trim();
    const hTopic = (h.topicId || '').replace(/^subtopic_/, '').toLowerCase().trim();

    // 1. Kesin Anahtar Eşleşmesi (En yüksek öncelik: filterKey veya topicId)
    if (itemFilterKey) {
      if (hFilter && hFilter === itemFilterKey) return true;
      if (hTopic && hTopic === itemFilterKey) return true;
    }
    if (itemId) {
      if (hFilter && hFilter === itemId) return true;
      if (hTopic && hTopic === itemId) return true;
    }

    // 2. Başlık Temelli Birebir Eşleşme (Geriye dönük uyumluluk)
    const cleanItemName = (testItem.name || '').replace(/^[^\w\s\dçğıöşüÇĞİÖŞÜ]+/, '').trim().toLowerCase();
    const hTitle = (h.title || '').replace(/^[^\w\s\dçğıöşüÇĞİÖŞÜ]+/, '').trim().toLowerCase();

    if (cleanItemName && hTitle) {
      const baseHTitle = hTitle.replace(/\s*\([^)]*\)\s*$/, '').trim();
      const baseItemName = cleanItemName.replace(/\s*\([^)]*\)\s*$/, '').trim();
      if (baseHTitle === baseItemName) return true;
    }

    return false;
  }

  openSubTopicModal(categoryKey) {
    const dataMap = this.getSubTopicData();
    const data = dataMap[categoryKey];
    if (!data) return;

    const modalTitleEl = document.getElementById('subtopic-modal-title');
    const modalDescEl = document.getElementById('subtopic-modal-desc');
    const modalGridEl = document.getElementById('subtopic-modal-cards-grid') || document.getElementById('subtopic-items-grid');

    let backBtnHtml = '';
    if (data.parentKey) {
      backBtnHtml = `<button class="btn btn-secondary btn-sm" style="padding: 4px 10px; font-size: 0.8rem; margin-right: 8px; border-radius: 6px;" onclick="app.openSubTopicModal('${data.parentKey}')">⬅️ Geri Dön</button>`;
    }

    if (modalTitleEl) modalTitleEl.innerHTML = `${backBtnHtml}<span>📚</span> ${data.title}`;
    if (modalDescEl) modalDescEl.textContent = data.desc;

    const history = window.storageService ? window.storageService.getQuizHistory() : [];
    const isSoruKampi = String(categoryKey || '').includes('soru-kampi');
    const kampResets = this.getKampResets();

    if (modalGridEl) {
      modalGridEl.innerHTML = data.items.map(item => {
        const questions = this.getQuestionsForFilter(item.filterKey);
        const qCount = questions.length;

        // Bu alt konuya / teste ait çözülen geçmiş (Birebir kesin eşleşme; Soru Kampı'nda sıfırlananlar sadece sıfırlama sonrası kayıtları gösterir)
        const resetTs = isSoruKampi ? Number(kampResets[item.filterKey] || 0) : 0;
        const itemHistory = history.filter(h => {
          if (!this.isHistoryMatchForTest(h, item)) return false;
          if (resetTs > 0) {
            const hTs = h.date ? new Date(h.date).getTime() : 0;
            return hTs > resetTs;
          }
          return true;
        });

        // Bu teste ait tüm denemeler içerisinden EN YÜKSEK DOĞRU SAYISINA sahip denemeyi bul
        let bestAttempt = null;
        if (itemHistory.length > 0) {
          itemHistory.forEach(h => {
            const c = Number(h.correctCount) || 0;
            const s = Number(h.score) || 0;
            if (!bestAttempt) {
              bestAttempt = h;
            } else {
              const bestC = Number(bestAttempt.correctCount) || 0;
              const bestS = Number(bestAttempt.score) || 0;
              if (c > bestC || (c === bestC && s > bestS)) {
                bestAttempt = h;
              }
            }
          });
        }

        const itemSolved = bestAttempt ? (bestAttempt.totalQuestions || qCount || ((bestAttempt.correctCount || 0) + (bestAttempt.wrongCount || 0))) : 0;
        const itemCorrect = bestAttempt ? (bestAttempt.correctCount || 0) : 0;
        const itemWrong = bestAttempt ? (bestAttempt.wrongCount || 0) : 0;
        const itemAccuracy = (bestAttempt && itemSolved > 0) ? Math.round((itemCorrect / itemSolved) * 100) : 0;

        // Eğer bu bir alt kategori kartı ise (örneğin Coğrafya Testleri, Tarih Testleri vb.)
        if (item.targetSubtopic) {
          const subTests = this.getAllTestItemsForCategory(item.targetSubtopic);
          const subTotalTests = subTests.length;
          const isTargetKamp = String(item.targetSubtopic || '').includes('soru-kampi');
          let subSolvedCount = 0;
          subTests.forEach(st => {
            const stResetTs = isTargetKamp ? Number(kampResets[st.filterKey] || 0) : 0;
            const isSolved = history.some(h => {
              if (!this.isHistoryMatchForTest(h, st)) return false;
              if (stResetTs > 0) {
                const hTs = h.date ? new Date(h.date).getTime() : 0;
                return hTs > stResetTs;
              }
              return true;
            });
            if (isSolved) subSolvedCount++;
          });
          const subTestRate = subTotalTests > 0 ? Math.min(100, Math.round((subSolvedCount / subTotalTests) * 100)) : 0;

          return `
            <div class="card subtopic-test-card" style="border: 1px solid var(--border-active); background: var(--bg-card); display: flex; flex-direction: column; justify-content: space-between; cursor: pointer; transition: all 0.2s;" onclick="app.openSubTopicModal('${item.targetSubtopic}')" onmouseover="this.style.borderColor='#6366f1'; this.style.transform='translateY(-2px)'" onmouseout="this.style.borderColor='var(--border-active)'; this.style.transform='none'">
              <div>
                <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 10px;">
                  <span style="font-size: 30px;">${item.icon}</span>
                  <div style="display: flex; gap: 6px; flex-wrap: wrap;">
                    <span class="badge badge-info" style="font-size: 0.72rem; font-weight: 700;">
                      ${qCount > 0 ? qCount + ' Soru Mevcut' : 'Testler Hazır'}
                    </span>
                    <span class="badge test-tag-badge" style="background: rgba(99, 102, 241, 0.2); color: #a5b4fc; font-size: 0.72rem;">
                      ${item.badge}
                    </span>
                  </div>
                </div>
                <h3 style="font-size: 1.08rem; font-weight: 700; margin-bottom: 6px; color: var(--text-primary);">${item.name}</h3>
                <p style="font-size: 0.82rem; color: var(--text-secondary); line-height: 1.4; margin-bottom: 14px;">
                  ${item.desc}
                </p>

                <!-- Sadece Test Çözülme Oranı (Üst Kart) -->
                <div class="test-progress-box" style="margin-bottom: 14px; padding: 10px 12px; border-radius: 8px;">
                  <div style="display: flex; justify-content: space-between; font-size: 0.8rem; font-weight: 700; margin-bottom: 5px;">
                    <span style="color: var(--text-secondary);">📋 Test Çözülme Oranı:</span>
                    <span style="color: #0284c7;">%${subTestRate} (${subSolvedCount}/${subTotalTests} Test)</span>
                  </div>
                  <div class="progress-bar" style="height: 6px;">
                    <div class="progress-fill" style="width: ${subTestRate}%; background: linear-gradient(90deg, #0ea5e9, #38bdf8);"></div>
                  </div>
                </div>
              </div>
              <div style="margin-top: auto;" onclick="event.stopPropagation()">
                <button class="btn btn-primary btn-block btn-sm" style="font-weight: 700; background: linear-gradient(135deg, #6366f1, #8b5cf6); padding: 9px 12px; font-size: 0.88rem; display: flex; align-items: center; justify-content: center; gap: 8px;" onclick="app.openSubTopicModal('${item.targetSubtopic}')">
                  <span>📂</span> <span>Testleri İncele &amp; Seç</span> <span style="font-size: 0.8rem; opacity: 0.85;">➡️</span>
                </button>
              </div>
            </div>
          `;
        }

        // Bireysel / Tekil Çözülen Test Kartı (Başarı Oranı burada görünür)
        return `
          <div class="card subtopic-test-card" style="border: 1px solid var(--border-active); background: var(--bg-card); display: flex; flex-direction: column; justify-content: space-between;">
            <div>
              <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 10px;">
                <span style="font-size: 30px;">${item.icon}</span>
                <div style="display: flex; gap: 6px; flex-wrap: wrap;">
                  <span class="badge badge-info" style="font-size: 0.72rem; font-weight: 700;">
                    ${qCount > 0 ? qCount + ' Soru' : 'Test Hazır'}
                  </span>
                  ${item.badge && item.badge !== (qCount + ' Soru') && !item.badge.endsWith(' Soru') ? `
                  <span class="badge test-tag-badge" style="background: rgba(99, 102, 241, 0.2); color: #a5b4fc; font-size: 0.72rem;">
                    ${item.badge}
                  </span>` : ''}
                </div>
              </div>
              <h3 style="font-size: 1.08rem; font-weight: 700; margin-bottom: 6px; color: var(--text-primary);">${item.name}</h3>
              <p style="font-size: 0.82rem; color: var(--text-secondary); line-height: 1.4; margin-bottom: 12px;">
                ${item.desc}
              </p>

              <!-- Çözülen Testin Başarı Oranı -->
              <div class="test-progress-box" style="margin-bottom: 14px; padding: 10px 12px; border-radius: 8px;">
                <div style="display: flex; justify-content: space-between; align-items: center; font-size: 0.8rem; font-weight: 700; margin-bottom: 5px;">
                  <span style="color: var(--text-secondary);">🎯 En Yüksek Başarı:</span>
                  <span style="color: ${bestAttempt ? (itemAccuracy >= 70 ? '#34d399' : itemAccuracy >= 50 ? '#fbbf24' : '#f87171') : '#94a3b8'};">
                    ${bestAttempt ? `%${itemAccuracy} (${itemCorrect}D / ${itemWrong}Y)` : 'Henüz Çözülmedi'}
                  </span>
                </div>
                <div class="progress-bar" style="height: 6px;">
                  <div class="progress-fill" style="width: ${itemAccuracy}%; background: ${itemAccuracy >= 70 ? 'linear-gradient(90deg, #10b981, #059669)' : itemAccuracy >= 50 ? 'linear-gradient(90deg, #f59e0b, #d97706)' : 'linear-gradient(90deg, #ef4444, #dc2626)'};"></div>
                </div>
              </div>
            </div>
            <div style="display: flex; gap: 8px; margin-top: auto; flex-wrap: wrap;">
              <button class="btn btn-primary btn-sm" style="flex: 1;" data-key="${String(item.filterKey || '').replace(/"/g, '&quot;')}" data-title="${String(item.name || '').replace(/"/g, '&quot;')}" onclick="app.startSubTopicQuiz(this.dataset.key, this.dataset.title, 'practice')">
                🎯 Pratik Çöz
              </button>
              <button class="btn btn-secondary btn-sm" style="flex: 1;" data-key="${String(item.filterKey || '').replace(/"/g, '&quot;')}" data-title="${String(item.name || '').replace(/"/g, '&quot;')}" onclick="app.startSubTopicQuiz(this.dataset.key, this.dataset.title, 'exam')">
                ⏱️ Sınav Modu
              </button>
              ${isSoruKampi && bestAttempt ? `
              <button class="btn btn-sm" style="background: rgba(239, 68, 68, 0.14); color: #fca5a5; border: 1px solid rgba(239, 68, 68, 0.45); font-weight: 700; padding: 6px 10px;" title="Bu testin çözüm geçmişini sıfırla" data-cat="${String(categoryKey || '').replace(/"/g, '&quot;')}" data-key="${String(item.filterKey || '').replace(/"/g, '&quot;')}" data-title="${String(item.name || '').replace(/"/g, '&quot;')}" onclick="event.stopPropagation(); app.resetSoruKampiTest(this.dataset.cat, this.dataset.key, this.dataset.title)">
                🔄 Sıfırla
              </button>` : ''}
            </div>
          </div>
        `;
      }).join('');
    }

    const modal = document.getElementById('subtopic-modal');
    if (modal) {
      modal.classList.add('active');
      modal.style.display = 'flex';
      sessionStorage.setItem('ekys_last_subtopic', categoryKey);
    }
  }

  getKampResets() {
    try {
      const fromLocal = JSON.parse(localStorage.getItem('ekys_kamp_resets') || '{}') || {};
      const settings = window.storageService && typeof window.storageService.getSettings === 'function'
        ? (window.storageService.getSettings() || {})
        : {};
      const fromCloud = (settings && settings.kampResets && typeof settings.kampResets === 'object') ? settings.kampResets : {};
      const merged = { ...fromCloud, ...fromLocal };
      Object.keys(fromCloud).forEach(k => {
        if (Number(fromCloud[k] || 0) > Number(merged[k] || 0)) merged[k] = fromCloud[k];
      });
      return merged;
    } catch (e) {
      return {};
    }
  }

  setKampReset(filterKey, ts) {
    if (!filterKey) return;
    const resets = this.getKampResets();
    resets[filterKey] = ts;
    try {
      localStorage.setItem('ekys_kamp_resets', JSON.stringify(resets));
    } catch (e) {}
    try {
      if (window.storageService && typeof window.storageService.saveSettings === 'function') {
        const settings = window.storageService.getSettings() || {};
        settings.kampResets = resets;
        window.storageService.saveSettings(settings);
      }
    } catch (e) {}
  }

  resetSoruKampiTest(categoryKey, filterKey, itemTitle) {
    if (!confirm(`"${itemTitle}" testini Soru Kampı'nda sıfırlamak istediğinize emin misiniz?\n\n(Genel istatistikleriniz ve diğer menülerdeki çözüm geçmişiniz korunur.)`)) {
      return;
    }
    this.setKampReset(filterKey, Date.now());
    this.openSubTopicModal(categoryKey);
    this.showToast(`🔄 "${itemTitle}" Soru Kampı'nda sıfırlandı! Genel istatistikleriniz korundu.`, 'success');
  }

  closeSubTopicModal(event) {
    if (event && event.target && event.target.id !== 'subtopic-modal' && !event.target.classList.contains('modal-close')) {
      return;
    }
    const modal = document.getElementById('subtopic-modal');
    if (modal) {
      modal.classList.remove('active');
      modal.style.display = 'none';
      sessionStorage.removeItem('ekys_last_subtopic');
    }
  }

  startSubTopicQuiz(filterKey, title, mode = 'practice') {
    if (filterKey !== 'ucretsiz_tanitim' && !this.isProUser()) {
      const modal = document.getElementById('subtopic-modal');
      if (modal) {
        modal.classList.remove('active');
        modal.style.display = 'none';
      }
      this.openProModal();
      return;
    }
    const modal = document.getElementById('subtopic-modal');
    if (modal) {
      modal.classList.remove('active');
      modal.style.display = 'none';
    }

    let questions = this.getQuestionsForFilter(filterKey);
    if (questions.length === 0) {
      this.showToast('Bu filtrede henüz soru bulunmuyor.', 'error');
      return;
    }

    const isDeneme = title.toLowerCase().includes('deneme') || questions.length >= 80 || filterKey.includes('deneme') || filterKey === 'all_mock_80';
    const isCikmis = title.toLowerCase().includes('çıkmış') || title.toLowerCase().includes('ekys') || filterKey.includes('ekys') || filterKey.includes('cikmis');
    const isScored = isDeneme || isCikmis;

    if (filterKey === 'all_mock_80') {
      // 80 soruluk resmî denemede sorular ÖSYM bölüm sırasıyla (GK 16, İnkılap 12, Eğitim 12, Maarif 24, Mevzuat 16) gelir
    } else if (mode === 'exam' && (filterKey === 'cogr_tarama' || filterKey === 'tarih_tarama' || questions.length > 80)) {
      // 80'den fazla sorusu olan dev karma havuzlarda sınav modu 30 soruluk odaklanmış branş denemesi olarak açılır
      const examCount = Math.min(30, questions.length);
      questions = this.shuffleArray([...questions]).slice(0, examCount);
      title = `${title} (30 Soruluk Deneme)`;
    }

    this.activeQuiz = {
      title: title,
      filterKey: filterKey,
      topicId: filterKey,
      category: questions[0] && questions[0].category ? questions[0].category : '',
      isDeneme: isDeneme,
      isCikmis: isCikmis,
      isScored: isScored,
      mode: mode,
      questions: (mode === 'exam' || filterKey === 'all_mock_80') ? [...questions] : this.shuffleArray([...questions]),
      currentIndex: 0,
      userAnswers: {},
      struckOptions: {},
      starred: {},
      isFinished: false,
      startTime: Date.now(),
      durationSeconds: mode === 'exam' ? (questions.length === 80 ? 9000 : Math.max(questions.length * 75, 600)) : 0,
      elapsedSeconds: 0
    };

    this.navigateTo('quiz-active');
    this.startQuizTimer();
    this.renderCurrentQuestion();
    this.showToast(`${title} başlatıldı (${questions.length} Soru)`, 'success');
  }

  // --- HIZLI SORU EKLEME YÖNETİCİSİ ---
  openAddQuestionModal(filterKey = 'ekys_2026', targetName = '2026 EKYS Çıkmış Sınavı') {
    const modal = document.getElementById('modal-add-single-question');
    if (!modal) return;

    document.getElementById('add-q-filter-key').value = filterKey || 'ekys_2026';
    document.getElementById('add-q-target-name').value = targetName || '2026 EKYS Çıkmış Sınavı';
    document.getElementById('add-q-header-title').value = targetName || '2026 EKYS Çıkmış Sınavı';
    document.getElementById('add-q-target-title').textContent = `${targetName || 'Sınava'} Yeni Soru Ekle`;
    
    // Soru numarasını hesapla
    const questions = this.getQuestionsForFilter(filterKey);
    document.getElementById('add-q-num').value = questions.length + 1;
    document.getElementById('add-q-text').value = '';
    document.getElementById('add-q-opt-a').value = '';
    document.getElementById('add-q-opt-b').value = '';
    document.getElementById('add-q-opt-c').value = '';
    document.getElementById('add-q-opt-d').value = '';
    document.getElementById('add-q-opt-e').value = '';
    document.getElementById('add-q-correct').value = 'A';
    document.getElementById('add-q-explanation').value = '';
    document.getElementById('add-q-image-file').value = '';
    document.getElementById('add-q-image-base64').value = '';
    document.getElementById('add-q-img-preview-box').style.display = 'none';

    modal.style.display = 'flex';
  }

  closeAddQuestionModal(event) {
    if (event && event.target && event.target.id !== 'modal-add-single-question' && !event.target.classList.contains('modal-close')) {
      return;
    }
    const modal = document.getElementById('modal-add-single-question');
    if (modal) modal.style.display = 'none';
  }

  handleQuestionImagePreview(event) {
    const file = event.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (e) => {
      document.getElementById('add-q-image-base64').value = e.target.result;
      document.getElementById('add-q-img-preview').src = e.target.result;
      document.getElementById('add-q-img-preview-box').style.display = 'block';
    };
    reader.readAsDataURL(file);
  }

  handleSaveCustomQuestion(event) {
    event.preventDefault();

    const filterKey = document.getElementById('add-q-filter-key').value;
    const title = document.getElementById('add-q-header-title').value.trim();
    const qNum = parseInt(document.getElementById('add-q-num').value, 10) || 1;
    const qText = document.getElementById('add-q-text').value.trim();
    const optA = document.getElementById('add-q-opt-a').value.trim();
    const optB = document.getElementById('add-q-opt-b').value.trim();
    const optC = document.getElementById('add-q-opt-c').value.trim();
    const optD = document.getElementById('add-q-opt-d').value.trim();
    const optE = document.getElementById('add-q-opt-e').value.trim();
    const correct = document.getElementById('add-q-correct').value;
    const explanation = document.getElementById('add-q-explanation').value.trim();
    const imageBase64 = document.getElementById('add-q-image-base64').value;

    if (!qText || !optA || !optB || !optC || !optD || !optE) {
      this.showToast('Lütfen soru metnini ve tüm şıkları doldurunuz.', 'error');
      return;
    }

    const newQuestion = {
      id: `${filterKey}_q${Date.now()}`,
      testId: filterKey,
      testTitle: title,
      topicId: filterKey,
      topicName: title,
      category: 'Çıkmış Sınavlar',
      questionNumber: qNum,
      questionText: qText,
      hasImage: !!imageBase64,
      image: imageBase64 || null,
      options: [
        { key: 'A', text: optA },
        { key: 'B', text: optB },
        { key: 'C', text: optC },
        { key: 'D', text: optD },
        { key: 'E', text: optE }
      ],
      correctAnswer: correct,
      explanation: explanation || `Doğru Cevap: ${correct}`
    };

    window.storageService.addQuestion(newQuestion);

    // Eğer Firebase bağlıysa senkronize et
    if (window.firebaseService && firebaseService.isLoggedIn && firebaseService.currentUser) {
      firebaseService.addQuestion(newQuestion).catch(err => console.log('Firestore sync:', err));
    }

    this.showToast(`✅ Soru #${qNum} başarıyla "${title}" sınavına eklendi!`, 'success');
    this.closeAddQuestionModal();

    // Alt konu modalı açıksa sayıları güncelle
    const subtopicModal = document.getElementById('subtopic-modal');
    if (subtopicModal && subtopicModal.style.display !== 'none') {
      const activeCat = filterKey.startsWith('ekys_') ? 'cikmis' : 'genel-kultur';
      this.openSubTopicModal(activeCat);
    }
  }

  renderTestHub() {
    const grid = document.getElementById('topics-grid');
    if (!grid) return;

    const topics = window.storageService.getTopics();
    const allQuestions = window.storageService.getQuestions();

    let filtered = topics;
    if (this.currentCategoryFilter !== 'all') {
      filtered = topics.filter(t => t.category && t.category.toLowerCase().includes(this.currentCategoryFilter.toLowerCase()));
    }

    if (filtered.length === 0) {
      grid.innerHTML = `<div class="card" style="grid-column: 1/-1; text-align: center; color: var(--text-secondary);">Bu kategoride henüz test bulunmuyor.</div>`;
      return;
    }

    grid.innerHTML = filtered.map(t => {
      const qCount = allQuestions.filter(q => q.topicId === t.id).length;
      return `
        <div class="card">
          <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 10px;">
            <span style="font-size: 28px;">${t.icon || '📚'}</span>
            <span class="badge" style="background: rgba(99, 102, 241, 0.18); color: #a5b4fc; padding: 3px 8px; border-radius: 99px; font-size: 0.75rem; font-weight: 700;">
              ${qCount} Soru
            </span>
          </div>
          <h3 style="font-size: 1.05rem; font-weight: 700; margin-bottom: 4px;">${t.name}</h3>
          <p style="font-size: 0.8rem; color: var(--text-secondary); margin-bottom: 16px;">${t.category || 'Mevzuat'}</p>
          <div style="display: flex; gap: 8px;">
            <button class="btn btn-primary btn-sm btn-block" onclick="app.startTopicQuiz('${t.id}', 'practice')">
              🎯 Pratik Çöz
            </button>
            <button class="btn btn-secondary btn-sm btn-block" onclick="app.startTopicQuiz('${t.id}', 'exam')">
              ⏱️ Süreli Sınav
            </button>
          </div>
        </div>
      `;
    }).join('');
  }

  // --- QUIZ MOTORU (SORU ÇÖZÜCÜ) ---
  startTopicQuiz(topicId, mode = 'practice') {
    const allQuestions = window.storageService.getQuestions();
    const topicQuestions = allQuestions.filter(q => q.topicId === topicId);

    if (topicQuestions.length === 0) {
      this.showToast('Bu konuda henüz soru bulunmuyor.', 'error');
      return;
    }

    const topics = window.storageService.getTopics();
    const topic = topics.find(t => t.id === topicId) || { name: 'Test' };

    this.activeQuiz = {
      title: topic.name,
      topicId: topicId,
      mode: mode, // 'practice' (anında doğru/yanlış) veya 'exam' (sonuç sonda)
      questions: this.shuffleArray([...topicQuestions]),
      currentIndex: 0,
      userAnswers: {},
      struckOptions: {}, // Şık eleme durumları: { qIndex: { 'A': true } }
      starred: {},
      isFinished: false,
      startTime: Date.now(),
      elapsedSeconds: 0
    };

    this.navigateTo('quiz-active');
    this.startQuizTimer();
    this.renderCurrentQuestion();
  }

  startFullExamMock(count = 80, durationMins = 150) {
    const allQuestions = window.storageService.getQuestions();
    if (allQuestions.length === 0) {
      this.showToast('Soru havuzu boş.', 'error');
      return;
    }

    const selected = this.shuffleArray([...allQuestions]).slice(0, count);

    this.activeQuiz = {
      title: `🏆 EKYS Genel Deneme Sınavı (${selected.length} Soru)`,
      topicId: 'all-mock',
      isDeneme: true,
      mode: 'exam',
      questions: selected,
      currentIndex: 0,
      userAnswers: {},
      struckOptions: {},
      starred: {},
      isFinished: false,
      startTime: Date.now(),
      durationSeconds: durationMins * 60,
      elapsedSeconds: 0
    };

    this.navigateTo('quiz-active');
    this.startQuizTimer();
    this.renderCurrentQuestion();
  }

  startQuickQuiz(count = 10) {
    const allQuestions = window.storageService.getQuestions();
    if (allQuestions.length === 0) {
      this.showToast('Soru havuzu boş.', 'error');
      return;
    }

    const selected = this.shuffleArray([...allQuestions]).slice(0, count);

    this.activeQuiz = {
      title: `⚡ Hızlı ${selected.length} Soru Pratiği`,
      topicId: 'quick',
      mode: 'practice',
      questions: selected,
      currentIndex: 0,
      userAnswers: {},
      struckOptions: {},
      starred: {},
      isFinished: false,
      startTime: Date.now(),
      elapsedSeconds: 0
    };

    this.navigateTo('quiz-active');
    this.startQuizTimer();
    this.renderCurrentQuestion();
  }

  startWrongPoolQuiz() {
    const wrongPool = window.storageService.getWrongPool();
    if (wrongPool.length === 0) {
      this.showToast('Yanlış defterinizde soru bulunmuyor! Harika gidiyorsunuz! 🎉', 'success');
      return;
    }

    // Kritik ve toplam yanlış sayısı yüksek soruları öne alarak başlat
    const sortedPool = [...wrongPool].sort((a, b) => {
      const stgA = a.srsStage || 1;
      const stgB = b.srsStage || 1;
      const critA = (Boolean(a.isCritical) || ((Number(a.wrongCount) || 1) >= 2 && stgA === 1)) ? 1 : 0;
      const critB = (Boolean(b.isCritical) || ((Number(b.wrongCount) || 1) >= 2 && stgB === 1)) ? 1 : 0;
      if (critB !== critA) return critB - critA;
      const wA = Math.max(Number(a.totalWrongCount) || 1, Number(a.wrongCount) || 1);
      const wB = Math.max(Number(b.totalWrongCount) || 1, Number(b.wrongCount) || 1);
      if (wB !== wA) return wB - wA;
      return stgA - stgB;
    });

    this.activeQuiz = {
      title: `🔁 Yanlış Defteri Tekrarı (${sortedPool.length} Soru)`,
      topicId: 'wrong-pool',
      mode: 'practice',
      questions: sortedPool,
      currentIndex: 0,
      userAnswers: {},
      struckOptions: {},
      starred: {},
      isFinished: false,
      startTime: Date.now(),
      elapsedSeconds: 0
    };

    this.navigateTo('quiz-active');
    this.startQuizTimer();
    this.renderCurrentQuestion();
  }

  startDueWrongPoolQuiz() {
    const wrongPool = window.storageService.getWrongPool();
    const now = Date.now();
    const dueList = wrongPool.filter(q => {
      if (!q.nextReviewDate) return true;
      return new Date(q.nextReviewDate).getTime() <= now;
    });

    if (dueList.length === 0) {
      this.showToast('Bugün tekrar zamanı gelen soru bulunmuyor! İsterseniz Tüm Yanlışlarımı Çöz butonunu kullanabilirsiniz.', 'info');
      return;
    }

    this.activeQuiz = {
      title: `⏰ Bugün Tekrar Zamanı Gelenler (${dueList.length} Soru)`,
      topicId: 'wrong-pool',
      mode: 'practice',
      questions: dueList,
      currentIndex: 0,
      userAnswers: {},
      struckOptions: {},
      starred: {},
      isFinished: false,
      startTime: Date.now(),
      elapsedSeconds: 0
    };

    this.navigateTo('quiz-active');
    this.startQuizTimer();
    this.renderCurrentQuestion();
  }

  startCriticalWrongPoolQuiz() {
    const wrongPool = window.storageService.getWrongPool();
    const criticalList = wrongPool.filter(q => (Number(q.wrongCount) || 1) >= 2 && (q.srsStage || 1) === 1);

    if (criticalList.length === 0) {
      this.showToast('2 veya daha fazla kez yanlış yapılan Kritik Soru bulunmuyor! Harika! 🎯', 'success');
      return;
    }

    this.activeQuiz = {
      title: `⚠️ Kritik Sorular Tekrarı (${criticalList.length} Soru)`,
      topicId: 'wrong-pool',
      mode: 'practice',
      questions: criticalList,
      currentIndex: 0,
      userAnswers: {},
      struckOptions: {},
      starred: {},
      isFinished: false,
      startTime: Date.now(),
      elapsedSeconds: 0
    };

    this.navigateTo('quiz-active');
    this.startQuizTimer();
    this.renderCurrentQuestion();
  }

  startFavoritesQuiz() {
    const favs = window.storageService.getFavorites();
    if (favs.length === 0) {
      this.showToast('Yıldızlı soru bulunmuyor. Soru çözerken ⭐ simgesine basarak ekleyebilirsiniz.', 'info');
      return;
    }

    this.activeQuiz = {
      title: `⭐ Yıldızlı Sorular Testi (${favs.length} Soru)`,
      topicId: 'favorites',
      mode: 'practice',
      questions: [...favs],
      currentIndex: 0,
      userAnswers: {},
      struckOptions: {},
      starred: {},
      isFinished: false,
      startTime: Date.now(),
      elapsedSeconds: 0
    };

    this.navigateTo('quiz-active');
    this.startQuizTimer();
    this.renderCurrentQuestion();
  }

  startQuizTimer() {
    this.stopQuizTimer();
    const timerEl = document.getElementById('quiz-timer-display');
    this.timerInterval = setInterval(() => {
      if (!this.activeQuiz || this.activeQuiz.isFinished) {
        this.stopQuizTimer();
        return;
      }
      this.activeQuiz.elapsedSeconds++;
      const mins = Math.floor(this.activeQuiz.elapsedSeconds / 60);
      const secs = this.activeQuiz.elapsedSeconds % 60;
      if (timerEl) {
        timerEl.textContent = `⏱️ ${mins < 10 ? '0' + mins : mins}:${secs < 10 ? '0' + secs : secs}`;
      }
    }, 1000);
  }

  stopQuizTimer() {
    if (this.timerInterval) {
      clearInterval(this.timerInterval);
      this.timerInterval = null;
    }
  }

  renderCurrentQuestion() {
    if (!this.activeQuiz) return;

    const q = this.activeQuiz.questions[this.activeQuiz.currentIndex];
    const totalQ = this.activeQuiz.questions.length;
    const curIdx = this.activeQuiz.currentIndex;

    // Başlıklar
    const titleEl = document.getElementById('quiz-active-title');
    const progressEl = document.getElementById('quiz-progress-text');
    const topicEl = document.getElementById('quiz-q-topic');
    const modeEl = document.getElementById('quiz-q-mode');
    const starBtn = document.getElementById('btn-quiz-star');

    if (titleEl) titleEl.textContent = this.activeQuiz.title;
    if (progressEl) progressEl.textContent = `Soru\u00A0${curIdx + 1}\u00A0/\u00A0${totalQ}`;
    if (topicEl) topicEl.textContent = q.topicName || q.category || 'Mevzuat';
    if (modeEl) modeEl.textContent = this.activeQuiz.mode === 'exam' ? '⏱️ Sınav Modu' : '🎯 Öğrenme Modu';

    // Yıldız durumu
    const isFav = window.storageService.isFavorite(q.id);
    if (starBtn) {
      starBtn.textContent = isFav ? '⭐' : '☆';
      starBtn.style.opacity = isFav ? '1' : '0.6';
    }

    // Görsel
    const imgBox = document.getElementById('quiz-image-box');
    const imgEl = document.getElementById('quiz-q-image');
    if ((q.hasImage || q.image) && q.image) {
      const cacheBust = 'v=322.0';
      const imgSrc = q.image.includes('?') ? q.image : `${q.image}?${cacheBust}`;
      if (imgEl) imgEl.src = imgSrc;
      if (imgBox) imgBox.style.display = 'block';
    } else {
      if (imgBox) imgBox.style.display = 'none';
    }

    // Soru Metni
    const textEl = document.getElementById('quiz-q-text');
    if (textEl) {
      let rawText = q.questionText || q.question || '';
      if (rawText.includes('<table') || rawText.includes('quiz-table-wrapper')) {
        rawText = rawText.replace(/>\s*\n\s*</g, '><');
        textEl.innerHTML = rawText.replace(/\n/g, '<br>');
      } else {
        // Eğer metin içinde hala tek satırda bitişik I., II., III. öncülleri varsa otomatik satıra ayır
        if (/(?:^|\s)I\.\s+.+?\s+II\.\s+/s.test(rawText) && !/\n\s*(?:•\s*)?II\.\s+/.test(rawText)) {
          rawText = rawText.replace(/\s+((?:I|II|III|IV|V)\.\s+)/g, '\n$1');
        }
        const lines = rawText.replace(/\n{3,}/g, '\n\n').split(/\r?\n/);
        const hasRomanI = lines.some(l => /^\s*(?:•\s*)?I\.\s+/.test(l));
        const hasRomanII = lines.some(l => /^\s*(?:•\s*)?II\.\s+/.test(l));
        if (hasRomanI && hasRomanII) {
          let htmlParts = [];
          let seenPremise = false;
          const eraRegex = /^(I|II|III|IV)\.\s+(Dünya|Balkan|Meşrutiyet|İnönü|Abdülhamit|Abdülhamid|Mahmut|Mahmud|Selim|Murat|Murad|Mehmet|Mehmed|Viyana)\b/i;
          for (let i = 0; i < lines.length; i++) {
            const line = lines[i].trim();
            if (!line) continue;
            const romanMatch = line.match(/^(?:•\s*)?(I|II|III|IV|V|VI)\.\s+(.*)$/);
            const isIntroRoman = romanMatch && !seenPremise && (
              romanMatch[1] !== 'I' ||
              (eraRegex.test(line) && lines.slice(i + 1).some(nl => /^\s*(?:•\s*)?I\.\s+/.test(nl)))
            );
            if (romanMatch && !isIntroRoman) {
              seenPremise = true;
              htmlParts.push(`<div style="margin: 6px 0; padding: 7px 12px; background: rgba(99, 102, 241, 0.08); border-left: 3px solid #818cf8; border-radius: 0 8px 8px 0; line-height: 1.5; font-weight: 500;"><strong style="color: #a5b4fc; margin-right: 6px;">${romanMatch[1]}.</strong>${romanMatch[2]}</div>`);
            } else if (seenPremise) {
              htmlParts.push(`<div style="margin-top: 12px; font-weight: 700;">${line}</div>`);
            } else {
              htmlParts.push(`<div style="margin-bottom: 8px;">${line}</div>`);
            }
          }
          textEl.innerHTML = htmlParts.join('');
        } else {
          textEl.innerHTML = rawText.replace(/\n{3,}/g, '\n\n').replace(/\n/g, '<br>');
        }
      }
    }

    // Şıklar
    const optionsList = document.getElementById('quiz-options-list');
    const userAnswer = this.activeQuiz.userAnswers[curIdx];
    const isAnswered = userAnswer !== undefined;
    const struck = (this.activeQuiz.struckOptions[curIdx]) || {};

    let options = [];
    if (Array.isArray(q.options) && q.options.length > 0) {
      options = q.options.map((opt, idx) => {
        if (typeof opt === 'string') return { key: ['A', 'B', 'C', 'D', 'E'][idx] || `${idx + 1}`, text: opt };
        return { key: opt.key || ['A', 'B', 'C', 'D', 'E'][idx] || `${idx + 1}`, text: opt.text || '' };
      });
    } else if (q.options && typeof q.options === 'object') {
      options = Object.keys(q.options).map(k => ({ key: k, text: q.options[k] }));
    } else {
      options = [
        { key: 'A', text: 'A' },
        { key: 'B', text: 'B' },
        { key: 'C', text: 'C' },
        { key: 'D', text: 'D' },
        { key: 'E', text: 'E' }
      ];
    }

    // Şıkların durumunu ve düzenini belirle
    // Sadece şık metni olmayan (yani soru görselinin kendisinde şıkları barındıran) sorular için tek satır 5'li harf butonu kullanılır.
    const hasOnlyLetterOptions = options.every(opt => {
      const text = (opt.text || '').trim();
      const key = (opt.key || '').trim();
      return !text || text.toUpperCase() === key.toUpperCase() || text.toLowerCase().startsWith('seçenek');
    });
    const isVeryShortOptions = options.every(opt => (opt.text || '').trim().length <= 22);

    if (hasOnlyLetterOptions) {
      optionsList.className = 'options-list options-compact-5';
    } else if (isVeryShortOptions) {
      optionsList.className = 'options-list options-grid-2col';
    } else {
      optionsList.className = 'options-list options-grid-1col';
    }

    optionsList.innerHTML = options.map(opt => {
      const isSelected = userAnswer === opt.key;
      let statusClass = '';
      const isStruck = !!struck[opt.key];

      if (this.activeQuiz.mode === 'practice' && isAnswered) {
        if (opt.key === q.correctAnswer) {
          statusClass = 'correct';
        } else if (isSelected) {
          statusClass = 'wrong';
        }
      } else if (isSelected) {
        statusClass = 'selected';
      }

      if (isStruck) statusClass += ' struck-through';

      const hasCustomText = opt.text && opt.text.trim() && opt.text.trim() !== opt.key && !opt.text.trim().toLowerCase().startsWith('seçenek');
      const optLabel = hasCustomText ? opt.text.trim() : `Seçenek (${opt.key})`;

      return `
        <div class="option-item ${statusClass}" data-key="${opt.key}" onclick="app.handleOptionClick('${opt.key}')" title="Şık ${opt.key}">
          <div class="option-key">${opt.key}</div>
          <div class="option-text">${optLabel}</div>
          <button class="option-strike-btn" onclick="event.stopPropagation(); app.toggleStrikeOption('${opt.key}')" title="Bu şıkkı ele (üstünü çiz)">
            ✏️
          </button>
        </div>
      `;
    }).join('');

    // Çözüm / Açıklama Kutusu
    const expBox = document.getElementById('quiz-explanation-box');
    const expText = document.getElementById('quiz-explanation-text');
    if (expBox) {
      if (isAnswered && q.explanation && q.explanation.trim() && this.activeQuiz.mode === 'practice') {
        if (expText) expText.innerHTML = this.formatExplanationHTML(q.explanation, { question: q, userAnswer });
        expBox.style.display = 'block';
      } else {
        expBox.style.display = 'none';
      }
    }

    // Gezinti Çizelgesi (Matrix)
    this.renderQuestionMatrix();

    // Buton durumları
    const prevBtn = document.getElementById('btn-quiz-prev');
    const nextBtn = document.getElementById('btn-quiz-next');
    if (prevBtn) prevBtn.disabled = (curIdx === 0);
    if (nextBtn) nextBtn.textContent = (curIdx === totalQ - 1) ? '🏁 Sınavı Bitir' : 'Sonraki Soru ➡️';
  }

  formatExplanationHTML(rawHtml, context = null) {
    if (!rawHtml) return '';
    let html = String(rawHtml).replace(/\r\n/g, '\n').replace(/\n/g, '<br>');

    // 1. Üstteki "✅ Doğru Cevap: ..." satırını belirgin özet şeridine al
    html = html.replace(
      /^(\s*✅\s*<strong>\s*Doğru Cevap[^<]*<\/strong>[^<]*?)(?:<br>\s*)+/i,
      '<div class="exp-answer-banner">$1</div>'
    );

    // 2. Bölüm başlıklarını sınıflandır ve (Doğru)/(Yanlış ❌) rozetlerini renklendir
    html = html.replace(/<strong>([\s\S]*?)<\/strong>/gi, (full, inner) => {
      const low = inner.toLocaleLowerCase('tr-TR');
      if (low.includes('doğru cevap') && !low.includes('(')) return `<strong class="exp-h-correct">${inner}</strong>`;
      if (low.includes('kanun hükmü') || low.includes('mevzuat') || low.includes('anayasası') || low.includes('koordinat') || low.includes('dayanak')) {
        return `<strong class="exp-h-law">${inner}</strong>`;
      }
      if (low.includes('çözüm') || low.includes('analiz') || low.includes('seçenekler') || low.includes('neden yanlıştır')) {
        return `<strong class="exp-h-analysis">${inner}</strong>`;
      }
      if (low.includes('tüyosu') || low.includes('püf nokta') || low.includes('sınav notu')) {
        return `<strong class="exp-h-tip">${inner}</strong>`;
      }
      let styledInner = inner
        .replace(/(\((?:Yanlış(?:\s*❌)?|Zorunlu Değildir(?:\s*❌)?|Yer Almaz(?:\s*❌)?|Görevi Değildir(?:\s*❌)?|Yanlış Bilgi|Doğru Cevap ✔️\s*-\s*Yanlış Bilgi)\))/g, '<span class="exp-err">$1</span>')
        .replace(/(\((?:Doğru(?:\s*✔️)?|Doğru Cevap(?:\s*✔️)?|Doğru Bilgi)\))/g, '<span class="exp-ok">$1</span>');
      return `<strong>${styledInner}</strong>`;
    });

    // 3. 💡 Sınav Tüyosu satırını özel altın kutuya al
    html = html.replace(/(?:<br>\s*)*💡\s*(<strong class="exp-h-tip">[\s\S]*)$/i, '<div class="exp-tip-block">💡 $1</div>');

    // 4. Birleşik metin duvarlarını aç:
    //    (a) ": A ...; B ...; C ..." şeklindeki hesaplama/karşılaştırma zincirlerini alt alta listeye çevir
    const applyOutsideTags = (input, fn) => {
      const chunks = input.split(/(<[^>]+>)/g);
      let inList = 0;
      for (let i = 0; i < chunks.length; i++) {
        const c = chunks[i];
        if (c.startsWith('<')) {
          if (/^<ul\b/i.test(c)) inList++;
          else if (/^<\/ul>/i.test(c) && inList > 0) inList--;
          continue;
        }
        chunks[i] = fn(c, inList > 0);
      }
      return chunks.join('');
    };

    html = applyOutsideTags(html, (txt, insideUl) => {
      if (insideUl || txt.length < 40) return txt;
      // 2 veya daha fazla noktalı virgül içeren ": item1; item2; item3." bloğunu alt alta listeye dönüştür
      return txt.replace(/:\s*([^.;]+(?:;\s*[^.;]+){2,})\./g, (match, listBody) => {
        const items = listBody.split(/;\s*/).map(s => s.trim()).filter(Boolean);
        if (items.length < 3) return match;
        return `:<ul class="exp-calc-list">${items.map(it => `<li>${it}</li>`).join('')}</ul>`;
      });
    });

    //    (b) Uzun düz paragrafları (inline <strong>/<em> etiketlerini koparmadan) cümle sonlarından böl
    const ABBREV_RE = /^(?:\d+|I{1,3}|IV|V|m|md|mad|vb|vd|vs|st|dr|prof|bkz|örn|ör|no|say|şb|madde)$/i;
    html = applyOutsideTags(html, (txt, insideUl) => {
      if (insideUl) return txt;
      let out = txt;
      out = out.replace(/(\.\s+)((?:I{1,3}|IV|V)\.\s+)/g, '$1<span class="exp-break"></span><span class="exp-step-badge">$2</span>');
      out = out.replace(/(\.\s+)([A-E]\)\s+)/g, '$1<span class="exp-break"></span><span class="exp-step-badge">$2</span>');
      return out;
    });

    // Blok sınırları (<br>, <div>, <ul> vb.) arasındaki bütün paragrafları inline etiketleri koruyarak cümlelere ayır
    const blockParts = html.split(/(<br\s*\/?>|<\/?(?:div|ul|ol|li|p)\b[^>]*>)/gi);
    let inBlockContainer = 0;
    for (let bi = 0; bi < blockParts.length; bi++) {
      const seg = blockParts[bi];
      if (!seg) continue;
      if (seg.startsWith('<')) {
        if (/^<(?:ul|ol)\b/i.test(seg)) inBlockContainer++;
        else if (/^<\/(?:ul|ol)>/i.test(seg) && inBlockContainer > 0) inBlockContainer--;
        continue;
      }
      if (inBlockContainer > 0) continue;
      const plain = seg.replace(/<[^>]+>/g, '').trim();
      if (plain.length <= 130 || plain.startsWith('•') || plain.startsWith('✅') || plain.startsWith('📐') || plain.startsWith('🔍') || plain.startsWith('💡')) {
        continue;
      }
      // Yalnızca inline etiket derinliği 0 iken cümle sonlarından (. + boşluk + Büyük harf/etiket) böl
      const tokens = seg.split(/(<[^>]+>)/g);
      const sentences = [];
      let current = '';
      let inlineDepth = 0;
      for (let ti = 0; ti < tokens.length; ti++) {
        const tok = tokens[ti];
        if (!tok) continue;
        if (tok.startsWith('<')) {
          if (/^<(?:strong|em|b|i|span|u|code)\b/i.test(tok)) inlineDepth++;
          else if (/^<\/(?:strong|em|b|i|span|u|code)>/i.test(tok) && inlineDepth > 0) inlineDepth--;
          current += tok;
          continue;
        }
        if (inlineDepth > 0) {
          current += tok;
          continue;
        }
        let lastIdx = 0;
        const sentRe = /([^\s<>]+)\.\s+(?=[A-ZÇĞİÖŞÜ])/g;
        let m;
        while ((m = sentRe.exec(tok)) !== null) {
          const prevToken = m[1].replace(/^[("'«]+/, '');
          if (ABBREV_RE.test(prevToken) || /\d$/.test(prevToken)) continue;
          const cutPos = m.index + m[1].length + 1;
          current += tok.slice(lastIdx, cutPos);
          if (current.trim()) sentences.push(current.trim());
          current = '';
          lastIdx = m.index + m[0].length;
        }
        current += tok.slice(lastIdx);
      }
      if (current.trim()) sentences.push(current.trim());
      if (sentences.length >= 2) {
        blockParts[bi] = sentences.map(s => `<div class="exp-step-item">${s}</div>`).join('');
      }
    }
    html = blockParts.join('');

    // 5. Yalnızca HTML tag'leri dışındaki düz metin parçalarında anlam odaklı renklendirme yap
    const highlightText = (input, regex, replacer) => {
      const parts = input.split(/(<[^>]+>)/g);
      let skipDepth = 0;
      for (let i = 0; i < parts.length; i++) {
        const p = parts[i];
        if (p.startsWith('<')) {
          if (/^<span\b/i.test(p)) skipDepth++;
          else if (/^<\/span>/i.test(p) && skipDepth > 0) skipDepth--;
          continue;
        }
        if (skipDepth > 0) continue;
        parts[i] = p.replace(regex, replacer);
      }
      return parts.join('');
    };

    // (a) Formüller ve aritmetik eşitlikler (Mod = ..., f = 7, 3 + 7 + 7 + 5 + 3 = 25, (25 + 1) / 2 = 13, Z = ...)
    html = highlightText(
      html,
      /(^|[^A-Za-zÇĞİÖŞÜçğıöşü0-9_])((?:Mod|Medyan|Ortalama|Z|T|p|D|r|s|s²|f|N|X)\s*=\s*(?:[^.;,<>()]+|\([^()]*\))+)/g,
      '$1<span class="exp-formula">$2</span>'
    );
    html = highlightText(
      html,
      /((?:\(\s*\d+(?:[,.]\d+)?(?:\s*[+\-−×*/÷]\s*\d+(?:[,.]\d+)?)+\s*\)|\d+(?:[,.]\d+)?)(?:\s*[+\-−×*/÷]\s*(?:\([^()]+\)|\d+(?:[,.]\d+)?))+\s*=\s*[+−\-]?\d+(?:[,.]\d+)?)/g,
      '<span class="exp-formula">$1</span>'
    );
    // (b) Adım başı anahtar kavram vurgusu
    html = highlightText(
      html,
      /(^|\s)((?:Sınıf mevcudu|Mod \(tepe değeri\)|Medyan \(ortanca\)|Aritmetik ortalama|Yığılmalı frekanslar|Standart sapma|Varyans|Güçlük indeksi|Ayırt edicilik indeksi|Korelasyon katsayısı|İlk önermede|Üst kutuda|Alt kutuda|Sonuç olarak|Bu nedenle|Buna göre|Dolayısıyla|Özetle))\b/g,
      '$1<span class="exp-lead">$2</span>'
    );
    // (c) Doğru / Olumlu / Kazanan sonuç vurguları
    html = highlightText(
      html,
      /(Doğru ✔️|Doğrudur|Doğru Bilgi|Doğru \(D\)|\ben yüksek\b|\ben kolay\b|\ben ayırt edici\b|\ben homojen\b|\btam puan\b)/gi,
      '<span class="exp-ok">$1</span>'
    );
    // (d) Yanlış / Olumsuz / Uyarı vurguları
    html = highlightText(
      html,
      /(Yanlış ❌|Zorunlu Değildir ❌|Yer Almaz ❌|Görevi Değildir ❌|Yanlış Bilgi|Yanlıştır|Yanlış \(Y\)|\baykırıdır\b|\ben düşük\b|\ben zor\b|\ben heterojen\b)/gi,
      '<span class="exp-err">$1</span>'
    );
    // (e) Kanun ve madde atıfları
    html = highlightText(
      html,
      /(\b(?:1982 Anayasası|4688 sayılı|657 sayılı|1739 sayılı|5018 sayılı|4483 sayılı|3071 sayılı|2575 sayılı|m\.\s*\d+(?:\/\d+)?|Madde\s*\d+(?:\/\d+)?)\b)/gi,
      '<span class="exp-law-ref">$1</span>'
    );
    // (f) Sayısal değerler, yüzdeler, işaretli katsayılar ve ölçüm birimleri
    html = highlightText(
      html,
      /([+−]\d+(?:[,.]\d+)?|%\s*\d+(?:[,.]\d+)?|\b\d+(?:[–\-]\d+)?\s*(?:gün|ay|yıl|saat|üye|denetçi|kat|delege|kişi|puan|soru|öğrenci|standart sapma)\b)/gi,
      '<span class="exp-num">$1</span>'
    );

    // 6. Yanlış yapıldıysa en üste "Senin Seçimin vs Doğru Cevap" karşılaştırma şeridi ekle
    //    ve alttaki tekrar eden ikinci Doğru Cevap kutusunu kaldır
    if (context && context.question && context.userAnswer && context.userAnswer !== context.question.correctAnswer) {
      const q = context.question;
      const opts = Array.isArray(q.options) ? q.options : [];
      const userOpt = opts.find(o => o && o.key === context.userAnswer);
      const rightOpt = opts.find(o => o && o.key === q.correctAnswer);
      const userText = userOpt ? `${userOpt.key}) ${userOpt.text}` : context.userAnswer;
      const rightText = rightOpt ? `${rightOpt.key}) ${rightOpt.text}` : q.correctAnswer;
      const compareHtml =
        `<div class="exp-compare-box">` +
          `<div class="exp-compare-wrong">❌ <strong>Senin Seçimin:</strong> ${userText}</div>` +
          `<div class="exp-compare-right">✅ <strong>Doğru Cevap:</strong> ${rightText}</div>` +
        `</div>`;
      html = html.replace(/<div class="exp-answer-banner">[\s\S]*?<\/div>\s*/i, '');
      html = compareHtml + html;
    }

    return html;
  }

  handleOptionClick(key) {
    if (!this.activeQuiz) return;
    const curIdx = this.activeQuiz.currentIndex;

    if (this.strikeMode) {
      this.toggleStrikeOption(key);
      return;
    }

    // Öğrenme modunda cevap verildikten sonra değiştirtme
    if (this.activeQuiz.mode === 'practice' && this.activeQuiz.userAnswers[curIdx] !== undefined) {
      return;
    }

    this.activeQuiz.userAnswers[curIdx] = key;
    const q = this.activeQuiz.questions[curIdx];

    // Yanlış havuza otomatik ekle / 1-7-30 Gün Aralıklı Tekrar ilerletmesi
    if (key !== q.correctAnswer) {
      const isSmartTour = this.activeQuiz.topicId === 'smart-tour';
      const preserveStage = isSmartTour || Boolean(this.activeQuiz.preserveStageOnWrong);
      const wasInWrongPool = isSmartTour && window.storageService.getWrongPool().some(item => item.id === q.id);
      window.storageService.addToWrongPool(q, key, { preserveStage });
      if (!this.activeQuiz.recordedWrongs) this.activeQuiz.recordedWrongs = {};
      this.activeQuiz.recordedWrongs[q.id] = true;
      if (preserveStage && (this.activeQuiz.topicId === 'wrong-pool' || wasInWrongPool)) {
        this.showToast('⚠️ Yanlış yapıldı; soru mevcut tekrar aşamasında korundu.', 'info');
      } else if (this.activeQuiz.topicId === 'wrong-pool') {
        this.showToast('⚠️ Tekrar yanlış yapıldı! Soru 1. Aşamaya (Kritik Soru) sıfırlandı.', 'error');
      }
    } else {
      // Eğer Yanlış Defteri veya Akıllı Tur tekrarında doğru bildiyse 1-7-30 gün basamağını ilerlet
      if ((this.activeQuiz.topicId === 'wrong-pool' || this.activeQuiz.topicId === 'smart-tour') && typeof window.storageService.advanceWrongPoolReview === 'function') {
        const forceAdvance = this.activeQuiz.topicId === 'smart-tour' || Boolean(this.activeQuiz.forceAdvanceOnCorrect);
        const res = window.storageService.advanceWrongPoolReview(q.id, { forceAdvance });
        if (res && res.status === 'advanced') {
          this.showToast(`✅ Doğru! Soru ${res.stage}. Aşamaya (${res.days} Gün Sonra Tekrar) yükseldi.`, 'success');
        } else if (res && res.status === 'graduated') {
          this.showToast('🎓 Tebrikler! 3 tekrar aşamasını da tamamladınız; soru Yanlış Defterinden mezun oldu!', 'success');
        } else if (res && res.status === 'not_due_yet') {
          this.showToast(`✅ Doğru! Ara tekrar işlendi (✓) — ${res.stage}. Aşama tekrarı ${res.daysLeft} gün sonra açılacak.`, 'info');
        }
      }
    }

    this.updateCurrentQuestionUIOnAnswer();
  }

  updateCurrentQuestionUIOnAnswer() {
    if (!this.activeQuiz) return;
    const curIdx = this.activeQuiz.currentIndex;
    const q = this.activeQuiz.questions[curIdx];
    const userAnswer = this.activeQuiz.userAnswers[curIdx];
    const isAnswered = userAnswer !== undefined;
    const isPractice = this.activeQuiz.mode === 'practice';

    const optionsList = document.getElementById('quiz-options-list');
    if (optionsList) {
      const items = optionsList.querySelectorAll('.option-item');
      items.forEach(el => {
        const key = el.getAttribute('data-key');
        el.classList.remove('correct', 'wrong', 'selected');
        if (isPractice && isAnswered) {
          if (key === q.correctAnswer) {
            el.classList.add('correct');
          } else if (key === userAnswer) {
            el.classList.add('wrong');
          }
        } else if (key === userAnswer) {
          el.classList.add('selected');
        }
      });
    }

    const expBox = document.getElementById('quiz-explanation-box');
    const expText = document.getElementById('quiz-explanation-text');
    if (expBox) {
      if (isAnswered && q.explanation && q.explanation.trim() && isPractice) {
        if (expText) expText.innerHTML = this.formatExplanationHTML(q.explanation, { question: q, userAnswer });
        expBox.style.display = 'block';
      } else {
        expBox.style.display = 'none';
      }
    }

    const grid = document.getElementById('quiz-matrix-grid');
    if (grid && grid.children[curIdx]) {
      const btn = grid.children[curIdx];
      btn.classList.remove('correct-ans', 'wrong-ans', 'answered');
      if (isAnswered) {
        if (isPractice) {
          btn.classList.add(userAnswer === q.correctAnswer ? 'correct-ans' : 'wrong-ans');
        } else {
          btn.classList.add('answered');
        }
      }
    } else {
      this.renderQuestionMatrix();
    }
  }

  toggleStrikeOption(key) {
    if (!this.activeQuiz) return;
    const curIdx = this.activeQuiz.currentIndex;
    if (!this.activeQuiz.struckOptions[curIdx]) {
      this.activeQuiz.struckOptions[curIdx] = {};
    }
    const nextState = !this.activeQuiz.struckOptions[curIdx][key];
    this.activeQuiz.struckOptions[curIdx][key] = nextState;
    const el = document.querySelector(`#quiz-options-list .option-item[data-key="${key}"]`);
    if (el) {
      el.classList.toggle('struck-through', nextState);
    } else {
      this.renderCurrentQuestion();
    }
  }

  toggleStrikeMode() {
    this.strikeMode = !this.strikeMode;
    const txt = document.getElementById('strike-status-text');
    if (txt) txt.textContent = this.strikeMode ? 'Açık (Tıkla Ele)' : 'Kapalı';
  }

  toggleCurrentQuestionStar() {
    if (!this.activeQuiz) return;
    const q = this.activeQuiz.questions[this.activeQuiz.currentIndex];
    const isFav = window.storageService.toggleFavorite(q);
    const starBtn = document.getElementById('btn-quiz-star');
    if (starBtn) {
      starBtn.textContent = isFav ? '⭐' : '☆';
      starBtn.style.opacity = isFav ? '1' : '0.6';
    }
    this.showToast(isFav ? 'Soru yıldızlılara eklendi ⭐' : 'Yıldızlılardan çıkarıldı', 'info');
  }

  renderQuestionMatrix() {
    const grid = document.getElementById('quiz-matrix-grid');
    if (!grid || !this.activeQuiz) return;

    grid.innerHTML = this.activeQuiz.questions.map((q, idx) => {
      const isCurrent = (idx === this.activeQuiz.currentIndex);
      const isAns = (this.activeQuiz.userAnswers[idx] !== undefined);
      let cls = 'matrix-btn';

      if (isCurrent) cls += ' current';
      if (isAns) {
        if (this.activeQuiz.mode === 'practice') {
          cls += (this.activeQuiz.userAnswers[idx] === q.correctAnswer) ? ' correct-ans' : ' wrong-ans';
        } else {
          cls += ' answered';
        }
      }

      return `<button class="${cls}" onclick="app.jumpToQuestion(${idx})">${idx + 1}</button>`;
    }).join('');
  }

  jumpToQuestion(idx) {
    if (!this.activeQuiz) return;
    this.activeQuiz.currentIndex = idx;
    this.renderCurrentQuestion();
  }

  prevQuestion() {
    if (!this.activeQuiz || this.activeQuiz.currentIndex <= 0) return;
    this.activeQuiz.currentIndex--;
    this.renderCurrentQuestion();
  }

  nextQuestion() {
    if (!this.activeQuiz) return;
    if (this.activeQuiz.currentIndex >= this.activeQuiz.questions.length - 1) {
      this.finishQuiz();
      return;
    }
    this.activeQuiz.currentIndex++;
    this.renderCurrentQuestion();
  }

  exitQuiz() {
    if (!this.activeQuiz) {
      this.navigateTo('test-hub');
      return;
    }
    const answeredCount = Object.keys(this.activeQuiz.userAnswers || {}).length;
    if (answeredCount > 0 && !this.activeQuiz.isFinished) {
      if (confirm(`Şu ana kadar ${answeredCount} soru çözdünüz. Sınavı tamamlayıp sonuçlarınızı kaydetmek istiyor musunuz?`)) {
        this.finishQuiz();
        return;
      }
    }
    if (confirm('Sınavdan çıkmak istediğinize emin misiniz?')) {
      this.stopQuizTimer();
      this.activeQuiz = null;
      this.navigateTo('test-hub');
    }
  }

  finishQuiz() {
    if (!this.activeQuiz) return;
    this.stopQuizTimer();
    this.activeQuiz.isFinished = true;

    let correct = 0;
    let wrong = 0;
    let empty = 0;

    const quizWrongs = [];
    this.activeQuiz.questions.forEach((q, idx) => {
      const ans = this.activeQuiz.userAnswers[idx];
      if (ans === undefined) {
        empty++;
      } else if (ans === q.correctAnswer) {
        correct++;
      } else {
        wrong++;
        quizWrongs.push({ question: q, userAnswer: ans });
      }
    });

    // Yanlış Defteri Güvenceleme: Bu testte yanlış yapılan soruları (öğrenme modunda zaten kaydedilmediyse) havuza ekle
    if (this.activeQuiz.topicId !== 'wrong-pool' && quizWrongs.length > 0 && window.storageService) {
      const recordedWrongs = this.activeQuiz.recordedWrongs || {};
      const preserveStage = this.activeQuiz.topicId === 'smart-tour';
      quizWrongs.forEach(item => {
        if (!recordedWrongs[item.question.id]) {
          window.storageService.addToWrongPool(item.question, item.userAnswer, { preserveStage });
          recordedWrongs[item.question.id] = true;
        }
      });
      if (typeof window.storageService.syncCloudImmediate === 'function') {
        window.storageService.syncCloudImmediate();
      }
    }

    const total = this.activeQuiz.questions.length;
    // EKYS Kuralı: Yanlış doğruyu götürmez. Puan 100 tam puan üzerinden hesaplanır.
    // 80 soruluk sınavda her soru 1.25 puandır.
    const calculatedScore = total > 0 ? ((correct / total) * 100) : 0;
    const percent = total > 0 ? Math.round((correct / total) * 100) : 0;

    const isScored = this.isScoreApplicable(this.activeQuiz);

    // Kaydet
    window.storageService.saveQuizResult({
      title: this.activeQuiz.title,
      totalQuestions: total,
      correctCount: correct,
      wrongCount: wrong,
      emptyCount: empty,
      score: calculatedScore,
      netScore: calculatedScore,
      durationSeconds: this.activeQuiz.elapsedSeconds,
      topicId: this.activeQuiz.topicId,
      filterKey: this.activeQuiz.filterKey || this.activeQuiz.topicId || '',
      category: this.activeQuiz.category || '',
      isDeneme: !!this.activeQuiz.isDeneme,
      isCikmis: !!this.activeQuiz.isCikmis,
      isScored: isScored
    });

    // Sonuç Ekranını Doldur
    const elCorrect = document.getElementById('res-correct');
    const elWrong = document.getElementById('res-wrong');
    const elEmpty = document.getElementById('res-empty');
    const elScoreBox = document.getElementById('res-score-box');
    const elNet = document.getElementById('res-net');
    const elPercent = document.getElementById('res-percent');
    const elWrongBtn = document.getElementById('btn-result-wrong-pool');

    if (elCorrect) elCorrect.textContent = correct;
    if (elWrong) elWrong.textContent = wrong;
    if (elEmpty) elEmpty.textContent = empty;
    if (elNet) elNet.textContent = calculatedScore.toFixed(2);
    if (elPercent) elPercent.textContent = `%${percent}`;

    // Puan kutusunu SADECE Çıkmış Sorular ve Deneme Sınavlarında göster
    if (elScoreBox) {
      elScoreBox.style.display = isScored ? 'block' : 'none';
    }

    if (elWrongBtn) {
      elWrongBtn.style.display = wrong > 0 ? 'inline-flex' : 'none';
    }

    this.navigateTo('quiz-result');
  }

  startCurrentQuizWrongs() {
    if (!this.activeQuiz || !this.activeQuiz.questions) {
      this.startWrongPoolQuiz();
      return;
    }
    const currentTestWrongs = [];
    this.activeQuiz.questions.forEach((q, idx) => {
      const ans = this.activeQuiz.userAnswers[idx];
      if (ans !== undefined && ans !== q.correctAnswer) {
        currentTestWrongs.push(q);
      }
    });
    if (currentTestWrongs.length === 0) {
      this.showToast('Bu testte yanlışınız bulunmuyor! Tebrikler! 🎉', 'success');
      return;
    }
    this.activeQuiz = {
      title: '📕 ' + (this.activeQuiz.title || 'Test') + ' - Yanlış Sorular (' + currentTestWrongs.length + ' Soru)',
      topicId: 'wrong-pool',
      mode: 'practice',
      questions: [...currentTestWrongs],
      currentIndex: 0,
      userAnswers: {},
      struckOptions: {},
      starred: {},
      isFinished: false,
      startTime: Date.now(),
      durationSeconds: 0,
      elapsedSeconds: 0
    };
    this.navigateTo('quiz-active');
    this.startQuizTimer();
    this.renderCurrentQuestion();
    this.showToast('Yanlış Sorular Testi başlatıldı (' + currentTestWrongs.length + ' Soru)', 'info');
  }

  retryCurrentQuiz() {
    if (this.activeQuiz) {
      if (this.activeQuiz.filterKey) {
        this.startSubTopicQuiz(this.activeQuiz.filterKey, this.activeQuiz.title, this.activeQuiz.mode || 'practice');
      } else {
        this.startTopicQuiz(this.activeQuiz.topicId, this.activeQuiz.mode);
      }
    } else {
      this.navigateTo('test-hub');
    }
  }

  _shuffleArray(arr) {
    const copy = [...arr];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  _shuffleQuestionOptions(q) {
    if (!q) return q;
    const cloned = { ...q };
    if (cloned.hasImage || cloned.image) return cloned;
    if (!Array.isArray(cloned.options) || cloned.options.length < 2) return cloned;

    const keys = ['A', 'B', 'C', 'D', 'E'];
    const normalized = cloned.options.map((opt, idx) => {
      if (typeof opt === 'string') {
        return { key: keys[idx] || `${idx + 1}`, text: opt };
      }
      return { key: opt.key || keys[idx] || `${idx + 1}`, text: opt.text || '' };
    });

    // Şıklar sadece placeholder ('A'..'E') veya sabit sıralı Romen rakamı (I..V) ise karıştırma
    const hasRealText = normalized.some(o => o.text && o.text.trim() !== o.key);
    if (!hasRealText) return cloned;
    const isFixedRomanOrder =
      (normalized.length === 5 && normalized[0].text.trim() === 'I' && normalized[4].text.trim() === 'V') ||
      (cloned.hasImage && normalized.length === 5 && /^I\b/.test(normalized[0].text.trim()) && /^V\b/.test(normalized[4].text.trim()));
    if (isFixedRomanOrder) return cloned;

    const oldKey = cloned.correctAnswer;
    const pinLastE = normalized.length === 5 && /^hiçbiri$/i.test(normalized[4].text.trim());
    const toShuffle = pinLastE ? normalized.slice(0, 4) : normalized;
    const shuffledCore = this._shuffleArray(toShuffle);
    const orderedSource = pinLastE ? shuffledCore.concat([normalized[4]]) : shuffledCore;

    const oldToNew = {};
    const shuffledOpts = orderedSource.map((o, idx) => {
      const nk = keys[idx] || `${idx + 1}`;
      oldToNew[o.key] = nk;
      return { key: nk, text: o.text };
    });

    const newKey = oldToNew[oldKey] || oldKey;
    cloned.correctAnswer = newKey;

    const changed = Object.keys(oldToNew).some(k => oldToNew[k] !== k);
    if (changed && typeof cloned.explanation === 'string' && cloned.explanation) {
      let exp = cloned.explanation;

      // 1. Üst başlık: Doğru Cevap harfini güncelle
      if (newKey !== oldKey) {
        exp = exp.replace(
          /(Doğru Cevap:\s*(?:<[^>]+>\s*)*)([A-E])(?=\s|<|\(|$|\.)/,
          (_, prefix, letter) => (letter === oldKey ? `${prefix}${newKey}` : `${prefix}${letter}`)
        );
      }

      // 2. Madde madde şık analizlerini (• <strong>A) ...</strong> veya • <strong>A Şıkkı ...</strong>) yeniden eşle ve A-E sırala
      const remapProseLetters = (str) => str.replace(
        /\(([A-E])(\s+(?:doğru\w*|yanlış\w*|[şŞ]ıkk\w*|[sS]eçene\w*))?\)|\b([A-E])(\s+ve\s+)([A-E])(?=\s+(?:[şŞ]ık|[sS]eçene)|\))|\b([A-E])(\s+(?:[şŞ]ıkk\w*|[sS]eçene\w*|doğrudur|yanlıştır))/g,
        (m, p1, p2, v1, vMid, v2, s1, s2) => {
          if (p1) return `(${oldToNew[p1] || p1}${p2 || ''})`;
          if (v1 && v2) return `${oldToNew[v1] || v1}${vMid}${oldToNew[v2] || v2}`;
          return `${oldToNew[s1] || s1}${s2}`;
        }
      );

      const bulletRe = /((?:•\s*<strong>[A-E](?:\)|\s+Şıkkı)[\s\S]*?(?=<br>\s*(?:<br>|💡|$)|$))+)/;
      const bMatch = exp.match(bulletRe);
      if (bMatch && /•\s*<strong>A(?:\)|\s+Şıkkı)/.test(bMatch[1]) && /•\s*<strong>E(?:\)|\s+Şıkkı)/.test(bMatch[1])) {
        const block = bMatch[1];
        const bIdx = exp.indexOf(block);
        const before = exp.slice(0, bIdx);
        const after = exp.slice(bIdx + block.length);
        const lines = block.split(/<br>\s*\n?/).filter(l => l.trim());
        const byNewKey = {};
        let validBullets = 0;
        for (const line of lines) {
          const lm = line.match(/^(•\s*<strong>)([A-E])(\)|\s+Şıkkı)/);
          if (lm && oldToNew[lm[2]]) {
            const nk = oldToNew[lm[2]];
            byNewKey[nk] = line.replace(/^(•\s*<strong>)[A-E](\)|\s+Şıkkı)/, `$1${nk}$2`);
            validBullets++;
          }
        }
        if (validBullets === 5 && keys.every(k => byNewKey[k])) {
          const sortedBlock = keys.map(k => byNewKey[k]).join('<br>');
          exp = remapProseLetters(before) + sortedBlock + after;
        } else {
          exp = remapProseLetters(exp);
        }
      } else {
        // Başlıktan sonraki metindeki (A)..(E) ve X şıkkı atıflarını tek geçişte güncelle
        const firstBr = exp.indexOf('<br>');
        if (firstBr !== -1) {
          exp = exp.slice(0, firstBr) + remapProseLetters(exp.slice(firstBr));
        }
      }

      cloned.explanation = exp;
    }
    cloned.options = shuffledOpts;
    return cloned;
  }

  retryCurrentQuizShuffled() {
    if (!this.activeQuiz || !Array.isArray(this.activeQuiz.questions) || this.activeQuiz.questions.length === 0) {
      this.navigateTo('test-hub');
      return;
    }

    const baseQuestions = this.activeQuiz.filterKey
      ? this.getQuestionsForFilter(this.activeQuiz.filterKey)
      : this.activeQuiz.questions;

    const shuffledQuestions = this._shuffleArray(baseQuestions).map(q => this._shuffleQuestionOptions(q));
    const cleanTitle = (this.activeQuiz.title || 'Test').replace(/^🔀\s*/, '');

    this.activeQuiz = {
      title: `🔀 ${cleanTitle}`,
      topicId: this.activeQuiz.topicId,
      filterKey: this.activeQuiz.filterKey,
      mode: this.activeQuiz.mode || 'practice',
      questions: shuffledQuestions,
      currentIndex: 0,
      userAnswers: {},
      struckOptions: {},
      starred: {},
      isFinished: false,
      startTime: Date.now(),
      durationSeconds: this.activeQuiz.durationSeconds || 0,
      elapsedSeconds: 0
    };

    this.navigateTo('quiz-active');
    this.startQuizTimer();
    this.renderCurrentQuestion();
    this.showToast('Soru ve şık sırası karıştırıldı! 🔀', 'info');
  }

  startSmartQuickTour(count = 15) {
    const allQuestions = window.storageService ? window.storageService.getQuestions() : [];
    if (!allQuestions || allQuestions.length === 0) {
      this.showToast('Soru havuzu henüz yüklenmedi.', 'error');
      return;
    }

    const wrongPool = window.storageService ? window.storageService.getWrongPool() : [];
    const selected = [];
    const seenIds = new Set();

    // Akıllı Tur tekrar hafızası (önceki turlarda görülen soruları tekrar etmemek için)
    const TOUR_SEEN_KEY = 'ekys_smart_tour_seen_v1';
    let tourSeenSet = new Set();
    try {
      const rawSeen = localStorage.getItem(TOUR_SEEN_KEY);
      if (rawSeen) tourSeenSet = new Set(JSON.parse(rawSeen));
    } catch (_) {
      tourSeenSet = new Set();
    }

    // 1. Yanlış Defteri'nden en fazla kontenjanın 1/3'ü (5 soru) kadar al; tekrarı gelmemiş/yeni soruları öncele
    const maxFromWrong = Math.min(5, Math.floor(count / 3));
    const nowMs = Date.now();
    const prioritizedWrong = [
      ...this._shuffleArray(wrongPool.filter(q => q && q.id && !tourSeenSet.has(q.id) && ((q.srsStage || 1) === 1 || (q.nextReviewDate && new Date(q.nextReviewDate).getTime() <= nowMs)))),
      ...this._shuffleArray(wrongPool.filter(q => q && q.id && !tourSeenSet.has(q.id))),
      ...this._shuffleArray(wrongPool)
    ];
    for (const q of prioritizedWrong) {
      if (selected.length >= maxFromWrong) break;
      if (q && q.id && !seenIds.has(q.id)) {
        seenIds.add(q.id);
        selected.push(q);
      }
    }

    // 2. Kalan kontenjanı genel havuzdan görülmemiş + ders dengeli sorularla doldur
    const needed = count - selected.length;
    if (needed > 0) {
      let candidatePool = allQuestions.filter(q => q && q.id && !seenIds.has(q.id) && !tourSeenSet.has(q.id));
      if (candidatePool.length < needed) {
        // Havuzdaki tüm sorular görüldüyse hafızayı sıfırla (şu an seçilenler hariç)
        tourSeenSet = new Set();
        candidatePool = allQuestions.filter(q => q && q.id && !seenIds.has(q.id));
      }

      // Kategori / ders bazlı grupla ve her gruptan sırayla (round-robin) dengeli seç
      const buckets = new Map();
      this._shuffleArray(candidatePool).forEach(q => {
        const cat = (q.category || q.topicName || 'Genel').trim();
        if (!buckets.has(cat)) buckets.set(cat, []);
        buckets.get(cat).push(q);
      });
      const catKeys = this._shuffleArray(Array.from(buckets.keys()));
      let addedInRound = true;
      while (selected.length < count && addedInRound) {
        addedInRound = false;
        for (const cat of catKeys) {
          if (selected.length >= count) break;
          const bucket = buckets.get(cat);
          while (bucket && bucket.length > 0) {
            const q = bucket.pop();
            if (q && q.id && !seenIds.has(q.id)) {
              seenIds.add(q.id);
              selected.push(q);
              addedInRound = true;
              break;
            }
          }
        }
      }
    }

    // Seçilen soruları Akıllı Tur hafızasına kaydet
    selected.forEach(q => { if (q && q.id) tourSeenSet.add(q.id); });
    try {
      localStorage.setItem(TOUR_SEEN_KEY, JSON.stringify(Array.from(tourSeenSet)));
    } catch (_) {}

    const prepared = this._shuffleArray(selected).map(q => this._shuffleQuestionOptions(q));
    this.activeQuiz = {
      title: `⚡ ${prepared.length} Soruluk Akıllı Hızlı Tur`,
      topicId: 'smart-tour',
      mode: 'practice',
      questions: prepared,
      currentIndex: 0,
      userAnswers: {},
      struckOptions: {},
      starred: {},
      isFinished: false,
      startTime: Date.now(),
      elapsedSeconds: 0
    };

    this.navigateTo('quiz-active');
    this.startQuizTimer();
    this.renderCurrentQuestion();
    this.showToast(`⚡ ${prepared.length} soruluk karışık akıllı tur başlatıldı!`, 'info');
  }

  // --- GÖRSEL BÜYÜTEÇ (INTERACTIVE ZOOM & PAN LIGHTBOX) ---
  openImageZoom(imgSrc = null) {
    let src = imgSrc;
    if (!src && this.activeQuiz) {
      const q = this.activeQuiz.questions[this.activeQuiz.currentIndex];
      if (q && (q.image || q.hasImage)) src = q.image;
    }
    if (!src) return;

    const modal = document.getElementById('modal-zoom-image') || document.getElementById('image-zoom-modal');
    const img = document.getElementById('zoom-modal-img');
    if (modal && img) {
      const cacheBust = 'v=322.0';
      const imgSrc = src.includes('?') ? src : `${src}?${cacheBust}`;
      img.src = imgSrc;
      this.resetImageZoom(false);
      modal.classList.add('active');
      modal.style.display = 'flex';
      document.body.style.overflow = 'hidden';
      this.initZoomGestures();
    }
  }

  closeImageZoom() {
    const modal = document.getElementById('modal-zoom-image') || document.getElementById('image-zoom-modal');
    if (modal) {
      modal.classList.remove('active');
      modal.style.display = 'none';
      document.body.style.overflow = '';
      this.resetImageZoom(false);
    }
  }

  closeZoomModal() {
    this.closeImageZoom();
  }

  zoomImageIn() {
    this.setZoomScale((this.zoomScale || 1.0) + 0.4);
  }

  zoomImageOut() {
    this.setZoomScale((this.zoomScale || 1.0) - 0.4);
  }

  resetImageZoom(updateUi = true) {
    this.zoomScale = 1.0;
    this.zoomPanX = 0;
    this.zoomPanY = 0;
    this.isPanning = false;
    if (updateUi) {
      this.applyZoomTransform();
      this.updateZoomBadge();
    }
  }

  setZoomScale(newScale) {
    const clamped = Math.max(0.5, Math.min(5.0, Math.round(newScale * 10) / 10));
    this.zoomScale = clamped;
    if (this.zoomScale <= 1.0) {
      this.zoomPanX = 0;
      this.zoomPanY = 0;
    }
    this.applyZoomTransform();
    this.updateZoomBadge();
  }

  applyZoomTransform() {
    const container = document.getElementById('zoom-img-container');
    if (container) {
      container.style.transform = `translate3d(${this.zoomPanX || 0}px, ${this.zoomPanY || 0}px, 0) scale(${this.zoomScale || 1.0})`;
    }
  }

  updateZoomBadge() {
    const badge = document.getElementById('zoom-level-badge');
    if (badge) {
      badge.textContent = `${Math.round((this.zoomScale || 1.0) * 100)}%`;
    }
  }

  initZoomGestures() {
    if (this.zoomGesturesReady) return;
    const viewport = document.getElementById('modal-zoom-viewport');
    if (!viewport) return;

    this.zoomGesturesReady = true;

    // Mouse Drag (Pan)
    viewport.addEventListener('mousedown', (e) => {
      if ((this.zoomScale || 1.0) <= 1.05) return;
      this.isPanning = true;
      this.panStartX = e.clientX - (this.zoomPanX || 0);
      this.panStartY = e.clientY - (this.zoomPanY || 0);
      viewport.style.cursor = 'grabbing';
      e.preventDefault();
    });

    window.addEventListener('mousemove', (e) => {
      if (!this.isPanning) return;
      this.zoomPanX = e.clientX - this.panStartX;
      this.zoomPanY = e.clientY - this.panStartY;
      this.applyZoomTransform();
    });

    window.addEventListener('mouseup', () => {
      if (this.isPanning) {
        this.isPanning = false;
        const vp = document.getElementById('modal-zoom-viewport');
        if (vp) vp.style.cursor = ((this.zoomScale || 1.0) > 1.05 ? 'grab' : 'default');
      }
    });

    // Mouse Wheel Zoom
    viewport.addEventListener('wheel', (e) => {
      e.preventDefault();
      const step = e.deltaY < 0 ? 0.25 : -0.25;
      this.setZoomScale((this.zoomScale || 1.0) + step);
    }, { passive: false });

    // Touch Gestures (Pinch-to-zoom + 1-finger Pan + Double Tap)
    viewport.addEventListener('touchstart', (e) => {
      if (e.touches.length === 2) {
        const dist = Math.hypot(
          e.touches[0].clientX - e.touches[1].clientX,
          e.touches[0].clientY - e.touches[1].clientY
        );
        this.pinchStartDist = dist;
        this.pinchStartScale = this.zoomScale || 1.0;
      } else if (e.touches.length === 1) {
        const now = Date.now();
        if (now - (this.lastTap || 0) < 320) {
          if ((this.zoomScale || 1.0) > 1.3) {
            this.resetImageZoom();
          } else {
            this.setZoomScale(2.2);
          }
          this.lastTap = 0;
          return;
        }
        this.lastTap = now;

        if ((this.zoomScale || 1.0) > 1.05) {
          this.isPanning = true;
          this.panStartX = e.touches[0].clientX - (this.zoomPanX || 0);
          this.panStartY = e.touches[0].clientY - (this.zoomPanY || 0);
        }
      }
    }, { passive: false });

    viewport.addEventListener('touchmove', (e) => {
      if (e.touches.length === 2 && this.pinchStartDist > 0) {
        e.preventDefault();
        const dist = Math.hypot(
          e.touches[0].clientX - e.touches[1].clientX,
          e.touches[0].clientY - e.touches[1].clientY
        );
        const factor = dist / this.pinchStartDist;
        this.setZoomScale(this.pinchStartScale * factor);
      } else if (e.touches.length === 1 && this.isPanning && (this.zoomScale || 1.0) > 1.05) {
        e.preventDefault();
        this.zoomPanX = e.touches[0].clientX - this.panStartX;
        this.zoomPanY = e.touches[0].clientY - this.panStartY;
        this.applyZoomTransform();
      }
    }, { passive: false });

    viewport.addEventListener('touchend', (e) => {
      if (e.touches.length < 2) {
        this.pinchStartDist = 0;
      }
      if (e.touches.length === 0) {
        this.isPanning = false;
      }
    });
  }

  // --- YANLIŞ DEFTERİ (WRONG POOL & 1-7-30 GÜN ARALIKLI TEKRAR) ---
  getNormalizedQuestionOptions(q) {
    if (Array.isArray(q.options) && q.options.length > 0) {
      return q.options.map((opt, idx) => {
        if (typeof opt === 'string') return { key: ['A', 'B', 'C', 'D', 'E'][idx] || `${idx + 1}`, text: opt };
        return { key: opt.key || ['A', 'B', 'C', 'D', 'E'][idx] || `${idx + 1}`, text: opt.text || '' };
      });
    } else if (q.options && typeof q.options === 'object') {
      return Object.keys(q.options).map(k => ({ key: k, text: q.options[k] }));
    }
    return [
      { key: 'A', text: 'Seçenek A' },
      { key: 'B', text: 'Seçenek B' },
      { key: 'C', text: 'Seçenek C' },
      { key: 'D', text: 'Seçenek D' },
      { key: 'E', text: 'Seçenek E' }
    ];
  }

  getWrongItemTopicLabel(q) {
    return (q.topicName || q.testTitle || q.category || 'Genel Konular').trim();
  }

  getFilteredWrongPool(pool) {
    const now = Date.now();
    const topicFilter = this.wrongPoolTopicFilter || 'ALL';
    const stageFilter = this.wrongPoolStageFilter || 'ALL';
    const searchQ = (this.wrongPoolSearchQuery || '').trim().toLocaleLowerCase('tr-TR');

    const filtered = pool.filter(q => {
      const stg = q.srsStage || 1;
      const stageWCount = Number(q.wrongCount) || 1;
      const isCrit = Boolean(q.isCritical) || (stageWCount >= 2 && stg === 1);
      const nextTime = q.nextReviewDate ? new Date(q.nextReviewDate).getTime() : 0;
      const isDue = !nextTime || nextTime <= now;
      const topicLabel = this.getWrongItemTopicLabel(q);

      if (topicFilter !== 'ALL' && topicLabel !== topicFilter) return false;

      if (stageFilter === 'DUE' && !isDue) return false;
      if (stageFilter === 'CRITICAL' && !isCrit) return false;
      if (stageFilter === 'STAGE_1' && stg !== 1) return false;
      if (stageFilter === 'STAGE_2' && stg !== 2) return false;
      if (stageFilter === 'STAGE_3' && stg !== 3) return false;

      if (searchQ) {
        const qText = (q.questionText || q.question || '').toLocaleLowerCase('tr-TR');
        const expText = (q.explanation || '').toLocaleLowerCase('tr-TR');
        const tText = topicLabel.toLocaleLowerCase('tr-TR');
        if (!qText.includes(searchQ) && !expText.includes(searchQ) && !tText.includes(searchQ)) {
          return false;
        }
      }
      return true;
    });

    // Kritik soruları, toplam yanlış sayısı yüksek olanları ve tekrar zamanı gelenleri en üste sırala
    return filtered.sort((a, b) => {
      const stgA = a.srsStage || 1;
      const stgB = b.srsStage || 1;
      const critA = (Boolean(a.isCritical) || ((Number(a.wrongCount) || 1) >= 2 && stgA === 1)) ? 1 : 0;
      const critB = (Boolean(b.isCritical) || ((Number(b.wrongCount) || 1) >= 2 && stgB === 1)) ? 1 : 0;
      if (critB !== critA) return critB - critA;

      const totalWA = Math.max(Number(a.totalWrongCount) || 1, Number(a.wrongCount) || 1);
      const totalWB = Math.max(Number(b.totalWrongCount) || 1, Number(b.wrongCount) || 1);
      if (totalWB !== totalWA) return totalWB - totalWA;

      const dA = a.nextReviewDate ? new Date(a.nextReviewDate).getTime() : 0;
      const dB = b.nextReviewDate ? new Date(b.nextReviewDate).getTime() : 0;
      return dA - dB;
    });
  }

  setWrongPoolFilter(type, value) {
    if (type === 'topic') this.wrongPoolTopicFilter = value;
    else if (type === 'stage') this.wrongPoolStageFilter = value;
    else if (type === 'search') this.wrongPoolSearchQuery = value;
    else if (type === 'reset') {
      this.wrongPoolTopicFilter = 'ALL';
      this.wrongPoolStageFilter = 'ALL';
      this.wrongPoolSearchQuery = '';
    }
    this.wrongPoolVisibleCount = 20;

    this.renderWrongPoolList();

    if (type === 'search') {
      const searchInput = document.getElementById('wrong-pool-search-input');
      if (searchInput) {
        searchInput.focus();
        const len = searchInput.value.length;
        searchInput.setSelectionRange(len, len);
      }
    }
  }

  startFilteredWrongPoolQuiz() {
    const pool = window.storageService.getWrongPool();
    const filtered = this.getFilteredWrongPool(pool);
    if (filtered.length === 0) {
      this.showToast('Seçili filtreye uygun yanlış soru bulunamadı.', 'info');
      return;
    }

    const topicLabel = (this.wrongPoolTopicFilter && this.wrongPoolTopicFilter !== 'ALL')
      ? this.wrongPoolTopicFilter
      : 'Seçili Filtre';

    this.activeQuiz = {
      title: `🎯 Yanlış Defteri - ${topicLabel} (${filtered.length} Soru)`,
      topicId: 'wrong-pool',
      mode: 'practice',
      questions: filtered,
      currentIndex: 0,
      userAnswers: {},
      struckOptions: {},
      starred: {},
      isFinished: false,
      startTime: Date.now(),
      elapsedSeconds: 0
    };

    this.navigateTo('quiz-active');
    this.startQuizTimer();
    this.renderCurrentQuestion();
  }


  startWrongPoolQuickQuiz(count = 15) {
    const allPool = window.storageService ? window.storageService.getWrongPool() : [];
    if (allPool.length === 0) {
      this.showToast('Yanlış defterinizde soru bulunmuyor! Harika gidiyorsunuz! 🎉', 'success');
      return;
    }

    const filtered = typeof this.getFilteredWrongPool === 'function' ? this.getFilteredWrongPool(allPool) : allPool;
    const sourcePool = filtered.length > 0 ? filtered : allPool;

    // Öneri 1: Aşama Dengeli Dağılım (5 adet 3. Aşama + 5 adet 2. Aşama + 5 adet 1. Aşama, üstten aşağı sırayla)
    const perStage = Math.max(1, Math.floor(count / 3));
    const stage3 = sourcePool.filter(q => (q.srsStage || 1) >= 3).slice(0, perStage);
    const stage2 = sourcePool.filter(q => (q.srsStage || 1) === 2).slice(0, perStage);
    const stage1 = sourcePool.filter(q => (q.srsStage || 1) <= 1).slice(0, perStage);

    const picked = [];
    const pickedIds = new Set();
    for (const q of [...stage3, ...stage2, ...stage1]) {
      if (picked.length >= count) break;
      if (q && q.id && !pickedIds.has(q.id)) {
        picked.push(q);
        pickedIds.add(q.id);
      }
    }

    // Bir aşamada 5'ten az soru varsa kalan kontenjanı listedeki sıradaki sorulardan tamamla
    if (picked.length < count) {
      for (const q of sourcePool) {
        if (picked.length >= count) break;
        if (q && q.id && !pickedIds.has(q.id)) {
          picked.push(q);
          pickedIds.add(q.id);
        }
      }
    }

    const quizQuestions = picked.map(q => typeof this._shuffleQuestionOptions === 'function' ? this._shuffleQuestionOptions(q) : q);

    this.activeQuiz = {
      title: `⚡ Yanlış Defteri ${quizQuestions.length} Soruluk Tekrar Testi`,
      topicId: 'wrong-pool',
      mode: 'practice',
      preserveStageOnWrong: true,
      forceAdvanceOnCorrect: true,
      questions: quizQuestions,
      currentIndex: 0,
      userAnswers: {},
      struckOptions: {},
      starred: {},
      isFinished: false,
      startTime: Date.now(),
      elapsedSeconds: 0
    };

    this.navigateTo('quiz-active');
    this.startQuizTimer();
    this.renderCurrentQuestion();
  }

  loadMoreWrongPool() {
    this.wrongPoolVisibleCount = (this.wrongPoolVisibleCount || 20) + 20;
    this.renderWrongPoolList();
  }

  _buildWrongCardDetailHtml(q) {
    const options = this.getNormalizedQuestionOptions(q);
    const expHtml = (q.explanation && q.explanation.trim())
      ? `<div class="explanation-text">${this.formatExplanationHTML(q.explanation)}</div>`
      : 'Bu soru için detaylı açıklama bulunmuyor.';
    return `
      <div style="font-size: 0.78rem; font-weight: 700; color: #94a3b8; margin-bottom: 6px;">📋 Tüm Seçenekler:</div>
      <div style="display: flex; flex-direction: column; gap: 5px; margin-bottom: 12px;">
        ${options.map(opt => {
          const isCorr = opt.key === q.correctAnswer;
          const isUserWrong = q.lastUserAnswer && opt.key === q.lastUserAnswer && !isCorr;
          const bg = isCorr
            ? 'rgba(16, 185, 129, 0.16)'
            : (isUserWrong ? 'rgba(239, 68, 68, 0.15)' : 'rgba(30, 41, 59, 0.5)');
          const bdr = isCorr
            ? 'rgba(16, 185, 129, 0.45)'
            : (isUserWrong ? 'rgba(239, 68, 68, 0.4)' : 'rgba(148, 163, 184, 0.15)');
          const clr = isCorr ? '#6ee7b7' : (isUserWrong ? '#fca5a5' : '#cbd5e1');
          return `
            <div style="padding: 6px 10px; border-radius: 6px; background: ${bg}; border: 1px solid ${bdr}; color: ${clr}; font-size: 0.82rem;">
              <strong>${opt.key})</strong> ${opt.text}
              ${isCorr ? ' <strong style="float: right;">✅ Doğru</strong>' : ''}
              ${isUserWrong ? ' <strong style="float: right;">❌ Son Cevabın</strong>' : ''}
            </div>
          `;
        }).join('')}
      </div>
      <div style="font-size: 0.84rem; line-height: 1.6; color: #e2e8f0; padding-top: 10px; border-top: 1px solid rgba(148, 163, 184, 0.18);">
        <div style="font-weight: 800; color: #38bdf8; margin-bottom: 6px;">💡 Pedagojik Çözüm ve Analiz:</div>
        <div>${expHtml}</div>
      </div>
    `;
  }

  toggleWrongCardDetail(id) {
    const el = document.getElementById(`wrong-detail-${id}`);
    const btn = document.getElementById(`btn-wrong-detail-${id}`);
    if (!el) return;
    const isHidden = el.style.display === 'none' || !el.style.display;
    if (isHidden && !el.dataset.loaded) {
      const pool = window.storageService ? window.storageService.getWrongPool() : [];
      const q = pool.find(item => item && item.id === id);
      if (q) {
        el.innerHTML = this._buildWrongCardDetailHtml(q);
        el.dataset.loaded = '1';
      }
    }
    el.style.display = isHidden ? 'block' : 'none';
    if (btn) {
      btn.innerHTML = isHidden ? '🔼 Çözümü Gizle' : '📖 Şıkları ve Çözümü Gör';
    }
  }

  toggleWrongCardPractice(id) {
    const pracEl = document.getElementById(`wrong-practice-${id}`);
    const sumEl = document.getElementById(`wrong-ans-summary-${id}`);
    const detEl = document.getElementById(`wrong-detail-${id}`);
    const btn = document.getElementById(`btn-wrong-practice-${id}`);
    if (!pracEl) return;
    const isHidden = pracEl.style.display === 'none' || !pracEl.style.display;
    pracEl.style.display = isHidden ? 'block' : 'none';
    if (sumEl) {
      sumEl.style.display = isHidden ? 'none' : 'flex';
    }
    if (isHidden && detEl) {
      detEl.style.display = 'none';
      const detBtn = document.getElementById(`btn-wrong-detail-${id}`);
      if (detBtn) detBtn.innerHTML = '📖 Şıkları ve Çözümü Gör';
    }
    if (btn) {
      btn.innerHTML = isHidden ? '✕ Pratiği Kapat' : '⚡ Tek Soru Pratik Yap';
    }
  }

  answerWrongCardInline(id, selectedKey) {
    const pool = window.storageService.getWrongPool();
    const q = pool.find(item => item.id === id);
    if (!q) return;

    const options = this.getNormalizedQuestionOptions(q);
    const isCorrect = selectedKey === q.correctAnswer;

    options.forEach(opt => {
      const optEl = document.getElementById(`wrong-prac-opt-${id}-${opt.key}`);
      if (!optEl) return;
      optEl.style.pointerEvents = 'none';
      if (opt.key === q.correctAnswer) {
        optEl.style.background = 'rgba(16, 185, 129, 0.22)';
        optEl.style.borderColor = '#10b981';
        optEl.style.color = '#6ee7b7';
      } else if (opt.key === selectedKey && !isCorrect) {
        optEl.style.background = 'rgba(239, 68, 68, 0.22)';
        optEl.style.borderColor = '#ef4444';
        optEl.style.color = '#fca5a5';
      }
    });

    const feedbackEl = document.getElementById(`wrong-prac-feedback-${id}`);
    if (isCorrect) {
      const res = window.storageService.advanceWrongPoolReview(id);
      let msg = '✅ Tebrikler, doğru cevap!';
      if (res && res.status === 'advanced') {
        msg = `✅ Doğru! Soru ${res.stage}. Aşamaya (${res.days} Gün Sonra Tekrar) yükseldi.`;
      } else if (res && res.status === 'graduated') {
        msg = '🎓 Harika! 3 aşamayı da tamamladınız; soru Yanlış Defterinden mezun oldu!';
      } else if (res && res.status === 'not_due_yet') {
        msg = `✅ Doğru! Ara tekrar işlendi (✓) — ${res.stage}. Aşama tekrarı ${res.daysLeft} gün sonra.`;
      }
      this.showToast(msg, 'success');
      if (feedbackEl) {
        feedbackEl.style.display = 'block';
        feedbackEl.innerHTML = `
          <div style="padding: 10px 12px; border-radius: 8px; background: rgba(16, 185, 129, 0.14); border: 1px solid rgba(16, 185, 129, 0.35); color: #6ee7b7; font-size: 0.84rem; font-weight: 700; margin-top: 10px; display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap;">
            <span>${msg}</span>
            <button class="btn btn-primary btn-sm" onclick="app.renderWrongPoolList(); app.renderDashboard();">🔄 Listeyi Güncelle</button>
          </div>
        `;
      }
    } else {
      window.storageService.addToWrongPool(q, selectedKey);
      const msg = `⚠️ Yanlış cevap (${selectedKey}). Soru 1. Aşamaya (Kritik Soru) sıfırlandı.`;
      this.showToast(msg, 'error');
      if (feedbackEl) {
        feedbackEl.style.display = 'block';
        feedbackEl.innerHTML = `
          <div style="padding: 10px 12px; border-radius: 8px; background: rgba(239, 68, 68, 0.14); border: 1px solid rgba(239, 68, 68, 0.35); color: #fca5a5; font-size: 0.84rem; font-weight: 700; margin-top: 10px; display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap;">
            <span>${msg}</span>
            <button class="btn btn-secondary btn-sm" onclick="app.renderWrongPoolList(); app.renderDashboard();">🔄 Listeyi Güncelle</button>
          </div>
        `;
      }
    }

    // Çözümü otomatik aç (lazy-loaded ise anında doldur)
    const detEl = document.getElementById(`wrong-detail-${id}`);
    if (detEl) {
      if (!detEl.dataset.loaded) {
        detEl.innerHTML = this._buildWrongCardDetailHtml(q);
        detEl.dataset.loaded = '1';
      }
      detEl.style.display = 'block';
    }
  }

  graduateWrongItem(id) {
    window.storageService.removeFromWrongPool(id);
    this.renderWrongPoolList();
    this.renderDashboard();
    this.showToast('🎓 Tebrikler! Soru "Öğrenildi" olarak işaretlendi ve Yanlış Defterinden mezun edildi!', 'success');
  }

  forceAdvanceWrongItem(id) {
    const res = window.storageService.advanceWrongPoolReview(id, { forceAdvance: true });
    this.renderWrongPoolList();
    this.renderDashboard();
    if (res && res.status === 'advanced') {
      this.showToast(`⏭️ Soru ${res.stage}. Aşamaya (${res.days} Gün Sonra Tekrar) yükseltildi!`, 'success');
    } else if (res && res.status === 'graduated') {
      this.showToast('🎓 Tebrikler! Soru 3. aşamayı da tamamlayarak Yanlış Defterinden mezun oldu!', 'success');
    }
  }

  renderWrongPoolList() {
    const listEl = document.getElementById('wrong-pool-list');
    if (!listEl) return;

    const pool = window.storageService.getWrongPool();
    if (pool.length === 0) {
      listEl.innerHTML = `
        <div class="card" style="text-align: center; color: var(--text-secondary); padding: 30px;">
          🎉 Harika! Yanlış havuzunuzda hiç soru yok.
        </div>
      `;
      return;
    }

    const now = Date.now();
    let stage1Count = 0;
    let stage2Count = 0;
    let stage3Count = 0;
    let dueCount = 0;
    let criticalCount = 0;
    const topicCounts = {};

    pool.forEach(q => {
      const stg = q.srsStage || 1;
      if (stg === 1) stage1Count++;
      else if (stg === 2) stage2Count++;
      else stage3Count++;

      const isDue = !q.nextReviewDate || new Date(q.nextReviewDate).getTime() <= now;
      if (isDue) dueCount++;
      const stageWCount = Number(q.wrongCount) || 1;
      if (( Boolean(q.isCritical) || stageWCount >= 2 ) && stg === 1) criticalCount++;

      const tLabel = this.getWrongItemTopicLabel(q);
      topicCounts[tLabel] = (topicCounts[tLabel] || 0) + 1;
    });

    const topicOptions = Object.keys(topicCounts).sort((a, b) => topicCounts[b] - topicCounts[a]);
    const currentTopicFilter = this.wrongPoolTopicFilter || 'ALL';
    const currentStageFilter = this.wrongPoolStageFilter || 'ALL';
    const currentSearch = this.wrongPoolSearchQuery || '';
    const hasActiveFilter = currentTopicFilter !== 'ALL' || currentStageFilter !== 'ALL' || currentSearch.trim() !== '';

    const filteredPool = this.getFilteredWrongPool(pool);
    const visibleLimit = Math.max(20, this.wrongPoolVisibleCount || 20);
    const visiblePool = filteredPool.slice(0, visibleLimit);
    const remainingCount = Math.max(0, filteredPool.length - visiblePool.length);

    listEl.innerHTML = `
      <!-- 1 - 7 - 30 GÜN ARALIKLI TEKRAR PANELİ -->
      <div class="card" style="margin-bottom: 16px; border: 1px solid rgba(99, 102, 241, 0.35); background: linear-gradient(145deg, rgba(30, 41, 59, 0.9), rgba(15, 23, 42, 0.95));">
        <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px; margin-bottom: 14px;">
          <div>
            <h3 style="font-size: 1.05rem; font-weight: 800; color: #f8fafc; margin: 0 0 4px 0; display: flex; align-items: center; gap: 8px;">
              <span>🧠</span> 1 - 7 - 30 Gün Aralıklı Tekrar Sistemi (Spaced Repetition)
            </h3>
            <p style="font-size: 0.8rem; color: #94a3b8; margin: 0;">
              1. Aşamadaki sorular ilk doğru tekrarda anında 2. Aşamaya (7. Gün) yükselir. 3 aşamayı tamamlayan veya "Öğrendim" dediğiniz sorular mezun olur.
            </p>
          </div>
          <div style="display: flex; gap: 8px; flex-wrap: wrap;">
            <button class="btn btn-primary btn-sm" onclick="app.startWrongPoolQuickQuiz(15)" style="background: linear-gradient(135deg, #6366f1, #8b5cf6); border: none; font-weight: 700;">
              ⚡ 15 Soruluk Test Hazırla
            </button>
            <button class="btn btn-primary btn-sm" onclick="app.startDueWrongPoolQuiz()" style="background: linear-gradient(135deg, #10b981, #059669); border: none; font-weight: 700;">
              ⏰ Bugün Tekrar Zamanı Gelenleri Çöz (${dueCount})
            </button>
            ${criticalCount > 0 ? `
              <button class="btn btn-danger btn-sm" onclick="app.startCriticalWrongPoolQuiz()" style="font-weight: 700;">
                ⚠️ Kritik Soruları Çöz (${criticalCount})
              </button>
            ` : ''}
          </div>
        </div>

        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 10px;">
          <div onclick="app.setWrongPoolFilter('stage', '${currentStageFilter === 'STAGE_1' ? 'ALL' : 'STAGE_1'}')" style="cursor: pointer; padding: 10px 12px; border-radius: 10px; background: rgba(239, 68, 68, ${currentStageFilter === 'STAGE_1' ? '0.24' : '0.1'}); border: 1px solid rgba(239, 68, 68, ${currentStageFilter === 'STAGE_1' ? '0.6' : '0.25'}); transition: all 0.2s;" title="Sadece 1. Aşama sorularını filtrelemek için tıklayın">
            <div style="font-size: 0.75rem; color: #fca5a5; font-weight: 700;">🔁 1. Aşama (1. Gün Tekrarı)</div>
            <div style="font-size: 1.25rem; font-weight: 800; color: #f87171; margin-top: 2px;">${stage1Count} Soru</div>
          </div>
          <div onclick="app.setWrongPoolFilter('stage', '${currentStageFilter === 'STAGE_2' ? 'ALL' : 'STAGE_2'}')" style="cursor: pointer; padding: 10px 12px; border-radius: 10px; background: rgba(245, 158, 11, ${currentStageFilter === 'STAGE_2' ? '0.24' : '0.1'}); border: 1px solid rgba(245, 158, 11, ${currentStageFilter === 'STAGE_2' ? '0.6' : '0.25'}); transition: all 0.2s;" title="Sadece 2. Aşama sorularını filtrelemek için tıklayın">
            <div style="font-size: 0.75rem; color: #fde68a; font-weight: 700;">📅 2. Aşama (7. Gün Tekrarı)</div>
            <div style="font-size: 1.25rem; font-weight: 800; color: #fbbf24; margin-top: 2px;">${stage2Count} Soru</div>
          </div>
          <div onclick="app.setWrongPoolFilter('stage', '${currentStageFilter === 'STAGE_3' ? 'ALL' : 'STAGE_3'}')" style="cursor: pointer; padding: 10px 12px; border-radius: 10px; background: rgba(16, 185, 129, ${currentStageFilter === 'STAGE_3' ? '0.24' : '0.1'}); border: 1px solid rgba(16, 185, 129, ${currentStageFilter === 'STAGE_3' ? '0.6' : '0.25'}); transition: all 0.2s;" title="Sadece 3. Aşama sorularını filtrelemek için tıklayın">
            <div style="font-size: 0.75rem; color: #a7f3d0; font-weight: 700;">🏆 3. Aşama (30. Gün Son Tekrar)</div>
            <div style="font-size: 1.25rem; font-weight: 800; color: #34d399; margin-top: 2px;">${stage3Count} Soru</div>
          </div>
          <div onclick="app.setWrongPoolFilter('stage', '${currentStageFilter === 'CRITICAL' ? 'ALL' : 'CRITICAL'}')" style="cursor: pointer; padding: 10px 12px; border-radius: 10px; background: rgba(168, 85, 247, ${currentStageFilter === 'CRITICAL' ? '0.24' : '0.1'}); border: 1px solid rgba(168, 85, 247, ${currentStageFilter === 'CRITICAL' ? '0.6' : '0.25'}); transition: all 0.2s;" title="Sadece Kritik Soruları filtrelemek için tıklayın">
            <div style="font-size: 0.75rem; color: #e9d5ff; font-weight: 700;">⚠️ Kritik Soru (2+ Kez Yanlış)</div>
            <div style="font-size: 1.25rem; font-weight: 800; color: #c084fc; margin-top: 2px;">${criticalCount} Soru</div>
          </div>
        </div>
      </div>

      <!-- ADIM 3: DERS/KONU, AŞAMA FİLTRESİ VE ARAMA ÇUBUĞU -->
      <div class="card" style="margin-bottom: 18px; padding: 14px 16px; border: 1px solid rgba(148, 163, 184, 0.2); background: rgba(15, 23, 42, 0.75);">
        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 10px; align-items: center;">
          <div>
            <label style="display: block; font-size: 0.73rem; color: #94a3b8; font-weight: 700; margin-bottom: 4px;">📚 Ders / Konu Filtresi</label>
            <select class="form-control" onchange="app.setWrongPoolFilter('topic', this.value)" style="width: 100%; padding: 8px 10px; border-radius: 8px; background: rgba(30, 41, 59, 0.9); color: #f8fafc; border: 1px solid rgba(148, 163, 184, 0.3); font-size: 0.84rem;">
              <option value="ALL" ${currentTopicFilter === 'ALL' ? 'selected' : ''}>Tüm Konular (${pool.length} Soru)</option>
              ${topicOptions.map(t => `
                <option value="${t.replace(/"/g, '&quot;')}" ${currentTopicFilter === t ? 'selected' : ''}>${t} (${topicCounts[t]})</option>
              `).join('')}
            </select>
          </div>

          <div>
            <label style="display: block; font-size: 0.73rem; color: #94a3b8; font-weight: 700; margin-bottom: 4px;">🎯 Tekrar Aşaması / Durum</label>
            <select class="form-control" onchange="app.setWrongPoolFilter('stage', this.value)" style="width: 100%; padding: 8px 10px; border-radius: 8px; background: rgba(30, 41, 59, 0.9); color: #f8fafc; border: 1px solid rgba(148, 163, 184, 0.3); font-size: 0.84rem;">
              <option value="ALL" ${currentStageFilter === 'ALL' ? 'selected' : ''}>Tüm Durumlar (${pool.length})</option>
              <option value="DUE" ${currentStageFilter === 'DUE' ? 'selected' : ''}>⏰ Bugün Tekrar Zamanı Gelenler (${dueCount})</option>
              <option value="CRITICAL" ${currentStageFilter === 'CRITICAL' ? 'selected' : ''}>⚠️ Kritik Sorular (${criticalCount})</option>
              <option value="STAGE_1" ${currentStageFilter === 'STAGE_1' ? 'selected' : ''}>🔁 1. Aşama - 1. Gün (${stage1Count})</option>
              <option value="STAGE_2" ${currentStageFilter === 'STAGE_2' ? 'selected' : ''}>📅 2. Aşama - 7. Gün (${stage2Count})</option>
              <option value="STAGE_3" ${currentStageFilter === 'STAGE_3' ? 'selected' : ''}>🏆 3. Aşama - 30. Gün (${stage3Count})</option>
            </select>
          </div>

          <div>
            <label style="display: block; font-size: 0.73rem; color: #94a3b8; font-weight: 700; margin-bottom: 4px;">🔍 Soru veya Çözüm İçinde Ara</label>
            <input id="wrong-pool-search-input" type="text" value="${currentSearch.replace(/"/g, '&quot;')}" oninput="app.setWrongPoolFilter('search', this.value)" placeholder="Kelime, kavram veya mevzuat ara..." style="width: 100%; padding: 8px 10px; border-radius: 8px; background: rgba(30, 41, 59, 0.9); color: #f8fafc; border: 1px solid rgba(148, 163, 184, 0.3); font-size: 0.84rem;">
          </div>
        </div>

        <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px; margin-top: 12px; padding-top: 10px; border-top: 1px solid rgba(255,255,255,0.06);">
          <div style="font-size: 0.8rem; color: #cbd5e1;">
            Gösterilen: <strong style="color: #38bdf8;">${filteredPool.length}</strong> / ${pool.length} soru
          </div>
          <div style="display: flex; gap: 8px; flex-wrap: wrap;">
            ${hasActiveFilter ? `
              <button class="btn btn-secondary btn-sm" onclick="app.setWrongPoolFilter('reset')">
                🔄 Filtreyi Sıfırla
              </button>
              <button class="btn btn-primary btn-sm" onclick="app.startFilteredWrongPoolQuiz()" style="background: linear-gradient(135deg, #6366f1, #4f46e5); border: none; font-weight: 700;">
                🎯 Filtrelenen Yanlışları Çöz (${filteredPool.length})
              </button>
            ` : ''}
          </div>
        </div>
      </div>

      ${filteredPool.length === 0 ? `
        <div class="card" style="text-align: center; color: var(--text-secondary); padding: 26px;">
          🔍 Seçtiğiniz filtreye uygun yanlış soru bulunamadı.
        </div>
      ` : `
        <div class="grid-cards">
          ${visiblePool.map(q => {
            const stg = q.srsStage || 1;
            const stageWCount = Number(q.wrongCount) || 1;
            const totalWCount = Math.max(Number(q.totalWrongCount) || 1, stageWCount);
            const isCrit = (Boolean(q.isCritical) || stageWCount >= 2) && stg === 1;
            const nextTime = q.nextReviewDate ? new Date(q.nextReviewDate).getTime() : 0;
            const isDue = !nextTime || nextTime <= now;
            const daysLeft = isDue ? 0 : Math.max(1, Math.ceil((nextTime - now) / (1000 * 60 * 60 * 24)));

            const options = this.getNormalizedQuestionOptions(q);
            const correctOpt = options.find(o => o.key === q.correctAnswer);
            const userOpt = q.lastUserAnswer ? options.find(o => o.key === q.lastUserAnswer) : null;
            const correctText = correctOpt && correctOpt.text && correctOpt.text !== q.correctAnswer
              ? `${q.correctAnswer}) ${correctOpt.text}`
              : `${q.correctAnswer}`;
            const userAnsText = q.lastUserAnswer
              ? (userOpt && userOpt.text && userOpt.text !== q.lastUserAnswer ? `${q.lastUserAnswer}) ${userOpt.text}` : `${q.lastUserAnswer}`)
              : '';

            const stageBadge = stg === 1
              ? `<span class="badge" style="background: rgba(56, 189, 248, 0.15); color: #38bdf8; font-size: 0.72rem;">🔁 Aşama 1/3 (1. Gün)</span>`
              : (stg === 2
                ? `<span class="badge" style="background: rgba(245, 158, 11, 0.2); color: #fbbf24; font-size: 0.72rem;">📅 Aşama 2/3 (7. Gün)</span>`
                : `<span class="badge" style="background: rgba(16, 185, 129, 0.2); color: #34d399; font-size: 0.72rem;">🏆 Aşama 3/3 (30. Gün)</span>`);

            const dueBadge = isDue
              ? `<span class="badge" style="background: rgba(16, 185, 129, 0.18); color: #6ee7b7; font-size: 0.7rem;">⏰ Tekrar Zamanı Geldi</span>`
              : `<span class="badge" style="background: rgba(148, 163, 184, 0.15); color: #cbd5e1; font-size: 0.7rem;">⏳ ${daysLeft} gün sonra tekrar</span>`;

            const earlyPassBadge = (!isDue && (q.firstPassDone || q.earlyReviewDone))
              ? `<span class="badge" style="background: rgba(16, 185, 129, 0.16); color: #34d399; font-size: 0.7rem;">✓ İlk/Ara Tekrar Yapıldı</span>`
              : '';

            // ADIM 5: Toplam Yanlış Sayısı Rozeti
            const wrongBadgeLabel = isCrit
              ? `⚠️ ${totalWCount} Kez Yanlış - Kritik Soru`
              : (totalWCount >= 2 ? `❌ Toplam ${totalWCount} Kez Yanlış` : `❌ 1 Kez Yanlış`);

            return `
              <div class="card" style="${isCrit ? 'border: 1px solid rgba(239, 68, 68, 0.5); box-shadow: 0 0 14px rgba(239, 68, 68, 0.12);' : ''}">
                <!-- Üst Rozetler ve Mezun Et / Sil Butonları -->
                <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 6px; flex-wrap: wrap; margin-bottom: 10px;">
                  <div style="display: flex; gap: 6px; flex-wrap: wrap; align-items: center;">
                    <span class="badge" style="background: ${isCrit ? 'rgba(239, 68, 68, 0.28)' : 'rgba(239, 68, 68, 0.18)'}; color: #f87171; font-weight: 700;">
                      ${wrongBadgeLabel}
                    </span>
                    ${stageBadge}
                    ${dueBadge}
                    ${earlyPassBadge}
                  </div>
                  <div style="display: flex; gap: 6px; flex-wrap: wrap;">
                    ${!isDue && stg >= 2 ? `
                      <button class="btn btn-secondary btn-sm" onclick="app.forceAdvanceWrongItem('${q.id}')" title="Süreyi beklemeden bir üst aşamaya geçir" style="font-size: 0.74rem; padding: 4px 8px;">
                        ⏭️ Kademe Atlat
                      </button>
                    ` : ''}
                    <button class="btn btn-primary btn-sm" onclick="app.graduateWrongItem('${q.id}')" title="Bu soruyu tamamen öğrendim, Yanlış Defterinden mezun et" style="background: rgba(16, 185, 129, 0.2); color: #6ee7b7; border: 1px solid rgba(16, 185, 129, 0.4); font-size: 0.74rem; padding: 4px 8px;">
                      🎓 Öğrendim
                    </button>
                    <button class="btn btn-secondary btn-sm" onclick="app.removeWrongItem('${q.id}')" title="Yanlış Defterinden Kaldır" style="font-size: 0.74rem; padding: 4px 8px;">
                      🗑️ Sil
                    </button>
                  </div>
                </div>

                <!-- Soru Görseli ve Soru Kökü -->
                ${q.hasImage ? `<img src="${q.image}" style="max-width: 100%; max-height: 120px; object-fit: contain; margin-bottom: 8px; border-radius: 6px;">` : ''}
                <div style="font-size: 0.92rem; font-weight: 600; margin-bottom: 10px; white-space: pre-line; line-height: 1.5; color: #f1f5f9;">${q.questionText || q.question}</div>

                <!-- ADIM 2: Kullanıcının Son Yanlış Cevabı ve Doğru Cevap Özeti -->
                <div id="wrong-ans-summary-${q.id}" style="display: flex; flex-direction: column; gap: 6px; padding: 10px 12px; border-radius: 8px; background: rgba(15, 23, 42, 0.65); border: 1px solid rgba(148, 163, 184, 0.14); margin-bottom: 10px;">
                  ${userAnsText ? `
                    <div style="font-size: 0.81rem; color: #fca5a5; line-height: 1.4;">
                      <strong style="color: #f87171;">❌ Senin Son Cevabın:</strong> ${userAnsText}
                    </div>
                  ` : ''}
                  <div style="font-size: 0.82rem; color: #6ee7b7; line-height: 1.4;">
                    <strong style="color: #34d399;">✅ Doğru Cevap:</strong> ${correctText}
                  </div>
                </div>

                <!-- ADIM 2: Kart Üzerinde Tek Soru Pratik Alanı -->
                <div id="wrong-practice-${q.id}" style="display: none; margin-bottom: 10px; padding: 12px; border-radius: 10px; background: rgba(30, 41, 59, 0.75); border: 1px solid rgba(99, 102, 241, 0.35);">
                  <div style="font-size: 0.78rem; font-weight: 700; color: #a5b4fc; margin-bottom: 8px;">
                    ⚡ Doğru şıkkı seçerek kendinizi hemen deneyin (Doğru bilirseniz SRS aşaması ilerler):
                  </div>
                  <div style="display: flex; flex-direction: column; gap: 6px;">
                    ${options.map(opt => `
                      <div id="wrong-prac-opt-${q.id}-${opt.key}" onclick="app.answerWrongCardInline('${q.id}', '${opt.key}')" style="cursor: pointer; padding: 8px 10px; border-radius: 8px; background: rgba(15, 23, 42, 0.8); border: 1px solid rgba(148, 163, 184, 0.25); font-size: 0.83rem; color: #e2e8f0; transition: all 0.15s;">
                        <strong style="color: #38bdf8; margin-right: 6px;">${opt.key})</strong> ${opt.text}
                      </div>
                    `).join('')}
                  </div>
                  <div id="wrong-prac-feedback-${q.id}" style="display: none;"></div>
                </div>

                <!-- ADIM 2: Açılır Şıklar ve Pedagojik Çözüm Akordeonu (Mobilde performans için tıklandığında yüklenir) -->
                <div id="wrong-detail-${q.id}" style="display: none; margin-bottom: 10px; padding: 12px; border-radius: 10px; background: rgba(15, 23, 42, 0.85); border: 1px solid rgba(56, 189, 248, 0.25);"></div>

                <!-- Kart Alt Aksiyon Çubuğu -->
                <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px; margin-top: 8px; padding-top: 8px; border-top: 1px solid rgba(255,255,255,0.06);">
                  <div style="display: flex; gap: 6px; flex-wrap: wrap;">
                    <button id="btn-wrong-detail-${q.id}" class="btn btn-secondary btn-sm" onclick="app.toggleWrongCardDetail('${q.id}')" style="font-size: 0.76rem; padding: 5px 10px;">
                      📖 Şıkları ve Çözümü Gör
                    </button>
                    <button id="btn-wrong-practice-${q.id}" class="btn btn-primary btn-sm" onclick="app.toggleWrongCardPractice('${q.id}')" style="background: rgba(99, 102, 241, 0.22); color: #a5b4fc; border: 1px solid rgba(99, 102, 241, 0.45); font-size: 0.76rem; padding: 5px 10px;">
                      ⚡ Tek Soru Pratik Yap
                    </button>
                  </div>
                  <span style="font-size: 0.75rem; color: var(--text-secondary); font-weight: 600;">📚 ${this.getWrongItemTopicLabel(q)}</span>
                </div>
              </div>
            `;
          }).join('')}
        </div>
        ${remainingCount > 0 ? `
          <div style="text-align: center; margin-top: 18px;">
            <button class="btn btn-primary" onclick="app.loadMoreWrongPool()" style="padding: 12px 24px; font-weight: 700; background: linear-gradient(135deg, #3b82f6, #6366f1); border: none;">
              ⬇️ Daha Fazla Göster (Kalan ${remainingCount} Soru)
            </button>
          </div>
        ` : ''}
      `}
    `;
  }

  removeWrongItem(id) {
    window.storageService.removeFromWrongPool(id);
    this.renderWrongPoolList();
    this.renderDashboard();
    this.showToast('Soru yanlış havuzundan kaldırıldı.', 'info');
  }

  clearWrongPool() {
    if (confirm('Tüm yanlış havuzunu sıfırlamak istediğinize emin misiniz?')) {
      if (window.storageService && typeof window.storageService.clearWrongPool === 'function') {
        window.storageService.clearWrongPool();
      } else {
        localStorage.setItem(window.storageService.KEYS.WRONG_POOL, JSON.stringify([]));
        if (window.storageService) window.storageService.syncCloudImmediate();
      }
      this.renderWrongPoolList();
      this.renderDashboard();
      this.showToast('Yanlış havuzu temizlendi.', 'success');
    }
  }

  // --- YILDIZLI SORULAR (FAVORITES) ---
  renderFavoritesList() {
    const listEl = document.getElementById('favorites-list');
    if (!listEl) return;

    const favs = window.storageService.getFavorites();
    if (favs.length === 0) {
      listEl.innerHTML = `
        <div class="card" style="text-align: center; color: var(--text-secondary); padding: 30px;">
          Henüz yıldızlı soru eklemediniz. Soru çözerken ⭐ simgesine basarak ekleyebilirsiniz.
        </div>
      `;
      return;
    }

    listEl.innerHTML = `
      <div class="grid-cards">
        ${favs.map(q => `
          <div class="card">
            <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 8px;">
              <span class="badge" style="background: rgba(245, 158, 11, 0.2); color: #fbbf24;">⭐ Yıldızlı</span>
              <button class="btn btn-secondary btn-sm" onclick="app.removeFavoriteItem('${q.id}')">Kaldır</button>
            </div>
            ${q.hasImage ? `<img src="${q.image}" style="max-width: 100%; max-height: 120px; object-fit: contain; margin-bottom: 8px; border-radius: 6px;">` : ''}
            <div style="font-size: 0.9rem; font-weight: 600; margin-bottom: 8px;">${q.questionText || q.question}</div>
            <div style="font-size: 0.8rem; color: #34d399;">Doğru Cevap: ${q.correctAnswer}</div>
          </div>
        `).join('')}
      </div>
    `;
  }

  removeFavoriteItem(id) {
    const q = { id: id };
    window.storageService.toggleFavorite(q);
    this.renderFavoritesList();
    this.renderDashboard();
  }

  // --- BAŞARI ANALİZİ (STATS) ---
  getCourseCategoryName(h) {
    const t = ((h.title || '') + ' ' + (h.topicId || '')).toLowerCase();
    if (t.includes('deneme') || (h.totalQuestions >= 80 && !t.includes('ekys_'))) return '🎯 EKYS Deneme Sınavları';
    if (t.includes('maarif')) return '🌟 Türkiye Yüzyılı Maarif Modeli';
    if (t.includes('mevzuat') || t.includes('kanun') || t.includes('anayasa') || t.includes('cbk') || t.includes('657') || t.includes('1739') || t.includes('222') || t.includes('5018') || t.includes('4483') || t.includes('4688') || t.includes('5442') || t.includes('3071')) return '⚖️ Mevzuat (Kanun & CBK)';
    if (t.includes('tarih') || t.includes('inkılap') || t.includes('inkilap') || t.includes('atatürk') || t.includes('nutuk') || t.includes('amasya') || t.includes('erzurum') || t.includes('sivas') || t.includes('lozan')) return '⚔️ Tarih & Atatürkçülük';
    if (t.includes('egitim') || t.includes('eğitim') || t.includes('yönetim') || t.includes('yonetim') || t.includes('denetim') || t.includes('liderlik') || t.includes('değerler') || t.includes('degerler') || t.includes('etik')) return '🎓 Eğitim Bilimleri & Yönetimi';
    if (t.includes('cogr') || t.includes('coğrafya') || t.includes('yurttas') || t.includes('yurttaş') || t.includes('guncel') || t.includes('güncel') || t.includes('kültür') || t.includes('kultur')) return '🌍 Genel Kültür (Coğrafya & Güncel)';
    if (t.includes('çıkmış') || t.includes('cikmis') || t.includes('ekys_')) return '📜 MEB EKYS Çıkmış Sınavlar';
    return h.title || 'Genel Test';
  }

  async manualCloudSync() {
    if (!window.firebaseService) {
      this.showToast('Bulut servisi bağlı değil.', 'error');
      return;
    }
    this.showToast('Buluttan en son veriler çekiliyor...', 'info');
    try {
      const found = await window.firebaseService.syncAllDataFromCloud();
      this.renderStatsView();
      this.renderDashboard();
      this.renderWrongPoolList();
      this.renderFavoritesList();
      if (found) {
        this.showToast('Buluttan en son çözülen testleriniz başarıyla çekildi ve işlendi! ✅', 'success');
      } else {
        this.showToast('Bulut senkronizasyonu tamamlandı. Eğer mobil veriniz henüz gelmediyse "📲 Cihazlar Arası Hızlı Aktar" butonu ile anında aktarabilirsiniz.', 'info');
      }
    } catch (err) {
      this.showToast('Senkronizasyon tamamlandı. Dilerseniz "📲 Cihazlar Arası Hızlı Aktar" ile kodu doğrudan yapıştırabilirsiniz.', 'info');
    }
  }

  openDataSyncModal() {
    const modal = document.getElementById('modal-data-sync');
    if (modal) modal.style.display = 'flex';
  }

  closeDataSyncModal(e = null) {
    if (e && e.target && e.target.classList && !e.target.classList.contains('modal') && !e.target.classList.contains('modal-close')) {
      return;
    }
    const modal = document.getElementById('modal-data-sync');
    if (modal) modal.style.display = 'none';
  }

  copySyncCode() {
    const data = window.storageService.exportAllData();
    const str = btoa(unescape(encodeURIComponent(JSON.stringify(data))));
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(str).then(() => {
        this.showToast('Veri aktarım kodu panoya kopyalandı! Diğer cihazda yapıştırabilirsiniz. 📋', 'success');
      }).catch(() => {
        prompt('Veri aktarım kodunuzu kopyalayın:', str);
      });
    } else {
      prompt('Veri aktarım kodunuzu kopyalayın:', str);
    }
  }

  importSyncCode() {
    const input = document.getElementById('sync-code-input');
    if (!input || !input.value.trim()) {
      this.showToast('Lütfen geçerli bir veri kodu yapıştırın.', 'error');
      return;
    }
    try {
      const decoded = decodeURIComponent(escape(atob(input.value.trim())));
      const data = JSON.parse(decoded);
      window.storageService.importAllData(data);
      this.renderStatsView();
      this.renderDashboard();
      this.renderWrongPoolList();
      this.renderFavoritesList();
      this.closeDataSyncModal();
      this.showToast('Veriler başarıyla aktarıldı! Başarı analizi güncellendi. 🎉', 'success');
      if (window.firebaseService) {
        window.firebaseService.syncAllDataToCloud();
      }
    } catch (e) {
      this.showToast('Geçersiz veri kodu! Lütfen kontrol edin.', 'error');
    }
  }

  isScoreApplicable(item) {
    if (!item) return false;
    if (item.isDeneme || item.isCikmis || item.isScored) return true;
    const title = ((item.title || item.name || '') + ' ' + (item.topicId || '')).toLowerCase();
    return title.includes('deneme') || title.includes('çıkmış') || title.includes('cikmis') || title.includes('ekys_') || (item.totalQuestions >= 80);
  }

  renderStatsView() {
    const history = window.storageService.getQuizHistory();
    const allQuestions = window.storageService.getQuestions();

    // 1. Genel İstatistikler
    // Günlük Sayaç: Bugün çözülen tüm soruların toplamı (işaretlenen doğru + yanlış sorular)
    const todayStr = new Date().toDateString();
    let todaySolved = 0;

    history.forEach(h => {
      const qCount = ((h.correctCount || 0) + (h.wrongCount || 0)) || h.totalQuestions || 0;
      if (h.date && new Date(h.date).toDateString() === todayStr) {
        todaySolved += qCount;
      }
    });

    const dailyTarget = window.storageService.getDailyTarget();
    const dailyPct = Math.min(100, Math.round((todaySolved / dailyTarget) * 100));
    const dailyCountEl = document.getElementById('stats-daily-count');
    const dailyBarEl = document.getElementById('stats-daily-bar');
    if (dailyCountEl) dailyCountEl.textContent = `${todaySolved} / ${dailyTarget} Soru`;
    if (dailyBarEl) dailyBarEl.style.width = `${dailyPct}%`;

    const settingInput = document.getElementById('setting-daily-target-input');
    if (settingInput && document.activeElement !== settingInput) settingInput.value = dailyTarget;

    // 2. Her Test Hub Kartı İçin İstatistikleri Merkezi Motordan Al
    const metrics = this.getOverallPerformanceMetrics();
    const { 
      totalAllTests, 
      distinctSolvedAllTests, 
      totalQuestionsAnswered, 
      totalCorrectAnswers, 
      totalWrongAnswers, 
      answeredTotal, 
      overallAccuracy, 
      cardsData, 
      totalPoolCount, 
      testHubCards 
    } = metrics;

    const overallAccEl = document.getElementById('stats-overall-accuracy');
    const accBarEl = document.getElementById('stats-accuracy-bar');
    const accBadgeEl = document.getElementById('stats-accuracy-badge');
    if (overallAccEl) overallAccEl.textContent = `%${overallAccuracy}`;
    if (accBarEl) accBarEl.style.width = `${overallAccuracy}%`;
    if (accBadgeEl) accBadgeEl.textContent = `${totalQuestionsAnswered.toLocaleString('tr-TR')} Çözülen Soru / ${totalCorrectAnswers} D / ${totalWrongAnswers} Y`;

    // 3. Üst 2 Ana İlerleme Kartı Verileri (Çözülen Soru Sayısı, Toplam Test Çözümü)
    const farkliPct = totalPoolCount > 0 ? Math.min(100, Math.round((totalQuestionsAnswered / totalPoolCount) * 100)) : 0;
    const farkliRemain = Math.max(0, totalPoolCount - totalQuestionsAnswered);
    const farkliOffset = (163.36 * (1 - farkliPct / 100)).toFixed(1);

    const farkliCountEl = document.getElementById('stats-farkli-count');
    const farkliBarEl = document.getElementById('stats-farkli-bar');
    const farkliBadgeEl = document.getElementById('stats-farkli-badge');
    const farkliCircleEl = document.getElementById('stats-farkli-circle');
    const farkliCirclePctEl = document.getElementById('stats-farkli-circle-pct');
    const farkliRemainEl = document.getElementById('stats-farkli-remain');

    if (farkliCountEl) farkliCountEl.textContent = `${totalQuestionsAnswered.toLocaleString('tr-TR')} / ${totalPoolCount.toLocaleString('tr-TR')} Soru`;
    if (farkliBarEl) farkliBarEl.style.width = `${farkliPct}%`;
    if (farkliBadgeEl) farkliBadgeEl.textContent = `%${farkliPct} Tamamlandı`;
    if (farkliCircleEl) farkliCircleEl.style.strokeDashoffset = farkliOffset;
    if (farkliCirclePctEl) farkliCirclePctEl.textContent = `%${farkliPct}`;
    if (farkliRemainEl) farkliRemainEl.textContent = `${farkliRemain.toLocaleString('tr-TR')} soru kaldı`;

    // Eski sayaçlar için geriye dönük uyumluluk
    const totalSolvedCountEl = document.getElementById('stats-total-solved-count');
    const totalSolvedBarEl = document.getElementById('stats-total-solved-bar');
    const totalPoolBadgeEl = document.getElementById('stats-total-pool-badge');
    if (totalSolvedCountEl) totalSolvedCountEl.textContent = `${totalQuestionsAnswered} / ${totalPoolCount} Soru`;
    if (totalSolvedBarEl) totalSolvedBarEl.style.width = `${farkliPct}%`;
    if (totalPoolBadgeEl) totalPoolBadgeEl.textContent = `%${farkliPct} Tamamlandı`;

    const testPct = totalAllTests > 0 ? Math.min(100, Math.round((distinctSolvedAllTests / totalAllTests) * 100)) : 0;
    const testRemain = Math.max(0, totalAllTests - distinctSolvedAllTests);
    const testOffset = (163.36 * (1 - testPct / 100)).toFixed(1);

    const testCountEl = document.getElementById('stats-test-count');
    const testBarEl = document.getElementById('stats-test-bar');
    const testBadgeEl = document.getElementById('stats-test-badge');
    const testCircleEl = document.getElementById('stats-test-circle');
    const testCirclePctEl = document.getElementById('stats-test-circle-pct');
    const testRemainEl = document.getElementById('stats-test-remain');

    if (testCountEl) testCountEl.textContent = `${distinctSolvedAllTests} / ${totalAllTests} Test`;
    if (testBarEl) testBarEl.style.width = `${testPct}%`;
    if (testBadgeEl) testBadgeEl.textContent = `%${testPct} Tamamlandı`;
    if (testCircleEl) testCircleEl.style.strokeDashoffset = testOffset;
    if (testCirclePctEl) testCirclePctEl.textContent = `%${testPct}`;
    if (testRemainEl) testRemainEl.textContent = `${testRemain} test kaldı`;

    // 4. Her Test Hub Kartı İçin HTML Üret
    const cardsGridEl = document.getElementById('stats-cards-grid');
    if (cardsGridEl) {
      cardsGridEl.innerHTML = cardsData.map(({ card, totalPool, totalTests, distinctSolvedTests, solvedCount, testSolveRate, solveRate }) => {
        const theme = card.theme || {
          color: '#6366f1',
          gradStart: '#818cf8',
          gradEnd: '#4f46e5',
          bg: 'linear-gradient(145deg, rgba(99, 102, 241, 0.1) 0%, rgba(30, 41, 59, 0.8) 100%)',
          border: 'rgba(99, 102, 241, 0.35)',
          badgeBg: 'rgba(99, 102, 241, 0.2)',
          badgeColor: '#a5b4fc',
          glow: 'rgba(99, 102, 241, 0.4)'
        };

        const circ = 150.8;
        const diffOffset = (circ * (1 - solveRate / 100)).toFixed(1);
        const testOffset = (circ * (1 - testSolveRate / 100)).toFixed(1);

        return `
          <div class="card" style="border: 1px solid ${theme.border}; background: ${theme.bg}; display: flex; flex-direction: column; justify-content: space-between; border-radius: 14px; transition: all 0.25s ease; box-shadow: 0 4px 18px rgba(0,0,0,0.25);" onmouseover="this.style.transform='translateY(-3px)'; this.style.borderColor='${theme.color}'; this.style.boxShadow='0 8px 25px ${theme.glow}'" onmouseout="this.style.transform='none'; this.style.borderColor='${theme.border}'; this.style.boxShadow='0 4px 18px rgba(0,0,0,0.25)'">
            <div>
              <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 10px;">
                <div style="font-size: 30px; filter: drop-shadow(0 2px 6px ${theme.glow});">${card.icon}</div>
                <span class="badge" style="background: ${theme.badgeBg}; color: ${theme.badgeColor}; border: 1px solid ${theme.border}; font-size: 0.72rem; font-weight: 700; padding: 4px 8px; border-radius: 6px;">${card.badge}</span>
              </div>
              <h3 style="font-size: 1.05rem; font-weight: 700; margin-bottom: 4px; color: #ffffff;">${card.title}</h3>
              <p style="font-size: 0.8rem; color: var(--text-secondary); margin-bottom: 12px; line-height: 1.4;">${card.subTitle}</p>

              <!-- 2'li İstatistik Gösterge Çemberleri (Çözülen Soru, Test Çözümü) -->
              <div style="background: rgba(15, 23, 42, 0.75); padding: 12px 10px; border-radius: 12px; border: 1px solid rgba(255,255,255,0.06); margin-bottom: 14px; display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px; text-align: center;">
                
                <!-- 1. Çember: Çözülen Soru -->
                <div style="display: flex; flex-direction: column; align-items: center;">
                  <div style="position: relative; width: 62px; height: 62px; display: flex; align-items: center; justify-content: center; margin-bottom: 6px;">
                    <svg width="62" height="62" viewBox="0 0 58 58" style="transform: rotate(-90deg); filter: drop-shadow(0 0 3px rgba(6, 182, 212, 0.45));">
                      <defs>
                        <linearGradient id="ring-grad-diff-${card.id}" x1="0%" y1="0%" x2="100%" y2="100%">
                          <stop offset="0%" stop-color="#06b6d4" />
                          <stop offset="100%" stop-color="#22d3ee" />
                        </linearGradient>
                      </defs>
                      <circle cx="29" cy="29" r="24" stroke="rgba(255,255,255,0.08)" stroke-width="4" fill="none" />
                      <circle cx="29" cy="29" r="24" 
                        stroke="url(#ring-grad-diff-${card.id})" 
                        stroke-width="4" 
                        stroke-linecap="round" 
                        fill="none" 
                        stroke-dasharray="150.8" 
                        stroke-dashoffset="${diffOffset}" 
                        style="transition: stroke-dashoffset 0.8s cubic-bezier(0.4, 0, 0.2, 1);"
                      />
                    </svg>
                    <div style="position: absolute; display: flex; align-items: center; justify-content: center; pointer-events: none;">
                      <span style="font-size: 0.88rem; font-weight: 800; color: #ffffff; line-height: 1;">%${solveRate}</span>
                    </div>
                  </div>
                  <div style="font-size: 0.74rem; font-weight: 700; color: #67e8f9; margin-bottom: 2px;">📌 Çözülen Soru</div>
                  <div style="font-size: 0.7rem; font-weight: 700; color: #cbd5e1;">${solvedCount} / ${totalPool}</div>
                </div>

                <!-- 2. Çember: Test Çözümü -->
                <div style="display: flex; flex-direction: column; align-items: center;">
                  <div style="position: relative; width: 62px; height: 62px; display: flex; align-items: center; justify-content: center; margin-bottom: 6px;">
                    <svg width="62" height="62" viewBox="0 0 58 58" style="transform: rotate(-90deg); filter: drop-shadow(0 0 3px rgba(99, 102, 241, 0.45));">
                      <defs>
                        <linearGradient id="ring-grad-test-${card.id}" x1="0%" y1="0%" x2="100%" y2="100%">
                          <stop offset="0%" stop-color="#6366f1" />
                          <stop offset="100%" stop-color="#818cf8" />
                        </linearGradient>
                      </defs>
                      <circle cx="29" cy="29" r="24" stroke="rgba(255,255,255,0.08)" stroke-width="4" fill="none" />
                      <circle cx="29" cy="29" r="24" 
                        stroke="url(#ring-grad-test-${card.id})" 
                        stroke-width="4" 
                        stroke-linecap="round" 
                        fill="none" 
                        stroke-dasharray="150.8" 
                        stroke-dashoffset="${testOffset}" 
                        style="transition: stroke-dashoffset 0.8s cubic-bezier(0.4, 0, 0.2, 1);"
                      />
                    </svg>
                    <div style="position: absolute; display: flex; align-items: center; justify-content: center; pointer-events: none;">
                      <span style="font-size: 0.88rem; font-weight: 800; color: #ffffff; line-height: 1;">%${testSolveRate}</span>
                    </div>
                  </div>
                  <div style="font-size: 0.74rem; font-weight: 700; color: #a5b4fc; margin-bottom: 2px;">📋 Test Çözümü</div>
                  <div style="font-size: 0.7rem; font-weight: 700; color: #cbd5e1;">${distinctSolvedTests} / ${totalTests}</div>
                </div>

              </div>
            </div>

            <button class="btn btn-block btn-sm" onclick="app.openSubTopicModal('${card.id}')" style="margin-top: 4px; font-weight: 700; font-size: 0.82rem; border: 1px solid ${theme.border}; background: rgba(255, 255, 255, 0.05); color: #ffffff; border-radius: 8px; padding: 7px 12px; transition: all 0.2s;" onmouseover="this.style.background='${theme.gradStart}'; this.style.color='#0f172a'; this.style.borderColor='transparent'" onmouseout="this.style.background='rgba(255,255,255,0.05)'; this.style.color='#ffffff'; this.style.borderColor='${theme.border}'">
              <span>📝</span> Bu Dersin Testlerini Çöz
            </button>
          </div>
        `;
      }).join('');
    }

    // 4.5. 95+ Puan Hedef Barometresi & Zayıf Konu Radarı (4. Adım)
    this.renderWeakTopicsAndTargetRadar(history, metrics);

    // 5. Çözülen Tüm Sınavlar Geçmiş Tablosu ve Tarih Filtresi
    this.renderStatsHistorySection(history);

    // 6. Grafikleri Çiz (Çubuk, Pasta, Çizgi)
    try {
      this.renderStatsCharts(history, allQuestions, dailyTarget, testHubCards, totalQuestionsAnswered, totalPoolCount);
    } catch (err) {
      console.warn('Grafik oluşturma hatası:', err);
    }
  }

  renderWeakTopicsAndTargetRadar(history, metrics) {
    const container = document.getElementById('stats-weak-radar-container');
    if (!container) return;

    const wrongPool = window.storageService ? window.storageService.getWrongPool() : [];
    const overallAcc = metrics && typeof metrics.overallAccuracy === 'number' ? metrics.overallAccuracy : 0;
    const estCorrect80 = Math.round((overallAcc / 100) * 80);
    const estScore100 = (estCorrect80 * 1.25).toFixed(2);
    const diffTo76 = Math.max(0, 76 - estCorrect80);

    // En çok yanlış yapılan konuları hem sınav geçmişinden hem yanlış defterinden hesapla
    const topicStats = new Map();
    (history || []).forEach(h => {
      if (!h || h.topicId === 'wrong-pool') return;
      const name = h.title || h.topicId || 'Genel Test';
      const cur = topicStats.get(name) || { name, correct: 0, wrong: 0, total: 0 };
      cur.correct += Number(h.correctCount) || 0;
      cur.wrong += Number(h.wrongCount) || 0;
      cur.total += (Number(h.correctCount) || 0) + (Number(h.wrongCount) || 0);
      topicStats.set(name, cur);
    });

    wrongPool.forEach(q => {
      const name = q.testTitle || q.topicName || q.category || 'Diğer Konular';
      if (!topicStats.has(name)) {
        topicStats.set(name, { name, correct: 0, wrong: Number(q.wrongCount) || 1, total: Number(q.wrongCount) || 1 });
      }
    });

    const weakTopics = Array.from(topicStats.values())
      .filter(t => t.wrong > 0)
      .map(t => ({
        ...t,
        accuracy: t.total > 0 ? Math.round((t.correct / t.total) * 100) : 0
      }))
      .sort((a, b) => b.wrong - a.wrong || a.accuracy - b.accuracy)
      .slice(0, 5);

    const statusColor = estCorrect80 >= 76 ? '#10b981' : (estCorrect80 >= 68 ? '#f59e0b' : '#f87171');
    const statusText = estCorrect80 >= 76
      ? '🏆 95+ Puan (76/80 Doğru) Hedef Bandındasınız! Formunuzu koruyun.'
      : `🎯 95+ Puan (76/80 Doğru) hedefine ulaşmak için 80 soruluk sınavda +${diffTo76} doğru daha gerekiyor.`;

    container.innerHTML = `
      <div class="card" style="border: 1px solid rgba(245, 158, 11, 0.35); background: linear-gradient(145deg, rgba(30, 41, 59, 0.92), rgba(15, 23, 42, 0.96));">
        <div style="display: flex; justify-content: space-between; align-items: flex-start; flex-wrap: wrap; gap: 14px; margin-bottom: 16px; padding-bottom: 14px; border-bottom: 1px solid rgba(255,255,255,0.08);">
          <div>
            <h3 style="font-size: 1.1rem; font-weight: 800; color: #f8fafc; margin: 0 0 4px 0; display: flex; align-items: center; gap: 8px;">
              <span>🎯</span> 95+ Puan Hedef Barometresi &amp; Zayıf Konu Radarı
            </h3>
            <p style="font-size: 0.82rem; color: #cbd5e1; margin: 0;">${statusText}</p>
          </div>
          <div style="display: flex; gap: 12px; align-items: center; background: rgba(15, 23, 42, 0.75); padding: 8px 14px; border-radius: 10px; border: 1px solid rgba(255,255,255,0.08);">
            <div style="text-align: center;">
              <div style="font-size: 0.7rem; color: #94a3b8; font-weight: 700;">80 Soruluk Simülasyon</div>
              <div style="font-size: 1.15rem; font-weight: 800; color: ${statusColor};">${estCorrect80} / 80 Doğru</div>
            </div>
            <div style="width: 1px; height: 28px; background: rgba(255,255,255,0.1);"></div>
            <div style="text-align: center;">
              <div style="font-size: 0.7rem; color: #94a3b8; font-weight: 700;">Tahmini EKYS Puanı</div>
              <div style="font-size: 1.15rem; font-weight: 800; color: #fbbf24;">${estScore100} Puan</div>
            </div>
          </div>
        </div>

        <div>
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; flex-wrap: wrap; gap: 8px;">
            <div style="font-size: 0.9rem; font-weight: 700; color: #fca5a5;">
              🔍 En Çok Yanlış Yapılan / Öncelikli Tekrar Edilmesi Gereken 5 Alan
            </div>
            ${wrongPool.length > 0 ? `
              <button class="btn btn-danger btn-sm" onclick="app.navigateTo('wrong-pool')" style="font-size: 0.78rem; font-weight: 700;">
                🔁 Yanlış Defterine Git (${wrongPool.length} Soru)
              </button>
            ` : ''}
          </div>

          ${weakTopics.length === 0 ? `
            <div style="padding: 14px; border-radius: 10px; background: rgba(16, 185, 129, 0.08); border: 1px solid rgba(16, 185, 129, 0.25); color: #6ee7b7; font-size: 0.85rem;">
              🎉 Şu an yanlış yapılan zayıf bir konu tespit edilmedi. Test çözdükçe bu radar otomatik güncellenir.
            </div>
          ` : `
            <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 10px;">
              ${weakTopics.map((wt, i) => `
                <div style="padding: 10px 12px; border-radius: 10px; background: rgba(15, 23, 42, 0.7); border: 1px solid rgba(239, 68, 68, 0.25); display: flex; flex-direction: column; justify-content: space-between;">
                  <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 6px; margin-bottom: 6px;">
                    <span style="font-size: 0.82rem; font-weight: 700; color: #f1f5f9;">${i + 1}. ${wt.name}</span>
                    <span class="badge" style="background: rgba(239, 68, 68, 0.2); color: #f87171; font-size: 0.7rem; white-space: nowrap;">❌ ${wt.wrong} Yanlış</span>
                  </div>
                  <div style="display: flex; justify-content: space-between; align-items: center; font-size: 0.75rem; color: #94a3b8;">
                    <span>Doğru: <strong style="color: #34d399;">${wt.correct}</strong></span>
                    <span>Başarı: <strong style="color: #fbbf24;">%${wt.accuracy}</strong></span>
                  </div>
                </div>
              `).join('')}
            </div>
          `}
        </div>
      </div>
    `;
  }

  getCardTotalPool(cardId) {
    const dataMap = this.getSubTopicData();
    const group = dataMap[cardId];
    if (!group || !Array.isArray(group.items) || group.items.length === 0) {
      if (cardId === 'cikmis') return 640;
      if (cardId === 'denemeler') return 160;
      return 100;
    }

    // 1. targetSubtopic olan ana dallar (Örn: genel-kultur: Coğrafya 659 + Yurttaşlık 45 + Güncel 18 = 722)
    const subtopicItems = group.items.filter(it => !!it.targetSubtopic);
    if (subtopicItems.length > 0) {
      let sum = 0;
      subtopicItems.forEach(it => {
        const qList = this.getQuestionsForFilter(it.filterKey);
        sum += qList.length;
      });
      return sum;
    }

    // 2. Özel durumlar: cikmis ve denemeler
    if (cardId === 'cikmis') return 640;
    if (cardId === 'denemeler') return 160;

    // 3. Doğrudan alt testler (Karma test hariç tutularak tek tek testlerin toplam soru sayısı)
    let sum = 0;
    const nonKarmaItems = group.items.filter(it => 
      !it.id.endsWith('_tum') && 
      !it.filterKey.endsWith('_tum') && 
      !it.name.toLowerCase().includes('büyük karma') &&
      !it.name.toLowerCase().includes('deneme')
    );
    const targetItems = nonKarmaItems.length > 0 ? nonKarmaItems : group.items;
    
    targetItems.forEach(it => {
      const qList = this.getQuestionsForFilter(it.filterKey);
      sum += qList.length;
    });

    return sum > 0 ? sum : 100;
  }

  getTestHubCardsDefinition() {
    return [
      {
        id: 'genel-kultur',
        title: 'Genel Kültür',
        subTitle: 'Coğrafya, Yurttaşlık & Güncel Bilgiler',
        icon: '🌍',
        badge: '%20 (16 Soru)',
        theme: {
          color: '#06b6d4',
          gradStart: '#22d3ee',
          gradEnd: '#0284c7',
          bg: 'linear-gradient(145deg, rgba(6, 182, 212, 0.1) 0%, rgba(30, 41, 59, 0.8) 100%)',
          border: 'rgba(6, 182, 212, 0.35)',
          badgeBg: 'rgba(6, 182, 212, 0.2)',
          badgeColor: '#67e8f9',
          glow: 'rgba(6, 182, 212, 0.4)'
        },
        match: (item) => {
          const t = ((item.category || '') + ' ' + (item.title || '') + ' ' + (item.topicName || '') + ' ' + (item.topicId || '')).toLowerCase();
          if (t.includes('tarih') || t.includes('inkılap') || t.includes('inkilap')) return false;
          return t.includes('cogr') || t.includes('coğrafya') || t.includes('yurttas') || t.includes('yurttaş') || t.includes('guncel') || t.includes('güncel') || t.includes('genel kültür') || t.includes('genel kultur');
        }
      },
      {
        id: 'inkilap',
        title: 'Tarih, İnkılâp Tarihi & Atatürkçülük',
        subTitle: 'İlk Türk Dev., Selçuklu, Osmanlı, İnkılap',
        icon: '⚔️',
        badge: '%15 (12 Soru)',
        theme: {
          color: '#f43f5e',
          gradStart: '#fb7185',
          gradEnd: '#e11d48',
          bg: 'linear-gradient(145deg, rgba(244, 63, 94, 0.1) 0%, rgba(30, 41, 59, 0.8) 100%)',
          border: 'rgba(244, 63, 94, 0.35)',
          badgeBg: 'rgba(244, 63, 94, 0.2)',
          badgeColor: '#fda4af',
          glow: 'rgba(244, 63, 94, 0.4)'
        },
        match: (item) => {
          const t = ((item.category || '') + ' ' + (item.title || '') + ' ' + (item.topicName || '') + ' ' + (item.topicId || '')).toLowerCase();
          return t.includes('tarih') || t.includes('inkılap') || t.includes('inkilap') || t.includes('atatürk') || t.includes('ataturk') || t.includes('nutuk') || t.includes('amasya') || t.includes('erzurum') || t.includes('sivas') || t.includes('lozan');
        }
      },
      {
        id: 'egitim',
        title: 'Eğitim Bilimleri & Yönetimi',
        subTitle: 'Yönetim, Liderlik, Denetim, Değerler, Etik',
        icon: '🎓',
        badge: '%15 (12 Soru)',
        theme: {
          color: '#10b981',
          gradStart: '#34d399',
          gradEnd: '#059669',
          bg: 'linear-gradient(145deg, rgba(16, 185, 129, 0.1) 0%, rgba(30, 41, 59, 0.8) 100%)',
          border: 'rgba(16, 185, 129, 0.35)',
          badgeBg: 'rgba(16, 185, 129, 0.2)',
          badgeColor: '#6ee7b7',
          glow: 'rgba(16, 185, 129, 0.4)'
        },
        match: (item) => {
          const t = ((item.category || '') + ' ' + (item.title || '') + ' ' + (item.topicName || '') + ' ' + (item.topicId || '')).toLowerCase();
          if (t.includes('maarif') || t.includes('tymm')) return false;
          return t.includes('egitim') || t.includes('eğitim') || t.includes('yönetim') || t.includes('yonetim') || t.includes('denetim') || t.includes('liderlik') || t.includes('değerler') || t.includes('degerler') || t.includes('etik') || t.includes('ölçme') || t.includes('olcme');
        }
      },
      {
        id: 'maarif',
        title: 'Türkiye Yüzyılı Maarif Modeli',
        subTitle: 'Ortak Metin, Beceriler, Erdem-Değer-Eylem',
        icon: '🌟',
        badge: '%30 (24 Soru)',
        theme: {
          color: '#f59e0b',
          gradStart: '#fbbf24',
          gradEnd: '#d97706',
          bg: 'linear-gradient(145deg, rgba(245, 158, 11, 0.12) 0%, rgba(30, 41, 59, 0.8) 100%)',
          border: 'rgba(245, 158, 11, 0.4)',
          badgeBg: 'rgba(245, 158, 11, 0.25)',
          badgeColor: '#fde047',
          glow: 'rgba(245, 158, 11, 0.4)'
        },
        match: (item) => {
          const t = ((item.category || '') + ' ' + (item.title || '') + ' ' + (item.topicName || '') + ' ' + (item.topicId || '')).toLowerCase();
          return t.includes('maarif') || t.includes('tymm');
        }
      },
      {
        id: 'mevzuat',
        title: 'Mevzuat',
        subTitle: '1982 Anayasası, 657, 1739, 222, 5018...',
        icon: '⚖️',
        badge: '%20 (16 Soru)',
        theme: {
          color: '#6366f1',
          gradStart: '#818cf8',
          gradEnd: '#4f46e5',
          bg: 'linear-gradient(145deg, rgba(99, 102, 241, 0.1) 0%, rgba(30, 41, 59, 0.8) 100%)',
          border: 'rgba(99, 102, 241, 0.35)',
          badgeBg: 'rgba(99, 102, 241, 0.2)',
          badgeColor: '#a5b4fc',
          glow: 'rgba(99, 102, 241, 0.4)'
        },
        match: (item) => {
          const t = ((item.category || '') + ' ' + (item.title || '') + ' ' + (item.topicName || '') + ' ' + (item.topicId || '')).toLowerCase();
          return t.includes('mevzuat') || t.includes('kanun') || t.includes('anayasa') || t.includes('cbk') || t.includes('657') || t.includes('1739') || t.includes('222') || t.includes('5018') || t.includes('4483') || t.includes('4688') || t.includes('5442') || t.includes('3071');
        }
      },
      {
        id: 'cikmis',
        title: 'Çıkmış Sınav Soruları',
        subTitle: '2019 – 2026 Resmî MEB EKYS Arşivi',
        icon: '📜',
        badge: '8 Yıllık Arşiv',
        theme: {
          color: '#a855f7',
          gradStart: '#c084fc',
          gradEnd: '#9333ea',
          bg: 'linear-gradient(145deg, rgba(168, 85, 247, 0.12) 0%, rgba(30, 41, 59, 0.8) 100%)',
          border: 'rgba(168, 85, 247, 0.4)',
          badgeBg: 'rgba(168, 85, 247, 0.25)',
          badgeColor: '#e9d5ff',
          glow: 'rgba(168, 85, 247, 0.4)'
        },
        match: (item) => {
          const t = ((item.category || '') + ' ' + (item.title || '') + ' ' + (item.topicName || '') + ' ' + (item.topicId || '')).toLowerCase();
          return t.includes('çıkmış') || t.includes('cikmis') || t.includes('ekys_') || t.includes('2019') || t.includes('2020') || t.includes('2021') || t.includes('2022') || t.includes('2023') || t.includes('2024') || t.includes('2025') || t.includes('2026');
        }
      },
      {
        id: 'denemeler',
        title: 'EKYS Deneme Testleri',
        subTitle: '80 Soruluk Resmî Format Genel Denemeler',
        icon: '🎯',
        badge: '100 Tam Puan',
        theme: {
          color: '#f97316',
          gradStart: '#fb923c',
          gradEnd: '#ea580c',
          bg: 'linear-gradient(145deg, rgba(249, 115, 22, 0.12) 0%, rgba(30, 41, 59, 0.8) 100%)',
          border: 'rgba(249, 115, 22, 0.4)',
          badgeBg: 'rgba(249, 115, 22, 0.25)',
          badgeColor: '#fed7aa',
          glow: 'rgba(249, 115, 22, 0.4)'
        },
        match: (item) => {
          const t = ((item.category || '') + ' ' + (item.title || '') + ' ' + (item.topicName || '') + ' ' + (item.topicId || '')).toLowerCase();
          return t.includes('deneme');
        }
      }
    ];
  }

  changeStatsTrendSubject(subject) {
    this.statsTrendSubjectFilter = subject || 'all';
    
    const history = window.storageService.getQuizHistory();
    const allQuestions = window.storageService.getQuestions();
    const dailyTarget = window.storageService.getDailyTarget();
    
    const metrics = this.getOverallPerformanceMetrics();
    this.renderStatsCharts(history, allQuestions, dailyTarget, metrics.testHubCards, metrics.totalQuestionsAnswered, metrics.totalPoolCount);
  }

  changeStatsTrendOffset(delta) {
    this.statsTrendOffset = (this.statsTrendOffset || 0) + delta;
    if (this.statsTrendOffset > 0) this.statsTrendOffset = 0;
    
    const history = window.storageService.getQuizHistory();
    const allQuestions = window.storageService.getQuestions();
    const dailyTarget = window.storageService.getDailyTarget();
    
    const metrics = this.getOverallPerformanceMetrics();
    this.renderStatsCharts(history, allQuestions, dailyTarget, metrics.testHubCards, metrics.totalQuestionsAnswered, metrics.totalPoolCount);
  }

  renderStatsCharts(history, allQuestions, dailyTarget, testHubCards, totalQuestionsAnswered = 0, totalPoolCount = 1965) {
    if (typeof Chart === 'undefined') return;

    // --- 1. ÇUBUK GRAFİK (BAR CHART): Son 7 Günlük Çözülen Soru vs Günlük Hedef ---
    const dailyCanvas = document.getElementById('chart-daily-target');
    if (dailyCanvas) {
      if (this.dailyChartInstance) {
        this.dailyChartInstance.destroy();
      }

      const dayLabels = [];
      const dayData = [];
      const targetData = [];

      for (let i = 6; i >= 0; i--) {
        const d = new Date();
        d.setDate(d.getDate() - i);
        const dateStr = d.toDateString();
        const label = i === 0 ? 'Bugün' : d.toLocaleDateString('tr-TR', { weekday: 'short', day: 'numeric', month: 'short' });
        
        let count = 0;
        history.forEach(h => {
          if (h.date && new Date(h.date).toDateString() === dateStr) {
            count += (h.totalQuestions || (h.correctCount + h.wrongCount + (h.emptyCount || 0)) || 0);
          }
        });

        dayLabels.push(label);
        dayData.push(count);
        targetData.push(dailyTarget);
      }

      const ctx = dailyCanvas.getContext('2d');
      this.dailyChartInstance = new Chart(ctx, {
        type: 'bar',
        data: {
          labels: dayLabels,
          datasets: [
            {
              label: 'Çözülen Soru',
              data: dayData,
              backgroundColor: dayData.map(v => v >= dailyTarget ? 'rgba(16, 185, 129, 0.85)' : 'rgba(99, 102, 241, 0.85)'),
              borderRadius: 6,
              borderSkipped: false,
              barPercentage: 0.6
            },
            {
              label: 'Günlük Hedef',
              data: targetData,
              type: 'line',
              borderColor: '#f59e0b',
              borderDash: [5, 5],
              borderWidth: 2,
              pointRadius: 0,
              fill: false
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: {
              display: true,
              labels: { color: '#94a3b8', font: { size: 11 } }
            },
            tooltip: {
              backgroundColor: '#1e293b',
              titleColor: '#ffffff',
              bodyColor: '#cbd5e1',
              borderColor: 'rgba(255,255,255,0.1)',
              borderWidth: 1
            }
          },
          scales: {
            x: {
              grid: { display: false },
              ticks: { color: '#94a3b8', font: { size: 10 } }
            },
            y: {
              beginAtZero: true,
              grid: { color: 'rgba(255, 255, 255, 0.06)' },
              ticks: { color: '#94a3b8', font: { size: 10 }, precision: 0 }
            }
          }
        }
      });
    }

    // --- 2. PASTA/DONUT GRAFİK: Toplam Soru Çözülme Durumu (Çözülen vs Kalan) ---
    const distCanvas = document.getElementById('chart-total-distribution');
    if (distCanvas) {
      if (this.distChartInstance) {
        this.distChartInstance.destroy();
      }

      const solved = totalQuestionsAnswered || 0;
      const totalPool = totalPoolCount || 1965;
      const remaining = Math.max(0, totalPool - solved);
      const solvedPct = totalPool > 0 ? Math.round((solved / totalPool) * 100) : 0;
      const remainingPct = 100 - solvedPct;

      const ctx2 = distCanvas.getContext('2d');
      this.distChartInstance = new Chart(ctx2, {
        type: 'doughnut',
        data: {
          labels: ['Çözülen Soru', 'Kalan Soru'],
          datasets: [{
            data: [solved, remaining],
            backgroundColor: ['#10b981', '#334155'],
            borderColor: '#1e293b',
            borderWidth: 3,
            hoverOffset: 6
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          cutout: '66%',
          plugins: {
            legend: {
              position: 'right',
              labels: { color: '#cbd5e1', font: { size: 11 }, boxWidth: 14, padding: 12 }
            },
            tooltip: {
              backgroundColor: '#1e293b',
              titleColor: '#ffffff',
              bodyColor: '#cbd5e1',
              callbacks: {
                label: (context) => {
                  const val = context.raw || 0;
                  const pct = context.dataIndex === 0 ? solvedPct : remainingPct;
                  return ` ${context.label}: ${val} Soru (%${pct})`;
                }
              }
            }
          }
        }
      });
    }

    // --- 3. ÇİZGİ GRAFİK (LINE CHART): Toplam Soru, Doğru, Yanlış Günlük Trendi (Ders Filtreli) ---
    const accCanvas = document.getElementById('chart-accuracy-trend');
    if (accCanvas) {
      if (this.accChartInstance) {
        this.accChartInstance.destroy();
      }

      const offset = this.statsTrendOffset || 0;
      const currentSubject = this.statsTrendSubjectFilter || 'all';

      // Dropdown seçili değerini senkronize et
      const filterSelect = document.getElementById('stats-trend-subject-filter');
      if (filterSelect && filterSelect.value !== currentSubject) {
        filterSelect.value = currentSubject;
      }

      // Seçilen derse göre test geçmişini filtrele
      const allCards = testHubCards || this.getTestHubCardsDefinition();
      let filteredHistory = history;
      if (currentSubject !== 'all') {
        const targetCard = allCards.find(c => c.id === currentSubject);
        if (targetCard && targetCard.match) {
          filteredHistory = history.filter(h => targetCard.match(h));
        } else {
          filteredHistory = history.filter(h => {
            const t = ((h.category || '') + ' ' + (h.title || '') + ' ' + (h.topicName || '') + ' ' + (h.topicId || '')).toLowerCase();
            return t.includes(currentSubject);
          });
        }
      }

      const dayLabels = [];
      const dayTotalArr = [];
      const dayCorrectArr = [];
      const dayWrongArr = [];

      let startDateObj = null;
      let endDateObj = null;

      for (let i = 6; i >= 0; i--) {
        const d = new Date();
        d.setDate(d.getDate() + offset - i);
        if (i === 6) startDateObj = new Date(d);
        if (i === 0) endDateObj = new Date(d);

        const dateStr = d.toDateString();
        const label = (offset === 0 && i === 0) 
          ? 'Bugün' 
          : d.toLocaleDateString('tr-TR', { weekday: 'short', day: 'numeric', month: 'short' });
        
        let dayTotal = 0;
        let dayCorrect = 0;
        let dayWrong = 0;

        filteredHistory.forEach(h => {
          if (h.date && new Date(h.date).toDateString() === dateStr) {
            const count = (h.totalQuestions || (h.correctCount + h.wrongCount + (h.emptyCount || 0)) || 0);
            dayTotal += count;
            dayCorrect += (h.correctCount || 0);
            dayWrong += (h.wrongCount || 0);
          }
        });

        dayLabels.push(label);
        dayTotalArr.push(dayTotal);
        dayCorrectArr.push(dayCorrect);
        dayWrongArr.push(dayWrong);
      }

      // Tarih Aralığı Etiketini Güncelle
      const rangeLabelEl = document.getElementById('stats-trend-range-label');
      const nextBtnEl = document.getElementById('btn-stats-trend-next');
      if (rangeLabelEl && startDateObj && endDateObj) {
        const sStr = startDateObj.toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' });
        const eStr = endDateObj.toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' });
        rangeLabelEl.textContent = offset === 0 ? `Son 7 Gün (${sStr} - ${eStr})` : `${sStr} - ${eStr}`;
      }
      if (nextBtnEl) {
        nextBtnEl.style.opacity = offset >= 0 ? '0.4' : '1';
        nextBtnEl.style.cursor = offset >= 0 ? 'not-allowed' : 'pointer';
      }

      const ctx3 = accCanvas.getContext('2d');
      this.accChartInstance = new Chart(ctx3, {
        type: 'line',
        data: {
          labels: dayLabels,
          datasets: [
            {
              label: 'Toplam Soru',
              data: dayTotalArr,
              borderColor: '#38bdf8',
              backgroundColor: 'rgba(56, 189, 248, 0.1)',
              borderWidth: 2.5,
              tension: 0.35,
              pointBackgroundColor: '#38bdf8',
              pointBorderColor: '#ffffff',
              pointRadius: 4,
              fill: true
            },
            {
              label: 'Doğru (D)',
              data: dayCorrectArr,
              borderColor: '#10b981',
              backgroundColor: 'rgba(16, 185, 129, 0.1)',
              borderWidth: 2.5,
              tension: 0.35,
              pointBackgroundColor: '#10b981',
              pointBorderColor: '#ffffff',
              pointRadius: 4,
              fill: true
            },
            {
              label: 'Yanlış (Y)',
              data: dayWrongArr,
              borderColor: '#ef4444',
              backgroundColor: 'rgba(239, 68, 68, 0.1)',
              borderWidth: 2.5,
              tension: 0.35,
              pointBackgroundColor: '#ef4444',
              pointBorderColor: '#ffffff',
              pointRadius: 4,
              fill: true
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: {
              display: true,
              labels: { color: '#cbd5e1', font: { size: 10 }, boxWidth: 12, padding: 8 }
            },
            tooltip: {
              backgroundColor: '#1e293b',
              titleColor: '#ffffff',
              bodyColor: '#cbd5e1',
              borderColor: 'rgba(255,255,255,0.1)',
              borderWidth: 1,
              callbacks: {
                afterBody: (context) => {
                  if (!context || !context[0]) return '';
                  const idx = context[0].dataIndex;
                  const total = dayTotalArr[idx] || 0;
                  const correct = dayCorrectArr[idx] || 0;
                  const wrong = dayWrongArr[idx] || 0;
                  const answered = correct + wrong;
                  const acc = answered > 0 ? Math.round((correct / answered) * 100) : 0;
                  const empty = Math.max(0, total - answered);
                  return `\nNet Doğruluk: %${acc}${empty > 0 ? ` (Boş: ${empty})` : ''}`;
                }
              }
            }
          },
          scales: {
            x: {
              grid: { display: false },
              ticks: { color: '#94a3b8', font: { size: 10 } }
            },
            y: {
              beginAtZero: true,
              grid: { color: 'rgba(255, 255, 255, 0.06)' },
              ticks: {
                color: '#94a3b8',
                font: { size: 10 },
                precision: 0
              }
            }
          }
        }
      });
    }
  }

  setStatsHistoryDateFilter(val) {
    this.statsHistoryDateFilter = val;
    const history = window.storageService.getQuizHistory() || [];
    this.renderStatsHistorySection(history);
  }

  renderStatsHistorySection(history) {
    const filterBarEl = document.getElementById('stats-history-filter-bar');
    const tableEl = document.getElementById('stats-history-table');
    if (!tableEl) return;

    if (!history || history.length === 0) {
      if (filterBarEl) filterBarEl.innerHTML = '';
      tableEl.innerHTML = '<div style="color: var(--text-secondary); font-size: 0.88rem; padding: 24px 0; text-align: center;">Henüz kayıtlı sınav geçmişiniz yok. Test Merkezinden hemen bir teste başlayabilirsiniz!</div>';
      return;
    }

    const getLocalDateStr = (d) => {
      const dt = new Date(d);
      if (isNaN(dt.getTime())) return '';
      const year = dt.getFullYear();
      const month = String(dt.getMonth() + 1).padStart(2, '0');
      const day = String(dt.getDate()).padStart(2, '0');
      return `${year}-${month}-${day}`;
    };

    // Tüm benzersiz tarihleri sırala (en yeniden eskiye)
    const allDates = Array.from(new Set(history.map(h => getLocalDateStr(h.date)).filter(Boolean))).sort().reverse();
    const latestDate = allDates.length > 0 ? allDates[0] : '';

    let activeFilter = this.statsHistoryDateFilter || 'latest';
    let filteredHistory = [];
    let selectedDateVal = '';
    let isLatestMode = false;
    let isAllMode = false;
    let badgeText = '';

    if (activeFilter === 'all') {
      isAllMode = true;
      filteredHistory = [...history];
      selectedDateVal = '';
      badgeText = `Toplam ${history.length} Test Kaydı`;
    } else {
      let targetDate = activeFilter;
      if (activeFilter === 'latest') {
        isLatestMode = true;
        targetDate = latestDate;
      }
      selectedDateVal = targetDate;
      filteredHistory = history.filter(h => getLocalDateStr(h.date) === targetDate);

      // Tarih başlığı formatlama
      let formattedDate = targetDate;
      if (targetDate) {
        const parts = targetDate.split('-');
        if (parts.length === 3) {
          const dObj = new Date(parseInt(parts[0]), parseInt(parts[1]) - 1, parseInt(parts[2]));
          formattedDate = dObj.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });
        }
      }

      if (isLatestMode) {
        badgeText = `Son Gün: ${formattedDate} (${filteredHistory.length} Test)`;
      } else {
        badgeText = `${formattedDate} (${filteredHistory.length} Test)`;
      }
    }

    // Filtre çubuğunu render et
    if (filterBarEl) {
      filterBarEl.innerHTML = `
        <div style="display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; background: rgba(30, 41, 59, 0.45); padding: 10px 14px; border-radius: 10px; border: 1px solid var(--border-color); margin-bottom: 12px;">
          <div style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px;">
            <span style="font-size: 0.85rem; font-weight: 600; color: var(--text-secondary); display: flex; align-items: center; gap: 4px;">
              📅 Tarih:
            </span>
            <input type="date" id="stats-history-date-picker" 
              value="${selectedDateVal || ''}" 
              onchange="app.setStatsHistoryDateFilter(this.value)"
              style="padding: 5px 10px; font-size: 0.82rem; border-radius: 6px; border: 1px solid var(--border-active); background: var(--bg-card); color: var(--text-primary); cursor: pointer;"
              title="Tarih seçerek o günkü testleri görüntüleyin"
            />
            <button class="btn btn-sm ${isLatestMode ? 'btn-primary' : 'btn-secondary'}" 
              onclick="app.setStatsHistoryDateFilter('latest')" 
              style="padding: 5px 11px; font-size: 0.8rem; border-radius: 6px;" 
              title="En son test çözülen günün verilerini göster">
              ⚡ Son Gün
            </button>
            <button class="btn btn-sm ${isAllMode ? 'btn-primary' : 'btn-secondary'}" 
              onclick="app.setStatsHistoryDateFilter('all')" 
              style="padding: 5px 11px; font-size: 0.8rem; border-radius: 6px;" 
              title="Tüm geçmiş sınav kayıtlarını listele">
              📋 Tüm Geçmiş
            </button>
          </div>
          <div>
            <span class="badge badge-info" style="font-size: 0.82rem; padding: 5px 10px; border-radius: 8px; font-weight: 700;">
              ${badgeText}
            </span>
          </div>
        </div>
      `;
    }

    // Tabloyu render et
    if (filteredHistory.length === 0) {
      let dispDate = selectedDateVal;
      if (selectedDateVal) {
        const parts = selectedDateVal.split('-');
        if (parts.length === 3) {
          dispDate = new Date(parseInt(parts[0]), parseInt(parts[1]) - 1, parseInt(parts[2])).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });
        }
      }
      tableEl.innerHTML = `
        <div style="color: var(--text-secondary); font-size: 0.88rem; padding: 28px 16px; text-align: center; background: rgba(15, 23, 42, 0.3); border-radius: 10px; border: 1px dashed var(--border-color); margin-top: 6px;">
          <div style="font-size: 1.6rem; margin-bottom: 6px;">📅</div>
          <div>Seçilen tarihte (<strong>${dispDate || 'Seçili Tarih'}</strong>) çözülmüş herhangi bir test kaydı bulunamadı.</div>
          <div style="margin-top: 10px; display: flex; justify-content: center; gap: 8px;">
            <button class="btn btn-secondary btn-sm" onclick="app.setStatsHistoryDateFilter('latest')" style="font-size: 0.8rem; padding: 5px 12px; border-radius: 6px;">⚡ Son Gün Kayıtlarını Gör</button>
            <button class="btn btn-secondary btn-sm" onclick="app.setStatsHistoryDateFilter('all')" style="font-size: 0.8rem; padding: 5px 12px; border-radius: 6px;">📋 Tüm Geçmişi Göster</button>
          </div>
        </div>
      `;
      return;
    }

    tableEl.innerHTML = `
      <table class="admin-table">
        <thead>
          <tr>
            <th>Test / Deneme Adı</th>
            <th>Tarih</th>
            <th style="text-align: center;">Toplam Soru</th>
            <th style="text-align: center;">Doğru</th>
            <th style="text-align: center;">Yanlış</th>
            <th style="text-align: center;">Boş</th>
            <th style="text-align: center;">Başarı Oranı</th>
            <th style="text-align: center;">İşlem</th>
          </tr>
        </thead>
        <tbody>
          ${filteredHistory.map(h => {
            const correct = h.correctCount || 0;
            const wrong = h.wrongCount || 0;
            const empty = h.emptyCount || 0;
            const total = h.totalQuestions || (correct + wrong + empty);
            const pct = total > 0 ? Math.round((correct / total) * 100) : 0;
            const isScored = this.isScoreApplicable(h);
            const recordId = h.id || h.date;
            const pctColor = pct >= 70 ? '#10b981' : pct >= 50 ? '#f59e0b' : '#ef4444';
            
            return `
            <tr>
              <td>
                <div style="font-weight: 700; color: var(--text-primary);">${h.title}</div>
              </td>
              <td style="white-space: nowrap; color: var(--text-secondary); font-size: 0.82rem;">
                ${new Date(h.date).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
              </td>
              <td style="text-align: center;">
                <span class="badge badge-info" style="font-size: 0.82rem; font-weight: 700; padding: 4px 8px;">${total} Soru</span>
              </td>
              <td style="text-align: center;">
                <span style="color: #10b981; font-weight: 800; font-size: 0.9rem;">${correct} D</span>
              </td>
              <td style="text-align: center;">
                <span style="color: #ef4444; font-weight: 800; font-size: 0.9rem;">${wrong} Y</span>
              </td>
              <td style="text-align: center;">
                <span style="color: #94a3b8; font-weight: 700; font-size: 0.9rem;">${empty} B</span>
              </td>
              <td style="text-align: center;">
                <div style="display: inline-flex; flex-direction: column; align-items: center;">
                  <span style="color: ${pctColor}; font-weight: 800; font-size: 0.92rem;">%${pct} Başarı</span>
                  ${isScored ? `<span style="font-size: 0.75rem; color: #818cf8; font-weight: 600;">(${parseFloat(h.score !== undefined ? h.score : (h.netScore || 0)).toFixed(2)} Puan)</span>` : ''}
                </div>
              </td>
              <td style="text-align: center; white-space: nowrap;">
                <div style="display: flex; gap: 6px; justify-content: center; align-items: center;">
                  <button class="btn btn-secondary btn-sm" onclick="app.openEditQuizModal('${recordId}')" style="padding: 5px 9px; font-size: 0.78rem; border-radius: 6px; font-weight: 600;" title="Test sonucunu düzenle">
                    ✏️ Düzenle
                  </button>
                  <button class="btn btn-danger btn-sm" onclick="app.deleteQuizHistoryItem('${recordId}')" style="padding: 5px 9px; font-size: 0.78rem; border-radius: 6px; font-weight: 600;" title="Bu test sonucunu sil">
                    🗑️ Sil
                  </button>
                </div>
              </td>
            </tr>
          `;}).join('')}
        </tbody>
      </table>
    `;
  }

  openEditQuizModal(id) {
    const history = window.storageService.getQuizHistory();
    const item = history.find(h => h.id === id || h.date === id);
    if (!item) {
      this.showToast('Test kaydı bulunamadı.', 'error');
      return;
    }

    const total = item.totalQuestions || ((item.correctCount || 0) + (item.wrongCount || 0) + (item.emptyCount || 0));
    
    const idEl = document.getElementById('edit-quiz-id');
    const titleEl = document.getElementById('edit-quiz-title');
    const totalEl = document.getElementById('edit-quiz-total');
    const correctEl = document.getElementById('edit-quiz-correct');
    const wrongEl = document.getElementById('edit-quiz-wrong');
    const emptyEl = document.getElementById('edit-quiz-empty');

    if (idEl) idEl.value = item.id || item.date;
    if (titleEl) titleEl.value = item.title || '';
    if (totalEl) totalEl.value = total;
    if (correctEl) correctEl.value = item.correctCount || 0;
    if (wrongEl) wrongEl.value = item.wrongCount || 0;
    if (emptyEl) emptyEl.value = item.emptyCount || 0;

    const modal = document.getElementById('modal-edit-quiz-history');
    if (modal) {
      modal.classList.add('active');
    }
  }

  closeEditQuizModal(event) {
    if (event && event.target && !event.target.classList.contains('modal') && !event.target.classList.contains('modal-close')) {
      return;
    }
    const modal = document.getElementById('modal-edit-quiz-history');
    if (modal) {
      modal.classList.remove('active');
    }
  }

  saveQuizHistoryEdit(e) {
    if (e) e.preventDefault();
    const id = document.getElementById('edit-quiz-id').value;
    const title = document.getElementById('edit-quiz-title').value.trim();
    const totalQuestions = parseInt(document.getElementById('edit-quiz-total').value) || 0;
    const correctCount = parseInt(document.getElementById('edit-quiz-correct').value) || 0;
    const wrongCount = parseInt(document.getElementById('edit-quiz-wrong').value) || 0;
    const emptyCount = parseInt(document.getElementById('edit-quiz-empty').value) || 0;

    if (!title) {
      this.showToast('Lütfen geçerli bir test adı giriniz.', 'warning');
      return;
    }

    if (correctCount + wrongCount + emptyCount > totalQuestions && totalQuestions > 0) {
      this.showToast('Doğru, Yanlış ve Boş toplamı toplam soru sayısından fazla olamaz.', 'warning');
      return;
    }

    const success = window.storageService.updateQuizHistory({
      id,
      title,
      totalQuestions: totalQuestions || (correctCount + wrongCount + emptyCount),
      correctCount,
      wrongCount,
      emptyCount
    });

    if (success) {
      this.closeEditQuizModal();
      this.renderStatsView();
      this.renderDashboard();
      this.showToast('Test kaydı başarıyla güncellendi.', 'success');
    } else {
      this.showToast('Güncelleme sırasında bir hata oluştu.', 'error');
    }
  }

  deleteQuizHistoryItem(id) {
    if (!id) return;
    if (!confirm('Bu test sonucunu geçmişten silmek istediğinize emin misiniz?')) {
      return;
    }
    window.storageService.deleteQuizHistory(id);
    this.renderStatsView();
    this.renderDashboard();
    this.showToast('Test kaydı başarıyla silindi.', 'success');
  }

  clearAllQuizHistoryPrompt() {
    const history = window.storageService.getQuizHistory();
    if (!history || history.length === 0) {
      this.showToast('Silinecek test geçmişi bulunmuyor.', 'info');
      return;
    }
    if (!confirm('Tüm çözülen sınav ve deneme geçmişini silmek istediğinize emin misiniz? Bu işlem geri alınamaz.')) {
      return;
    }
    window.storageService.clearQuizHistory();
    this.renderStatsView();
    this.renderDashboard();
    this.showToast('Tüm test geçmişi başarıyla temizlendi.', 'success');
  }

  // --- KARŞILAMA GİRİŞ EKRANI (AUTH GATE) METODLARI ---
  switchGateTab(tab) {
    const loginForm = document.getElementById('gate-form-login');
    const regForm = document.getElementById('gate-form-register');
    const tabLogin = document.getElementById('gate-tab-login');
    const tabReg = document.getElementById('gate-tab-register');

    if (tab === 'login') {
      if (loginForm) loginForm.style.display = 'block';
      if (regForm) regForm.style.display = 'none';
      if (tabLogin) { tabLogin.classList.remove('btn-secondary'); tabLogin.classList.add('btn-primary'); }
      if (tabReg) { tabReg.classList.remove('btn-primary'); tabReg.classList.add('btn-secondary'); }
    } else {
      if (loginForm) loginForm.style.display = 'none';
      if (regForm) regForm.style.display = 'block';
      if (tabReg) { tabReg.classList.remove('btn-secondary'); tabReg.classList.add('btn-primary'); }
      if (tabLogin) { tabLogin.classList.remove('btn-primary'); tabLogin.classList.add('btn-secondary'); }
    }
  }

  // --- İÇERİK VE KOD KORUMA KALKANI (ÖĞRENCİ KİLİT MODU) ---
  setupSecurityShield() {
    this.updateSecurityShieldMode();

    const isProtected = () => {
      return !(window.firebaseService && typeof window.firebaseService.isAdmin === 'function' && window.firebaseService.isAdmin());
    };

    const isInputTarget = (el) => {
      if (!el || !el.tagName) return false;
      const tag = el.tagName.toUpperCase();
      return tag === 'INPUT' || tag === 'TEXTAREA' || el.isContentEditable;
    };

    document.addEventListener('contextmenu', (e) => {
      if (isProtected() && !isInputTarget(e.target)) {
        e.preventDefault();
      }
    });

    document.addEventListener('copy', (e) => {
      if (isProtected() && !isInputTarget(e.target)) {
        e.preventDefault();
      }
    });

    document.addEventListener('cut', (e) => {
      if (isProtected() && !isInputTarget(e.target)) {
        e.preventDefault();
      }
    });

    document.addEventListener('dragstart', (e) => {
      if (isProtected()) {
        e.preventDefault();
      }
    });

    document.addEventListener('keydown', (e) => {
      if (!isProtected()) return;
      const key = (e.key || '').toUpperCase();
      const ctrlOrCmd = e.ctrlKey || e.metaKey;

      // F12 veya Ctrl+Shift+I / J / C (Geliştirici Araçları)
      if (e.key === 'F12' || (ctrlOrCmd && e.shiftKey && (key === 'I' || key === 'J' || key === 'C'))) {
        e.preventDefault();
        e.stopPropagation();
        return false;
      }

      // Ctrl+U (Kaynağı Gör), Ctrl+S (Kaydet), Ctrl+P (Yazdır)
      if (ctrlOrCmd && (key === 'U' || key === 'S' || key === 'P')) {
        e.preventDefault();
        e.stopPropagation();
        return false;
      }

      // Input alanı dışında Ctrl+C veya Ctrl+A
      if (ctrlOrCmd && (key === 'C' || key === 'A') && !isInputTarget(e.target)) {
        e.preventDefault();
        e.stopPropagation();
        return false;
      }
    });
  }

  updateSecurityShieldMode() {
    const isAdminUser = !!(window.firebaseService && typeof window.firebaseService.isAdmin === 'function' && window.firebaseService.isAdmin());
    if (document.body) {
      if (isAdminUser) {
        document.body.classList.remove('student-protected-mode');
      } else {
        document.body.classList.add('student-protected-mode');
      }
    }
  }

  async handleGateLogin(e) {
    if (e) e.preventDefault();
    const usernameInput = document.getElementById('gate-login-username') || document.getElementById('gate-login-email');
    const username = usernameInput ? usernameInput.value.trim() : '';
    const passInput = document.getElementById('gate-login-password');
    const pass = passInput ? passInput.value : '';

    try {
      if (window.firebaseService) {
        await window.firebaseService.loginWithEmail(username, pass);
      } else {
        throw new Error('Kimlik doğrulama servisi yüklenemedi. Lütfen sayfayı yenileyin.');
      }

      // Giriş ekranını gizle ve ana paneli aç
      const authGateEl = document.getElementById('auth-gate-container');
      const mainAppEl = document.getElementById('main-app-container');
      if (authGateEl) authGateEl.style.display = 'none';
      if (mainAppEl) mainAppEl.style.display = 'flex';

      this.showToast(`Giriş başarılı! Hoş geldiniz.`, 'success');
      this.onAuthStateUpdated(window.firebaseService ? window.firebaseService.currentUserDoc : null);
    } catch (err) {
      this.showToast(`Giriş başarısız: ${err.message}`, 'error');
    }
  }

  onAuthStateUpdated(user) {
    this.updateSecurityShieldMode();
    if (window.storageService && user) {
      const isAdminUser = window.firebaseService && typeof window.firebaseService.isAdmin === 'function' && window.firebaseService.isAdmin();
      const uKey = isAdminUser 
        ? 'master_admin' 
        : (user.username || user.displayName || user.uid || 'student');
      window.storageService.setCurrentUser(uKey);
    }
    this.updateProUI();
    // Sadece aktif görünümü çiz (açılışta gizli 4 sekmenin gereksiz yeniden çizimini engelle)
    const activeV = this.currentView || 'dashboard';
    if (activeV === 'dashboard') {
      this.renderDashboard();
    } else if (activeV === 'test-hub') {
      this.renderTestHub();
    } else if (activeV === 'stats' && typeof this.renderStatsView === 'function') {
      this.renderStatsView();
    } else if (activeV === 'wrong-pool' && typeof this.renderWrongPoolList === 'function') {
      this.renderWrongPoolList();
    } else if (activeV === 'favorites' && typeof this.renderFavoritesList === 'function') {
      this.renderFavoritesList();
    } else {
      this.renderDashboard();
    }
  }

  showAuthGate() {
    const authGateEl = document.getElementById('auth-gate-container');
    const mainAppEl = document.getElementById('main-app-container');
    if (authGateEl) authGateEl.style.display = 'flex';
    if (mainAppEl) mainAppEl.style.display = 'none';
  }

  async handleGateRegister(e) {
    e.preventDefault();
    const name = document.getElementById('gate-reg-name').value.trim();
    const email = document.getElementById('gate-reg-email').value.trim();
    const pass = document.getElementById('gate-reg-password').value;

    try {
      await window.firebaseService.registerWithEmail(email, pass, name, 'student');
      this.showToast(`Hesabınız oluşturuldu! Hoş geldiniz ${name}!`, 'success');
      this.renderDashboard();
    } catch (err) {
      this.showToast(`Kayıt hatası: ${err.message}`, 'error');
    }
  }

  // --- KULLANICI GİRİŞ & YÖNETİCİ PANELİ ---
  openAuthModal(tab = 'login') {
    const modal = document.getElementById('auth-modal');
    if (modal) modal.classList.add('active');
    this.switchAuthTab(tab);
  }

  closeAuthModal() {
    const modal = document.getElementById('auth-modal');
    if (modal) modal.classList.remove('active');
  }

  switchAuthTab(tab) {
    const loginForm = document.getElementById('form-login');
    const regForm = document.getElementById('form-register');
    const tabLogin = document.getElementById('tab-auth-login');
    const tabReg = document.getElementById('tab-auth-register');
    const title = document.getElementById('auth-modal-title');

    if (tab === 'login') {
      loginForm.style.display = 'block';
      regForm.style.display = 'none';
      tabLogin.classList.remove('btn-secondary');
      tabLogin.classList.add('btn-primary');
      tabReg.classList.remove('btn-primary');
      tabReg.classList.add('btn-secondary');
      title.textContent = '🔑 Giriş Yap';
    } else {
      loginForm.style.display = 'none';
      regForm.style.display = 'block';
      tabReg.classList.remove('btn-secondary');
      tabReg.classList.add('btn-primary');
      tabLogin.classList.remove('btn-primary');
      tabLogin.classList.add('btn-secondary');
      title.textContent = '➕ Yeni Hesap Oluştur';
    }
  }

  async handleEmailLogin(e) {
    e.preventDefault();
    const email = document.getElementById('login-email').value.trim();
    const pass = document.getElementById('login-password').value;

    try {
      await window.firebaseService.loginWithEmail(email, pass);
      this.closeAuthModal();
      this.showToast(`Hoş geldiniz, ${email}!`, 'success');
      this.renderDashboard();
    } catch (err) {
      this.showToast(`Giriş başarısız: ${err.message}`, 'error');
    }
  }

  async handleEmailRegister(e) {
    e.preventDefault();
    const name = document.getElementById('reg-name').value.trim();
    const email = document.getElementById('reg-email').value.trim();
    const pass = document.getElementById('reg-password').value;

    try {
      await window.firebaseService.registerWithEmail(email, pass, name, 'student');
      this.closeAuthModal();
      this.showToast(`Hesabınız oluşturuldu! Hoş geldiniz ${name}!`, 'success');
      this.renderDashboard();
    } catch (err) {
      this.showToast(`Kayıt hatası: ${err.message}`, 'error');
    }
  }

  async handleGoogleLogin() {
    try {
      await window.firebaseService.loginWithGoogle();
      this.closeAuthModal();
      this.showToast('Google ile giriş başarılı!', 'success');
    } catch (err) {
      this.showToast(err.message, 'error');
    }
  }

  async loadAdminUsersList() {
    const container = document.getElementById('admin-users-table-container');
    if (!container) return;

    container.innerHTML = '<div style="text-align: center; padding: 20px; color: var(--text-secondary);">Kullanıcılar getiriliyor...</div>';

    try {
      // Hem Firestore'dan hem Yerel Tanımlı Kullanıcılardan birleştir
      const fbUsers = (window.firebaseService && typeof window.firebaseService.getAllUsers === 'function') 
        ? await window.firebaseService.getAllUsers() 
        : [];
      const customUsers = (window.storageService && typeof window.storageService.getCustomUsers === 'function') 
        ? window.storageService.getCustomUsers() 
        : [];

      const userMap = new Map();

      // 1. Master Admin (Ana Hesap)
      userMap.set('admin', {
        id: 'admin',
        username: 'gokhaneker',
        displayName: 'Gökhan Eker (Ana Yönetici)',
        role: 'admin',
        password: '•••••••• (SHA-256 Korumalı)',
        createdAt: new Date().toISOString()
      });

      // 2. Yerel Eklenen Kullanıcılar
      if (Array.isArray(customUsers)) {
        customUsers.forEach(u => {
          if (!u) return;
          const raw = u.username || u.email || u.name || '';
          const key = String(raw).trim().toLowerCase();
          if (key && key !== 'admin' && key !== 'gokhaneker') {
            userMap.set(key, { ...u, id: key, username: key, password: u.password || '••••••' });
          }
        });
      }

      // 3. Buluttaki Kullanıcılar
      if (Array.isArray(fbUsers)) {
        fbUsers.forEach(u => {
          if (!u) return;
          const raw = u.username || u.email || u.name || '';
          const key = String(raw).trim().toLowerCase();
          if (key && key !== 'admin' && key !== 'gokhaneker') {
            const existing = userMap.get(key) || {};
            userMap.set(key, { ...existing, ...u, id: key, username: key, password: u.password || existing.password || '••••••' });
          }
        });
      }

      const allUsers = Array.from(userMap.values());

      container.innerHTML = `
        <table class="admin-table">
          <thead>
            <tr>
              <th>Kullanıcı Adı</th>
              <th>Giriş Şifresi</th>
              <th>Paket / Yetki</th>
              <th>Kayıt Tarihi</th>
              <th>İşlem</th>
            </tr>
          </thead>
          <tbody>
            ${allUsers.map(u => {
              const isAdm = (u.role === 'admin' || u.username === 'admin' || u.username === 'gokhaneker');
              const isCoAdm = u.role === 'co_admin';
              const viewerIsMaster = window.firebaseService && typeof window.firebaseService.isAdmin === 'function' && window.firebaseService.isAdmin();
              const uPlan = u.plan || 'pro';
              return `
              <tr>
                <td><strong style="color: #a5b4fc; font-size: 0.95rem;">👤 ${u.username || u.name}</strong></td>
                <td><code style="font-family: monospace; font-size: 0.9rem; color: #34d399; background: rgba(52, 211, 153, 0.1); padding: 3px 8px; border-radius: 4px;">${u.password || '••••••'}</code></td>
                <td>
                  ${isAdm
                    ? '<span class="badge badge-warning" style="padding: 2px 8px; font-size: 0.75rem;">👑 Yönetici</span>'
                    : (isCoAdm
                      ? '<span class="badge badge-warning" style="padding: 2px 8px; font-size: 0.75rem; background: rgba(99,102,241,0.22); color: #a5b4fc;">🛡️ Yardımcı Yönetici</span>'
                      : (uPlan === 'pro'
                        ? '<span class="badge badge-success" style="padding: 2px 8px; font-size: 0.75rem; background: rgba(16,185,129,0.2); color: #34d399;">👑 Pro</span>'
                        : '<span class="badge badge-info" style="padding: 2px 8px; font-size: 0.75rem; background: rgba(245,158,11,0.2); color: #fbbf24;">🎁 Ücretsiz</span>'))}
                </td>
                <td>${u.createdAt ? new Date(u.createdAt).toLocaleDateString('tr-TR') : 'Aktif'}</td>
                <td style="display: flex; gap: 6px; flex-wrap: wrap;">
                  ${isAdm ? '<span style="color: var(--text-secondary); font-size: 0.8rem;">(Ana Yönetici)</span>' : (isCoAdm && !viewerIsMaster ? '<span style="color: var(--text-secondary); font-size: 0.8rem;">(Yardımcı Yönetici)</span>' : `
                    <button class="btn btn-sm" style="background: ${uPlan === 'pro' ? 'rgba(245,158,11,0.2)' : 'rgba(16,185,129,0.2)'}; color: ${uPlan === 'pro' ? '#fbbf24' : '#34d399'}; border: 1px solid ${uPlan === 'pro' ? 'rgba(245,158,11,0.4)' : 'rgba(16,185,129,0.4)'};" onclick="app.handleAdminTogglePlan('${u.username || u.id}', '${uPlan}')">
                      ${uPlan === 'pro' ? '🔒 Ücretsiz Yap' : '👑 Pro Yap'}
                    </button>
                    <button class="btn btn-danger btn-sm" onclick="app.handleAdminDeleteUser('${u.username || u.id}', '${u.username || u.displayName || u.id}')">
                      🗑️ Sil
                    </button>
                  `)}
                </td>
              </tr>
            `;
            }).join('')}
          </tbody>
        </table>
      `;
    } catch (err) {
      container.innerHTML = `<div style="color: #ef4444;">Kullanıcı listesi alınamadı: ${err.message}</div>`;
    }
  }

  async handleAdminCreateUser(e) {
    e.preventDefault();
    const usernameInput = document.getElementById('admin-user-username');
    const username = usernameInput ? usernameInput.value.trim().toLowerCase() : '';
    const passInput = document.getElementById('admin-user-password');
    const pass = passInput ? passInput.value : '';

    if (!username || !pass) {
      this.showToast('Lütfen kullanıcı adı ve şifre giriniz.', 'error');
      return;
    }

    try {
      // 1. Yerel veritabanına yetkili kullanıcı adı ve şifreyle kaydet
      if (window.storageService) {
        window.storageService.clearUserLocalData(username);
        window.storageService.saveCustomUser({
          name: username,
          username: username,
          password: pass,
          role: 'student'
        });
      }

      // 2. Firebase Bulut veritabanına kaydet (Firestore custom_users koleksiyonu)
      if (window.firebaseService) {
        try {
          await window.firebaseService.saveCustomUserCloud({
            username: username,
            password: pass,
            displayName: username,
            role: 'student'
          });
        } catch (fbErr) {
          console.warn('Firebase bulut kayıt:', fbErr);
        }
      }

      this.showToast(`✅ "${username}" kullanıcısı başarıyla eklendi! (Şifre: ${pass})`, 'success');
      document.getElementById('admin-add-user-form').reset();
      this.loadAdminUsersList();
    } catch (err) {
      this.showToast(`Kullanıcı oluşturma hatası: ${err.message}`, 'error');
    }
  }

  async handleAdminDeleteUser(username, name) {
    if (confirm(`"${username}" kullanıcısını sistemden tamamen çıkarmak istediğinize emin misiniz? Artık sisteme giriş yapamayacak.`)) {
      try {
        if (window.storageService) {
          window.storageService.clearUserLocalData(username);
          window.storageService.removeCustomUser(username);
        }
        if (window.firebaseService) {
          try {
            await window.firebaseService.removeUser(username);
          } catch (e) {
            console.warn('Firebase silme:', e);
          }
        }
        this.showToast(`"${username}" sistemden çıkarıldı.`, 'success');
        this.loadAdminUsersList();
      } catch (err) {
        this.showToast(err.message, 'error');
      }
    }
  }

  // --- KONU & PDF YÖNETİCİSİ (MODAL) ---
  openTopicManagerModal() {
    const modal = document.getElementById('topic-manager-modal');
    if (modal) modal.classList.add('active');
    this.switchTopicModalTab('add-topic');
    this.populateTopicSelects();
  }

  closeTopicManagerModal() {
    const modal = document.getElementById('topic-manager-modal');
    if (modal) modal.classList.remove('active');
  }

  switchTopicModalTab(tab) {
    const contentAdd = document.getElementById('tab-content-add-topic');
    const contentPdf = document.getElementById('tab-content-add-pdf');
    const contentList = document.getElementById('tab-content-list-topics');

    const btnAdd = document.getElementById('tab-btn-add-topic');
    const btnPdf = document.getElementById('tab-btn-add-pdf');
    const btnList = document.getElementById('tab-btn-list-topics');

    contentAdd.style.display = (tab === 'add-topic') ? 'block' : 'none';
    contentPdf.style.display = (tab === 'add-pdf') ? 'block' : 'none';
    contentList.style.display = (tab === 'list-topics') ? 'block' : 'none';

    btnAdd.className = (tab === 'add-topic') ? 'btn btn-primary btn-sm btn-block' : 'btn btn-secondary btn-sm btn-block';
    btnPdf.className = (tab === 'add-pdf') ? 'btn btn-primary btn-sm btn-block' : 'btn btn-secondary btn-sm btn-block';
    btnList.className = (tab === 'list-topics') ? 'btn btn-primary btn-sm btn-block' : 'btn btn-secondary btn-sm btn-block';

    if (tab === 'list-topics') {
      this.renderManagerTopicsList();
    }
  }

  populateTopicSelects() {
    const select = document.getElementById('pdf-target-topic-select');
    if (!select) return;

    const topics = window.storageService.getTopics();
    select.innerHTML = topics.map(t => `<option value="${t.id}">${t.name} (${t.category})</option>`).join('');
  }

  handleCreateNewTopic(e) {
    e.preventDefault();
    const cat = document.getElementById('new-topic-category').value;
    const name = document.getElementById('new-topic-name').value.trim();
    const icon = document.getElementById('new-topic-icon').value.trim() || '📚';

    const newTopic = window.storageService.addTopic({
      name: name,
      category: cat,
      icon: icon,
      targetQuestions: 15
    });

    this.showToast(`"${name}" konusu başarıyla oluşturuldu!`, 'success');
    document.getElementById('new-topic-name').value = '';
    this.renderTestHub();
    this.closeTopicManagerModal();
  }

  renderManagerTopicsList() {
    const list = document.getElementById('manager-topics-list');
    if (!list) return;

    const topics = window.storageService.getTopics();
    const questions = window.storageService.getQuestions();

    list.innerHTML = topics.map(t => {
      const qCount = questions.filter(q => q.topicId === t.id).length;
      return `
        <div style="display: flex; justify-content: space-between; align-items: center; padding: 10px; border-bottom: 1px solid var(--border-color);">
          <div>
            <div style="font-weight: 700;">${t.icon || '📚'} ${t.name}</div>
            <div style="font-size: 0.78rem; color: var(--text-secondary);">${t.category} • ${qCount} Soru</div>
          </div>
          <button class="btn btn-danger btn-sm" onclick="app.deleteTopicItem('${t.id}')">Sil</button>
        </div>
      `;
    }).join('');
  }

  deleteTopicItem(id) {
    if (confirm('Bu konuyu silmek istediğinize emin misiniz?')) {
      window.storageService.deleteTopic(id);
      this.renderManagerTopicsList();
      this.renderTestHub();
      this.showToast('Konu silindi.', 'info');
    }
  }

  initDropzones() {
    const dropzone = document.getElementById('topic-pdf-dropzone');
    const input = document.getElementById('topic-pdf-file-input');
    if (!dropzone || !input) return;

    dropzone.addEventListener('click', () => input.click());

    input.addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;

      const prog = document.getElementById('topic-pdf-progress');
      prog.textContent = `"${file.name}" taranıyor ve metinler analiz ediliyor...`;

      try {
        if (window.pdfService) {
          const text = await window.pdfService.extractTextFromPDF(file);
          const topicId = document.getElementById('pdf-target-topic-select').value;
          const topics = window.storageService.getTopics();
          const topic = topics.find(t => t.id === topicId) || { name: file.name.replace(/\.pdf$/i, '') };

          window.storageService.addSource({
            title: file.name,
            text: text,
            topicId: topicId,
            topicName: topic.name,
            size: `${Math.round(file.size / 1024)} KB`
          });

          // Otomatik Soru Üretimi (Local AI / Kural Tabanlı)
          if (window.questionGenerator) {
            prog.textContent = `📝 "${file.name}" içeriğinden test soruları türetiliyor...`;
            const generatedQuestions = window.questionGenerator.generateLocalQuestionsFromText(text, topic.name, 10);
            
            if (generatedQuestions && generatedQuestions.length > 0) {
              const allQuestions = window.storageService.getQuestions();
              generatedQuestions.forEach(q => {
                q.topicId = topicId;
                q.topicName = topic.name;
                q.category = topic.category || 'Özel Çalışma';
                allQuestions.push(q);
              });
              window.storageService.saveQuestions(allQuestions);
            }
          }

          prog.textContent = `✅ "${file.name}" başarıyla sisteme aktarıldı ve test havuzuna eklendi!`;
          this.showToast(`"${file.name}" başarıyla aktarıldı!`, 'success');
          this.renderTestHub();
          setTimeout(() => this.closeTopicManagerModal(), 1200);
        }
      } catch (err) {
        prog.textContent = `Hata: ${err.message}`;
      }
    });
  }

  // --- YARDIMCI METOTLAR ---
  shuffleArray(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  setTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    const s = window.storageService.getSettings();
    s.theme = theme;
    window.storageService.saveSettings(s);
  }

  applySavedTheme() {
    const s = window.storageService.getSettings();
    if (s && s.theme) {
      document.documentElement.setAttribute('data-theme', s.theme);
    }
  }

  exportBackupJSON() {
    const data = window.storageService.exportAllData();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ekys_2027_yedek_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    this.showToast('Yedek dosyanız indirildi!', 'success');
  }

  promptChangeDailyTarget() {
    const current = window.storageService ? window.storageService.getDailyTarget() : 30;
    const input = prompt('🎯 Günlük çözmek istediğiniz hedef soru sayısını giriniz (Örn: 20, 30, 50, 100):', current);
    if (input !== null) {
      const parsed = parseInt(input.trim(), 10);
      if (!isNaN(parsed) && parsed >= 5) {
        window.storageService.setDailyTarget(parsed);
        this.renderStatsView();
        this.renderDashboard();
        this.showToast(`Günlük hedefiniz ${parsed} soru olarak güncellendi! 🎯`, 'success');
      } else {
        this.showToast('Lütfen en az 5 olacak şekilde geçerli bir sayı giriniz.', 'error');
      }
    }
  }

  saveDailyTargetFromSettings() {
    const el = document.getElementById('setting-daily-target-input');
    if (!el) return;
    const val = parseInt(el.value, 10);
    if (!isNaN(val) && val >= 5) {
      window.storageService.setDailyTarget(val);
      this.renderStatsView();
      this.renderDashboard();
      this.showToast(`Günlük soru hedefiniz ${val} soru olarak kaydedildi! 🎯`, 'success');
    } else {
      this.showToast('Lütfen en az 5 olacak şekilde geçerli bir hedef soru sayısı giriniz.', 'error');
    }
  }

  // --- PRO ÜYELİK, ÜCRETSİZ TANITIM DENEMESİ & AKTİVASYON ---
  isProUser() {
    if (window.firebaseService && typeof window.firebaseService.isProUser === 'function') {
      return window.firebaseService.isProUser();
    }
    return false;
  }

  enterDemoGuest() {
    if (window.firebaseService && typeof window.firebaseService.enterDemoGuestMode === 'function') {
      window.firebaseService.enterDemoGuestMode();
      this.updateProUI();
      this.showToast('🎁 Ücretsiz Tanıtım moduna hoş geldiniz! 20 soruluk karma deneme açık.', 'success');
    }
  }

  startDemoQuiz() {
    this.startSubTopicQuiz('ucretsiz_tanitim', '🎁 Ücretsiz Tanıtım Denemesi (20 Soru Karma)', 'practice');
  }

  openProModal() {
    const m = document.getElementById('pro-upgrade-modal');
    if (m) m.style.display = 'flex';
  }

  closeProModal() {
    const m = document.getElementById('pro-upgrade-modal');
    if (m) m.style.display = 'none';
  }

  updateProUI() {
    const showFree = !this.isProUser();
    ['pro-banner-dashboard', 'pro-banner-testhub', 'pro-result-cta'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.style.display = showFree ? 'block' : 'none';
    });
  }

  async activateProCode(e) {
    e.preventDefault();
    const emailEl = document.getElementById('pro-act-email');
    const codeEl = document.getElementById('pro-act-code');
    const btn = document.getElementById('pro-act-submit');
    const email = (emailEl ? emailEl.value : '').trim().toLowerCase();
    const code = (codeEl ? codeEl.value : '').trim().toUpperCase();
    if (!email || !code) {
      this.showToast('Lütfen e-posta ve aktivasyon kodunu giriniz.', 'error');
      return;
    }
    if (btn) { btn.disabled = true; btn.textContent = '⏳ Doğrulanıyor...'; }
    try {
      const resp = await fetch('https://ekysrota.vercel.app/api/pro-verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, code })
      });
      const data = await resp.json();
      if (data && data.ok && data.valid) {
        localStorage.setItem('ekys_pro_license_v1', JSON.stringify({ valid: true, email, code, activatedAt: new Date().toISOString() }));
        if (window.firebaseService && window.firebaseService.currentUserDoc) {
          window.firebaseService.currentUserDoc.plan = 'pro';
          localStorage.setItem('ekys_active_session_v3', JSON.stringify(window.firebaseService.currentUserDoc));
        }
        this.closeProModal();
        this.updateProUI();
        this.showToast('🎉 Tebrikler! EKYSrota 2027 Pro tüm 3.350+ soruyla açıldı!', 'success');
      } else {
        this.showToast((data && data.error) || 'Aktivasyon kodu geçersiz. Lütfen kontrol ediniz.', 'error');
      }
    } catch (err) {
      this.showToast('Doğrulama sunucusuna ulaşılamadı. İnternet bağlantınızı kontrol ediniz.', 'error');
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = '🔓 Aktivasyon Koduyla Pro\'yu Aç'; }
    }
  }

  async handleAdminTogglePlan(username, currentPlan) {
    const nextPlan = currentPlan === 'pro' ? 'free' : 'pro';
    if (window.firebaseService && typeof window.firebaseService.updateUserPlan === 'function') {
      const ok = await window.firebaseService.updateUserPlan(username, nextPlan);
      if (ok) {
        this.showToast(`${username} → ${nextPlan === 'pro' ? '👑 Pro (Tam Erişim)' : '🎁 Ücretsiz Tanıtım'} yapıldı.`, 'success');
        await this.renderAdminUsersList();
      } else {
        this.showToast('Paket güncellenemedi.', 'error');
      }
    }
  }

  initContentProtection() {
    const isAdminSession = () => {
      const doc = window.firebaseService && window.firebaseService.currentUserDoc;
      return Boolean(doc && doc.role === 'admin');
    };

    if (!document.getElementById('ekys-protect-style')) {
      const st = document.createElement('style');
      st.id = 'ekys-protect-style';
      st.textContent = [
        'body.ekys-protected #view-quiz-active .quiz-card,',
        'body.ekys-protected #view-quiz-active .quiz-question-text,',
        'body.ekys-protected #view-quiz-active .options-list,',
        'body.ekys-protected #view-quiz-active #quiz-explanation-box,',
        'body.ekys-protected #view-quiz-result .review-card {',
        '  -webkit-user-select: none !important;',
        '  -moz-user-select: none !important;',
        '  user-select: none !important;',
        '  -webkit-touch-callout: none !important;',
        '}',
        '#view-quiz-active .quiz-card { position: relative; overflow: hidden; }',
        '#view-quiz-active .quiz-card > * { position: relative; z-index: 1; }',
        '.ekys-wm-layer {',
        '  position: absolute !important; inset: 0; pointer-events: none; z-index: 0 !important;',
        '  background-repeat: repeat; opacity: 0.065;',
        '}'
      ].join('\n');
      document.head.appendChild(st);
    }

    const applyWatermarkAndLock = () => {
      const admin = isAdminSession();
      document.body.classList.toggle('ekys-protected', !admin);
      const card = document.querySelector('#view-quiz-active .quiz-card');
      if (!card) return;
      let wm = card.querySelector('.ekys-wm-layer');
      if (!wm) {
        wm = document.createElement('div');
        wm.className = 'ekys-wm-layer';
        card.insertBefore(wm, card.firstChild);
      }
      if (admin) {
        wm.style.display = 'none';
        return;
      }
      wm.style.display = 'block';
      const doc = window.firebaseService && window.firebaseService.currentUserDoc;
      const who = (doc && !doc.isDemoGuest && (doc.displayName || doc.username)) ? String(doc.displayName || doc.username).slice(0, 22) : '@ekysrota';
      const safeWho = who.replace(/[<>&"']/g, '');
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="170"><g transform="rotate(-22 160 85)" fill="#e2e8f0" font-family="Segoe UI, sans-serif" font-weight="700"><text x="14" y="74" font-size="14">EKYSrota 2027 • ekysrota.web.app</text><text x="46" y="100" font-size="12">${safeWho}</text></g></svg>`;
      wm.style.backgroundImage = `url("data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}")`;
    };

    applyWatermarkAndLock();
    setInterval(applyWatermarkAndLock, 4000);

    const isInProtectedArea = (target) => {
      if (!target || !target.closest) return false;
      if (target.closest('input, textarea, [contenteditable="true"]')) return false;
      return Boolean(target.closest('#view-quiz-active .quiz-card, #view-quiz-result'));
    };

    document.addEventListener('contextmenu', (e) => {
      if (!isAdminSession() && isInProtectedArea(e.target)) {
        e.preventDefault();
      }
    });

    document.addEventListener('copy', (e) => {
      if (!isAdminSession() && isInProtectedArea(e.target)) {
        e.preventDefault();
      }
    });

    document.addEventListener('keydown', (e) => {
      if (isAdminSession()) return;
      const quizOpen = document.getElementById('view-quiz-active')?.classList.contains('active');
      if (!quizOpen) return;
      if (e.target && e.target.closest && e.target.closest('input, textarea')) return;
      const k = (e.key || '').toLowerCase();
      if ((e.ctrlKey || e.metaKey) && (k === 'c' || k === 'x' || k === 'u' || k === 's' || k === 'p')) {
        e.preventDefault();
      }
    });
  }

  showToast(msg, type = 'info') {
    const container = document.getElementById('toast-container');
    if (!container) return;
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    toast.textContent = msg;
    container.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = '0';
      setTimeout(() => toast.remove(), 300);
    }, 3500);
  }
}

document.addEventListener('DOMContentLoaded', () => {
  window.app = new EKYSApp();
  if (typeof window.app.initContentProtection === 'function') {
    window.app.initContentProtection();
  }
});
