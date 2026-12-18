// EKYS 2027 - Veri Saklama ve Durum Yönetimi Servisi (LocalStorage & IndexedDB)

class StorageService {
  constructor() {
    this.BASE_KEYS = {
      TOPICS: 'ekys_topics_v5',
      QUESTIONS: 'ekys_questions_v6',
      SOURCES: 'ekys_sources_v3',
      CUSTOM_USERS: 'ekys_local_users_v3'
    };

    let initialUser = 'master_admin';
    try {
      if (typeof localStorage !== 'undefined') {
        const sess = JSON.parse(localStorage.getItem('ekys_active_session_v3') || 'null');
        if (sess) {
          initialUser = sess.username || sess.uid || (sess.role === 'admin' ? 'master_admin' : 'student');
        }
      }
    } catch (e) {}

    this.setCurrentUser(initialUser);
    this.cleanupOldVersions();
    this.initDefaults();

    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      const flushPendingWrongPool = () => {
        if (this._wrongPoolWriteTimer) {
          clearTimeout(this._wrongPoolWriteTimer);
          this._wrongPoolWriteTimer = null;
          try {
            localStorage.setItem(this.KEYS.WRONG_POOL, JSON.stringify(this._wrongPoolCache || []));
          } catch (e) {}
        }
      };
      window.addEventListener('pagehide', flushPendingWrongPool);
      window.addEventListener('beforeunload', flushPendingWrongPool);
    }
  }

  normalizeUserKey(userId) {
    let raw = String(userId || 'master_admin').trim().toLowerCase();
    if (raw === 'admin' || raw === 'uid_master_admin' || raw.includes('gokhan') || raw === 'admin@ekysrota.com' || raw === 'yonetici' || raw === 'yönetici') {
      return 'master_admin';
    }
    if (raw.startsWith('uid_')) {
      raw = raw.slice(4);
    }
    const trMap = { 'ç': 'c', 'ğ': 'g', 'ı': 'i', 'i': 'i', 'ö': 'o', 'ş': 's', 'ü': 'u' };
    let normalized = '';
    for (const ch of raw) {
      normalized += trMap[ch] || ch;
    }
    return normalized.replace(/[^a-z0-9_-]/g, '_');
  }

  setCurrentUser(userId) {
    const cleanId = this.normalizeUserKey(userId);
    this.currentUserId = cleanId;

    this.KEYS = {
      ...this.BASE_KEYS,
      WRONG_POOL: `ekys_user_${cleanId}_wrong_pool_v12`,
      FAVORITES: `ekys_user_${cleanId}_favorites_v12`,
      QUIZ_HISTORY: `ekys_user_${cleanId}_quiz_history_v12`,
      SETTINGS: `ekys_user_${cleanId}_settings_v12`,
      STATS: `ekys_user_${cleanId}_stats_v12`
    };

    // Eğer master_admin ise ve eski genel anahtarlarda veri varsa aktar
    if (cleanId === 'master_admin') {
      this.migrateLegacyAdminData();
    } else {
      // Öğrenci ise: Kesinlikle sıfırdan başlar
      if (typeof localStorage !== 'undefined') {
        if (!localStorage.getItem(this.KEYS.WRONG_POOL)) {
          localStorage.setItem(this.KEYS.WRONG_POOL, JSON.stringify([]));
        }
        if (!localStorage.getItem(this.KEYS.FAVORITES)) {
          localStorage.setItem(this.KEYS.FAVORITES, JSON.stringify([]));
        }
        if (!localStorage.getItem(this.KEYS.QUIZ_HISTORY)) {
          localStorage.setItem(this.KEYS.QUIZ_HISTORY, JSON.stringify([]));
        }
      }
    }
  }

  clearUserLocalData(userId) {
    const cleanId = this.normalizeUserKey(userId);
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(`ekys_user_${cleanId}_wrong_pool_v12`);
      localStorage.removeItem(`ekys_user_${cleanId}_favorites_v12`);
      localStorage.removeItem(`ekys_user_${cleanId}_quiz_history_v12`);
      localStorage.removeItem(`ekys_user_${cleanId}_stats_v12`);
      localStorage.removeItem(`ekys_user_${cleanId}_wrong_pool_v10`);
      localStorage.removeItem(`ekys_user_${cleanId}_favorites_v10`);
      localStorage.removeItem(`ekys_user_${cleanId}_quiz_history_v10`);
      localStorage.setItem(`ekys_user_${cleanId}_wrong_pool_v12`, JSON.stringify([]));
      localStorage.setItem(`ekys_user_${cleanId}_favorites_v12`, JSON.stringify([]));
      localStorage.setItem(`ekys_user_${cleanId}_quiz_history_v12`, JSON.stringify([]));
    }
  }

  migrateLegacyAdminData() {
    try {
      if (typeof localStorage === 'undefined') return;
      const oldHistory = localStorage.getItem('ekys_user_master_admin_quiz_history_v10') || localStorage.getItem('ekys_quiz_history_v10');
      if (oldHistory && !localStorage.getItem(this.KEYS.QUIZ_HISTORY)) {
        localStorage.setItem(this.KEYS.QUIZ_HISTORY, oldHistory);
      }
      const oldWrong = localStorage.getItem('ekys_user_master_admin_wrong_pool_v10') || localStorage.getItem('ekys_wrong_pool_v10');
      if (oldWrong && !localStorage.getItem(this.KEYS.WRONG_POOL)) {
        localStorage.setItem(this.KEYS.WRONG_POOL, oldWrong);
      }
      const oldFav = localStorage.getItem('ekys_user_master_admin_favorites_v10') || localStorage.getItem('ekys_favorites_v10');
      if (oldFav && !localStorage.getItem(this.KEYS.FAVORITES)) {
        localStorage.setItem(this.KEYS.FAVORITES, oldFav);
      }
      const oldSet = localStorage.getItem('ekys_user_master_admin_settings_v3') || localStorage.getItem('ekys_settings_v3');
      if (oldSet && !localStorage.getItem(this.KEYS.SETTINGS)) {
        localStorage.setItem(this.KEYS.SETTINGS, oldSet);
      }
    } catch (e) {}
  }

  cleanupOldVersions() {
    // Önceki sürümlerden kalan eski sürümleri temizle
    const oldKeys = [
      'ekys_questions_v6', 'ekys_questions_v5',
      'ekys_local_users_v2', 'ekys_local_users',
      'ekys_wrong_pool_v9', 'ekys_favorites_v9', 'ekys_quiz_history_v9',
      'ekys_wrong_pool_v8', 'ekys_favorites_v8', 'ekys_quiz_history_v8',
      'ekys_wrong_pool_v7', 'ekys_favorites_v7', 'ekys_quiz_history_v7',
      'ekys_wrong_pool_v6', 'ekys_favorites_v6', 'ekys_quiz_history_v6',
      'ekys_wrong_pool_v5', 'ekys_favorites_v5', 'ekys_quiz_history_v5',
      'ekys_wrong_pool', 'ekys_favorites', 'ekys_quiz_history', 'ekys_stats'
    ];
    oldKeys.forEach(k => {
      try { localStorage.removeItem(k); } catch (e) {}
    });
  }

  initDefaults() {
    const realQuestions = (typeof window !== 'undefined') 
      ? (window.EKYS_EXTRACTED_QUESTIONS || window.QUESTIONS_DB || []) 
      : [];

    // Bellek önbelleği (RAM): 2.8 MB veriyi localStorage diske yazıp ana iş parçacığını dondurmayı önler
    this._cachedQuestions = realQuestions;
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(this.KEYS.QUESTIONS);
      }
    } catch(e) {}

    // 2. Dinamik Konu Listesini Sadece Bu Gerçek Testlerden Oluştur
    const dynamicTopicMap = new Map();
    realQuestions.forEach(q => {
      if (q.topicId && !dynamicTopicMap.has(q.topicId)) {
        dynamicTopicMap.set(q.topicId, {
          id: q.topicId,
          name: q.topicName || q.testTitle || q.topicId,
          category: q.category || 'Genel Soru Havuzu',
          icon: q.icon || (q.category && q.category.includes('Coğrafya') ? '🌍' : q.category && q.category.includes('Tarih') ? '🏛️' : '🎯'),
          targetQuestions: 20
        });
      }
    });

    const realTopics = Array.from(dynamicTopicMap.values());
    this.saveTopics(realTopics);

    // 3. Yanlış Defteri & Favoriler & Sınav Geçmişi (Temiz Sıfırlanmış)
    if (!localStorage.getItem(this.KEYS.WRONG_POOL)) {
      localStorage.setItem(this.KEYS.WRONG_POOL, JSON.stringify([]));
    }
    if (!localStorage.getItem(this.KEYS.FAVORITES)) {
      localStorage.setItem(this.KEYS.FAVORITES, JSON.stringify([]));
    }
    if (!localStorage.getItem(this.KEYS.QUIZ_HISTORY)) {
      localStorage.setItem(this.KEYS.QUIZ_HISTORY, JSON.stringify([]));
    }
    if (!localStorage.getItem(this.KEYS.SOURCES)) {
      localStorage.setItem(this.KEYS.SOURCES, JSON.stringify([]));
    }

    // 4. Ayarlar
    if (!localStorage.getItem(this.KEYS.SETTINGS)) {
      const defaultSettings = {
        theme: 'dark',
        targetDate: '2027-02-21T10:15:00',
        aiProvider: 'none',
        geminiApiKey: '',
        groqApiKey: '',
        dailyTarget: 30,
        timerDurationPerQuestion: 90
      };
      localStorage.setItem(this.KEYS.SETTINGS, JSON.stringify(defaultSettings));
    }
  }

  // --- KONU & MÜFREDAT YÖNETİMİ ---
  getTopics() {
    try {
      return JSON.parse(localStorage.getItem(this.KEYS.TOPICS)) || [];
    } catch (e) {
      return [];
    }
  }

  saveTopics(topics) {
    localStorage.setItem(this.KEYS.TOPICS, JSON.stringify(topics));
  }

  addTopic(topic) {
    const topics = this.getTopics();
    const newTopic = {
      id: topic.id || 'topic_' + Date.now(),
      name: topic.name,
      category: topic.category || 'Mevzuat',
      icon: topic.icon || '📚',
      targetQuestions: parseInt(topic.targetQuestions, 10) || 5
    };
    topics.push(newTopic);
    this.saveTopics(topics);
    return newTopic;
  }

  deleteTopic(topicId) {
    let topics = this.getTopics();
    topics = topics.filter(t => t.id !== topicId);
    this.saveTopics(topics);
    return topics;
  }

  // --- SORULAR ---
  getQuestions() {
    if (this._cachedQuestions && Array.isArray(this._cachedQuestions) && this._cachedQuestions.length > 0) {
      return this._cachedQuestions;
    }
    const dbQuestions = (typeof window !== 'undefined') 
      ? (window.EKYS_EXTRACTED_QUESTIONS || window.QUESTIONS_DB || []) 
      : [];
    this._cachedQuestions = dbQuestions;
    return dbQuestions;
  }

  getQuestionMap() {
    const questions = this.getQuestions();
    if (this._cachedQuestionMap && this._cachedQuestionMapSize === questions.length && questions.length > 0) {
      return this._cachedQuestionMap;
    }
    const map = new Map();
    for (let i = 0; i < questions.length; i++) {
      const q = questions[i];
      if (q && q.id) map.set(q.id, q);
    }
    this._cachedQuestionMap = map;
    this._cachedQuestionMapSize = questions.length;
    return map;
  }

  saveQuestions(questions) {
    localStorage.setItem(this.KEYS.QUESTIONS, JSON.stringify(questions));
  }

  addQuestion(q) {
    const questions = this.getQuestions();
    const newQ = {
      id: q.id || 'q_' + Date.now(),
      topicId: q.topicId,
      topicName: q.topicName || '',
      category: q.category || 'Genel',
      questionNumber: q.questionNumber || (questions.length + 1),
      questionText: q.questionText || q.question || '',
      hasImage: !!q.hasImage,
      image: q.image || '',
      options: q.options || [
        { key: 'A', text: 'A' },
        { key: 'B', text: 'B' },
        { key: 'C', text: 'C' },
        { key: 'D', text: 'D' },
        { key: 'E', text: 'E' }
      ],
      correctAnswer: q.correctAnswer || 'A',
      explanation: q.explanation || ''
    };
    questions.push(newQ);
    this.saveQuestions(questions);
    return newQ;
  }

  addQuestions(newQuestions) {
    const existing = this.getQuestions();
    const merged = [...existing];
    
    newQuestions.forEach(q => {
      if (!merged.find(item => item.id === q.id)) {
        merged.push(q);
      }
    });

    this.saveQuestions(merged);
    return merged;
  }

  getQuestionsByTopic(topicId) {
    const all = this.getQuestions();
    return all.filter(q => q.topicId === topicId);
  }

  getQuestionsByCategory(category) {
    const all = this.getQuestions();
    return all.filter(q => q.category === category);
  }

  // --- YANLIŞ HAVUZU (YANLIŞ DEFTERİ) ---
  getWrongPool() {
    if (Array.isArray(this._wrongPoolCache)) {
      return this._wrongPoolCache;
    }
    try {
      const pool = JSON.parse(localStorage.getItem(this.KEYS.WRONG_POOL)) || [];
      let changed = false;
      const migKey = 'ekys2027_wrong_pool_v243_secenek_a';
      const needsV243Fix = !localStorage.getItem(migKey);
      const qMap = this.getQuestionMap();

      pool.forEach(item => {
        if (needsV243Fix) {
          const baseTime = item.addedDate ? new Date(item.addedDate).getTime() : Date.now();
          item.srsStage = 1;
          item.wrongCount = 1;
          item.isCritical = false;
          item.nextReviewDate = new Date(baseTime + 24 * 60 * 60 * 1000).toISOString();
          delete item.lastReviewedDate;
          changed = true;
        }
        // Toplam yanlış sayısını koru (totalWrongCount)
        if (!item.totalWrongCount || Number(item.totalWrongCount) < (Number(item.wrongCount) || 1)) {
          item.totalWrongCount = Number(item.wrongCount) || 1;
          changed = true;
        }
        if ((item.srsStage || 1) >= 2 && (item.isCritical || Number(item.wrongCount) >= 2)) {
          item.isCritical = false;
          item.wrongCount = 1;
          changed = true;
        }
        // ADIM 1: Güncel soru bankası (questions-db.js) ile senkronize et (Stale Snapshot Fix)
        const freshQ = item.id ? qMap.get(item.id) : null;
        if (freshQ) {
          const freshText = freshQ.questionText || freshQ.question || '';
          if (freshText && item.questionText !== freshText) {
            item.questionText = freshText;
            item.question = freshText;
            changed = true;
          }
          if (freshQ.correctAnswer && item.correctAnswer !== freshQ.correctAnswer) {
            item.correctAnswer = freshQ.correctAnswer;
            changed = true;
          }
          if (freshQ.explanation && item.explanation !== freshQ.explanation) {
            item.explanation = freshQ.explanation;
            changed = true;
          }
          if (Array.isArray(freshQ.options) && freshQ.options.length > 0) {
            item.options = freshQ.options;
          }
          if (freshQ.topicId && !item.topicId) item.topicId = freshQ.topicId;
          if (freshQ.topicName && item.topicName !== freshQ.topicName) item.topicName = freshQ.topicName;
          if (freshQ.category && item.category !== freshQ.category) item.category = freshQ.category;
          if (freshQ.testTitle && item.testTitle !== freshQ.testTitle) item.testTitle = freshQ.testTitle;
          if (freshQ.hasImage && !item.hasImage) item.hasImage = freshQ.hasImage;
          if (freshQ.image && !item.image) item.image = freshQ.image;
        }
      });

      if (needsV243Fix) {
        localStorage.setItem(migKey, '1');
      }
      if (changed) {
        localStorage.setItem(this.KEYS.WRONG_POOL, JSON.stringify(pool));
      }
      this._wrongPoolCache = pool;
      return pool;
    } catch (e) {
      return [];
    }
  }

  _persistWrongPoolAsync(pool) {
    this._wrongPoolCache = pool;
    if (this._wrongPoolWriteTimer) {
      clearTimeout(this._wrongPoolWriteTimer);
    }
    this._wrongPoolWriteTimer = setTimeout(() => {
      this._wrongPoolWriteTimer = null;
      try {
        localStorage.setItem(this.KEYS.WRONG_POOL, JSON.stringify(this._wrongPoolCache || []));
      } catch (e) {}
    }, 0);
  }

  _getRemovedWrongPoolKey() {
    return `ekys_wrong_pool_removed_v1_${this.currentUserId || 'master_admin'}`;
  }

  _getRemovedWrongPoolMap() {
    try {
      return JSON.parse(localStorage.getItem(this._getRemovedWrongPoolKey()) || '{}') || {};
    } catch (e) {
      return {};
    }
  }

  _markRemovedFromWrongPool(questionId, ts = Date.now()) {
    if (!questionId) return;
    try {
      const map = this._getRemovedWrongPoolMap();
      map[questionId] = ts;
      localStorage.setItem(this._getRemovedWrongPoolKey(), JSON.stringify(map));
    } catch (e) {}
  }

  _clearRemovedFromWrongPool(questionId) {
    if (!questionId) return;
    try {
      const map = this._getRemovedWrongPoolMap();
      if (map[questionId]) {
        delete map[questionId];
        localStorage.setItem(this._getRemovedWrongPoolKey(), JSON.stringify(map));
      }
    } catch (e) {}
  }

  addToWrongPool(question, userAnswer, options = {}) {
    const pool = this.getWrongPool();
    const existing = pool.find(item => item.id === question.id);
    const nowMs = Date.now();
    this._lastLocalWrongPoolUpdate = nowMs;
    this._clearRemovedFromWrongPool(question.id);
    const nowIso = new Date(nowMs).toISOString();
    const nextDayIso = new Date(nowMs + 24 * 60 * 60 * 1000).toISOString(); // 1. Gün tekrarı
    const preserveStage = Boolean(options && options.preserveStage);

    if (existing) {
      const prevStageWrong = Number(existing.wrongCount) || 1;
      const prevTotalWrong = Math.max(Number(existing.totalWrongCount) || 1, prevStageWrong);
      existing.wrongCount = prevStageWrong + 1;
      existing.totalWrongCount = prevTotalWrong + 1;
      if (!preserveStage) {
        existing.srsStage = 1; // Tekrar yanlış yapıldığında 1. Aşamaya (1. Gün) sıfırlanır
        existing.isCritical = existing.wrongCount >= 2;
        existing.firstPassDone = false;
        existing.earlyReviewDone = false;
        existing.nextReviewDate = nextDayIso;
      }
      existing.lastWrongDate = nowIso;
      existing.lastUserAnswer = userAnswer;
    } else {
      pool.push({
        ...question,
        wrongCount: 1,
        totalWrongCount: 1,
        srsStage: 1,
        isCritical: false,
        firstPassDone: false,
        earlyReviewDone: false,
        addedDate: nowIso,
        lastWrongDate: nowIso,
        nextReviewDate: nextDayIso,
        lastUserAnswer: userAnswer
      });
    }

    this._persistWrongPoolAsync(pool);
    this.syncCloud();
    return pool;
  }

  advanceWrongPoolReview(questionId, options = {}) {
    let pool = this.getWrongPool();
    const idx = pool.findIndex(item => item.id === questionId);
    if (idx === -1) return { status: 'not_found' };

    const item = pool[idx];
    const currentStage = item.srsStage || 1;
    const isCriticalItem = Boolean(item.isCritical) || (Number(item.wrongCount) || 1) >= 2;
    const forceAdvance = Boolean(options && options.forceAdvance);
    const now = Date.now();
    const nextTime = item.nextReviewDate ? new Date(item.nextReviewDate).getTime() : 0;

    // ADIM 4: 1. Aşamadaki sorular (veya Kritik Sorular) aynı gün içinde doğru tekrar edildiğinde 24 saat kilidine takılmadan
    // İlk Tekrar Tamamlandı (✓) olarak onaylanır ve doğrudan 2. Aşamaya (7. Gün Tekrarı) yükselir.
    // 2. ve 3. Aşamadaki sorular ise günü gelmeden çözülürse (forceAdvance değilse) "Ara Tekrar Yapıldı (✓)" işareti alır.
    if (currentStage >= 2 && !isCriticalItem && !forceAdvance && nextTime && nextTime > now) {
      const daysLeft = Math.max(1, Math.ceil((nextTime - now) / (1000 * 60 * 60 * 24)));
      item.earlyReviewDone = true;
      item.lastReviewedDate = new Date(now).toISOString();
      this._persistWrongPoolAsync(pool);
      return { status: 'not_due_yet', stage: currentStage, daysLeft };
    }
    this._lastLocalWrongPoolUpdate = now;

    // ADIM 5: Toplam yanlış sayısını (totalWrongCount) kaybetmeden koru
    const preservedTotalWrong = Math.max(Number(item.totalWrongCount) || 1, Number(item.wrongCount) || 1);

    if (currentStage === 1) {
      item.srsStage = 2;
      item.isCritical = false;
      item.totalWrongCount = preservedTotalWrong;
      item.wrongCount = 1;
      item.firstPassDone = true;
      item.earlyReviewDone = false;
      item.lastReviewedDate = new Date(now).toISOString();
      item.nextReviewDate = new Date(now + 7 * 24 * 60 * 60 * 1000).toISOString();
      this._persistWrongPoolAsync(pool);
      this.syncCloudImmediate();
      return { status: 'advanced', stage: 2, days: 7 };
    } else if (currentStage === 2) {
      item.srsStage = 3;
      item.isCritical = false;
      item.totalWrongCount = preservedTotalWrong;
      item.wrongCount = 1;
      item.earlyReviewDone = false;
      item.lastReviewedDate = new Date(now).toISOString();
      item.nextReviewDate = new Date(now + 30 * 24 * 60 * 60 * 1000).toISOString();
      this._persistWrongPoolAsync(pool);
      this.syncCloudImmediate();
      return { status: 'advanced', stage: 3, days: 30 };
    } else {
      // 3. Aşamayı da doğru tamamladı -> Mezun oldu!
      pool.splice(idx, 1);
      this._markRemovedFromWrongPool(questionId, now);
      this._persistWrongPoolAsync(pool);
      this.syncCloudImmediate();
      return { status: 'graduated', stage: 4, days: 0 };
    }
  }

  removeFromWrongPool(questionId) {
    const now = Date.now();
    this._lastLocalWrongPoolUpdate = now;
    this._markRemovedFromWrongPool(questionId, now);
    let pool = this.getWrongPool().filter(item => item.id !== questionId);
    this._wrongPoolCache = pool;
    localStorage.setItem(this.KEYS.WRONG_POOL, JSON.stringify(pool));
    this.syncCloudImmediate();
    return pool;
  }

  clearWrongPool() {
    this._wrongPoolCache = [];
    localStorage.setItem(this.KEYS.WRONG_POOL, JSON.stringify([]));
    this.syncCloudImmediate();
    return [];
  }

  // --- FAVORİ (YILDIZLI) SORULAR ---
  getFavorites() {
    if (Array.isArray(this._favoritesCache)) {
      return this._favoritesCache;
    }
    try {
      const favs = JSON.parse(localStorage.getItem(this.KEYS.FAVORITES)) || [];
      const qMap = this.getQuestionMap();
      favs.forEach(item => {
        const freshQ = item.id ? qMap.get(item.id) : null;
        if (freshQ) {
          item.questionText = freshQ.questionText || freshQ.question || item.questionText;
          item.question = item.questionText;
          item.options = freshQ.options || item.options;
          item.correctAnswer = freshQ.correctAnswer || item.correctAnswer;
          item.explanation = freshQ.explanation || item.explanation;
          item.topicName = freshQ.topicName || item.topicName;
          item.category = freshQ.category || item.category;
        }
      });
      this._favoritesCache = favs;
      this._favoriteIdSet = new Set(favs.map(item => item && item.id).filter(Boolean));
      return favs;
    } catch (e) {
      return [];
    }
  }

  toggleFavorite(question) {
    let favs = this.getFavorites();
    const idx = favs.findIndex(item => item.id === question.id);
    let isFav = false;

    if (idx !== -1) {
      favs.splice(idx, 1);
      isFav = false;
    } else {
      favs.push({ ...question, favoritedAt: new Date().toISOString() });
      isFav = true;
    }

    this._favoritesCache = favs;
    this._favoriteIdSet = new Set(favs.map(item => item && item.id).filter(Boolean));
    localStorage.setItem(this.KEYS.FAVORITES, JSON.stringify(favs));
    this.syncCloudImmediate();
    return isFav;
  }

  isFavorite(questionId) {
    if (!this._favoriteIdSet) {
      this.getFavorites();
    }
    return this._favoriteIdSet ? this._favoriteIdSet.has(questionId) : false;
  }

  // --- SINAV VE TEST GEÇMİŞİ ---
  getQuizHistory() {
    try {
      return JSON.parse(localStorage.getItem(this.KEYS.QUIZ_HISTORY)) || [];
    } catch (e) {
      return [];
    }
  }

  saveQuizResult(result) {
    const history = this.getQuizHistory();
    const entry = {
      id: 'quiz_' + Date.now(),
      date: new Date().toISOString(),
      title: result.title || 'Genel Test',
      totalQuestions: result.totalQuestions,
      correctCount: result.correctCount,
      wrongCount: result.wrongCount,
      emptyCount: result.emptyCount || 0,
      score: result.score !== undefined ? result.score : (result.totalQuestions > 0 ? ((result.correctCount / result.totalQuestions) * 100) : 0),
      netScore: result.score !== undefined ? result.score : (result.netScore !== undefined ? result.netScore : (result.totalQuestions > 0 ? ((result.correctCount / result.totalQuestions) * 100) : 0)),
      durationSeconds: result.durationSeconds || 0,
      topicId: result.topicId || result.filterKey || 'all',
      filterKey: result.filterKey || result.topicId || '',
      category: result.category || '',
      isDeneme: !!result.isDeneme,
      isCikmis: !!result.isCikmis,
      isScored: result.isScored !== undefined ? !!result.isScored : (!!result.isDeneme || !!result.isCikmis)
    };

    history.unshift(entry);
    localStorage.setItem(this.KEYS.QUIZ_HISTORY, JSON.stringify(history.slice(0, 1000)));
    this.syncCloudImmediate();
    return entry;
  }

  deleteQuizHistory(id) {
    if (!id) return;
    const history = this.getQuizHistory();
    const updated = history.filter(h => h.id !== id && h.date !== id);
    localStorage.setItem(this.KEYS.QUIZ_HISTORY, JSON.stringify(updated));
    this.syncCloud();
    return updated;
  }

  updateQuizHistory(updatedEntry) {
    if (!updatedEntry || !updatedEntry.id) return false;
    const history = this.getQuizHistory();
    const index = history.findIndex(h => h.id === updatedEntry.id || h.date === updatedEntry.id);
    if (index === -1) return false;

    const total = parseInt(updatedEntry.totalQuestions) || ((parseInt(updatedEntry.correctCount) || 0) + (parseInt(updatedEntry.wrongCount) || 0) + (parseInt(updatedEntry.emptyCount) || 0));
    const correct = parseInt(updatedEntry.correctCount) || 0;
    const wrong = parseInt(updatedEntry.wrongCount) || 0;
    const empty = parseInt(updatedEntry.emptyCount) || 0;
    const score = total > 0 ? ((correct / total) * 100) : 0;

    history[index] = {
      ...history[index],
      title: updatedEntry.title || history[index].title,
      totalQuestions: total,
      correctCount: correct,
      wrongCount: wrong,
      emptyCount: empty,
      score: history[index].isDeneme || history[index].isCikmis ? (score) : score,
      netScore: score,
      date: updatedEntry.date || history[index].date
    };

    localStorage.setItem(this.KEYS.QUIZ_HISTORY, JSON.stringify(history));
    this.syncCloud();
    return true;
  }

  clearQuizHistory() {
    localStorage.setItem(this.KEYS.QUIZ_HISTORY, JSON.stringify([]));
    this.syncCloud();
  }

  // --- KAYNAKLAR (PDF / METİN) ---
  getSources() {
    try {
      return JSON.parse(localStorage.getItem(this.KEYS.SOURCES)) || [];
    } catch (e) {
      return [];
    }
  }

  addSource(source) {
    const sources = this.getSources();
    const newSource = {
      id: 'src_' + Date.now(),
      type: source.type || 'pdf',
      title: source.title,
      text: source.text || '',
      size: source.size || '0 KB',
      topicId: source.topicId || 'mevzuat-657',
      topicName: source.topicName || 'Genel',
      createdAt: new Date().toISOString()
    };
    sources.unshift(newSource);
    localStorage.setItem(this.KEYS.SOURCES, JSON.stringify(sources));
    this.syncCloud();
    return newSource;
  }

  deleteSource(id) {
    let sources = this.getSources();
    sources = sources.filter(s => s.id !== id);
    localStorage.setItem(this.KEYS.SOURCES, JSON.stringify(sources));
    this.syncCloud();
    return sources;
  }

  // --- AYARLAR & GÜNLÜK HEDEF ---
  getSettings() {
    try {
      return JSON.parse(localStorage.getItem(this.KEYS.SETTINGS)) || {};
    } catch (e) {
      return {};
    }
  }

  saveSettings(settings) {
    localStorage.setItem(this.KEYS.SETTINGS, JSON.stringify(settings));
    this.syncCloud();
  }

  getDailyTarget() {
    const s = this.getSettings();
    return parseInt(s.dailyTarget, 10) || 30;
  }

  setDailyTarget(count) {
    const s = this.getSettings();
    const val = Math.max(5, parseInt(count, 10) || 30);
    s.dailyTarget = val;
    this.saveSettings(s);
    return val;
  }

  syncCloud() {
    if (this._syncTimer) {
      clearTimeout(this._syncTimer);
    }
    this._syncTimer = setTimeout(() => {
      if (typeof window !== 'undefined' && window.firebaseService) {
        window.firebaseService.syncAllDataToCloud();
      }
    }, 2500);
  }

  syncCloudImmediate() {
    if (this._syncTimer) {
      clearTimeout(this._syncTimer);
      this._syncTimer = null;
    }
    if (typeof window !== 'undefined' && window.firebaseService) {
      window.firebaseService.syncAllDataToCloud();
    }
  }

  _compactWrongItemForCloud(item, qMap) {
    if (!item || !item.id) return item;
    // Soru zaten yerleşik questions-db.js içinde varsa dev metin/şık/çözüm HTML'ini buluta kopyalama (1 MiB Firestore limit koruması)
    if (qMap && qMap.has(item.id)) {
      const compact = { id: item.id };
      const keepKeys = [
        'lastUserAnswer', 'srsStage', 'wrongCount', 'totalWrongCount', 'isCritical',
        'addedDate', 'lastWrongDate', 'lastReviewedDate', 'nextReviewDate',
        'firstPassDone', 'earlyReviewDone', 'topicId', 'topicName', 'category', 'testTitle'
      ];
      keepKeys.forEach(k => {
        if (item[k] !== undefined && item[k] !== null) compact[k] = item[k];
      });
      return compact;
    }
    return item;
  }

  exportAllData(forCloud = false) {
    // 2.8 MB soru bankasını ayrıştırmadan sadece kullanıcının kişisel durumunu anında döndürür
    const rawWrongPool = this.getWrongPool();
    const qMap = forCloud ? this.getQuestionMap() : null;
    const wrongPoolOut = forCloud
      ? rawWrongPool.map(item => this._compactWrongItemForCloud(item, qMap))
      : rawWrongPool;
    return {
      customQuestions: [],
      wrongPool: wrongPoolOut,
      removedWrongPool: this._getRemovedWrongPoolMap(),
      favorites: this.getFavorites(),
      quizHistory: this.getQuizHistory(),
      sources: this.getSources(),
      settings: this.getSettings()
    };
  }

  // --- TÜM SORU ÇÖZÜM & TEST VERİLERİNİ SIFIRLAMA ---
  clearAllQuizData() {
    this._wrongPoolCache = [];
    this._favoritesCache = [];
    this._favoriteIdSet = new Set();
    localStorage.setItem(this.KEYS.QUIZ_HISTORY, JSON.stringify([]));
    localStorage.setItem(this.KEYS.WRONG_POOL, JSON.stringify([]));
    localStorage.setItem(this.KEYS.FAVORITES, JSON.stringify([]));
    try { localStorage.setItem(this._getRemovedWrongPoolKey(), JSON.stringify({})); } catch (e) {}
    
    // Bulut senkronizasyonunu da anında sıfırla
    if (typeof window !== 'undefined' && window.firebaseService) {
      window.firebaseService.syncAllDataToCloud(true);
    }
  }

  importAllData(data, isRealtimeSync = false) {
    if (!data) return;

    // Eğer veri temizlenmiş veya sıfırlanmışsa doğrudan sıfırla
    if (data.isCleanWipe) {
      this._wrongPoolCache = [];
      this._favoritesCache = [];
      this._favoriteIdSet = new Set();
      localStorage.setItem(this.KEYS.QUIZ_HISTORY, JSON.stringify([]));
      localStorage.setItem(this.KEYS.WRONG_POOL, JSON.stringify([]));
      localStorage.setItem(this.KEYS.FAVORITES, JSON.stringify([]));
      return;
    }

    // 1. Sınav Geçmişini Senkronize Et (Her zaman birleştir, çözülen testler ASLA kaybolmaz)
    if (Array.isArray(data.quizHistory)) {
      const localHistory = this.getQuizHistory();
      const map = new Map();

      // Önce mevcut yerel geçmişi ekle
      localHistory.forEach(h => {
        if (!h) return;
        const key = h.id || `${h.date}_${h.filterKey || h.topicId || ''}_${h.title}`;
        map.set(key, h);
      });

      // Buluttan gelen geçmişi birleştir
      data.quizHistory.forEach(h => {
        if (!h) return;
        const key = h.id || `${h.date}_${h.filterKey || h.topicId || ''}_${h.title}`;
        if (!map.has(key)) {
          map.set(key, h);
        } else {
          // Aynı deneme varsa en yüksek doğru sayısına veya puana sahip olanı muhafaza et
          const existing = map.get(key);
          const existCorrect = Number(existing.correctCount) || 0;
          const newCorrect = Number(h.correctCount) || 0;
          if (newCorrect > existCorrect) {
            map.set(key, { ...existing, ...h });
          }
        }
      });

      const mergedHistory = Array.from(map.values()).sort((a, b) => new Date(b.date) - new Date(a.date));
      localStorage.setItem(this.KEYS.QUIZ_HISTORY, JSON.stringify(mergedHistory.slice(0, 1000)));

      // Yerelde bulutta olmayan yeni çözümler varsa buluta da aktar
      if (mergedHistory.length > data.quizHistory.length && typeof window !== 'undefined' && window.firebaseService) {
        window.firebaseService.syncAllDataToCloud(false);
      }
    }

    // 2. Yanlış Havuzunu Senkronize Et (Silinen/mezun olan kayıtları da bulutla eşitle)
    if (Array.isArray(data.wrongPool) && !(isRealtimeSync && this._lastLocalWrongPoolUpdate && (Date.now() - this._lastLocalWrongPoolUpdate < 10000))) {
      const localWrong = this.getWrongPool();
      const localRemovedMap = this._getRemovedWrongPoolMap();
      const cloudRemovedMap = (data.removedWrongPool && typeof data.removedWrongPool === 'object') ? data.removedWrongPool : {};

      // Yerel ve buluttaki silme/mezuniyet kayıtlarını birleştir (en yeni zaman damgası kazanır)
      const removedMap = { ...localRemovedMap };
      let hasNewerLocalRemoval = false;
      Object.keys(cloudRemovedMap).forEach(qid => {
        const tsCloud = Number(cloudRemovedMap[qid]) || 0;
        const tsLocal = Number(removedMap[qid]) || 0;
        if (tsCloud > tsLocal) removedMap[qid] = tsCloud;
      });
      Object.keys(localRemovedMap).forEach(qid => {
        const tsLocal = Number(localRemovedMap[qid]) || 0;
        const tsCloud = Number(cloudRemovedMap[qid]) || 0;
        if (tsLocal > tsCloud) hasNewerLocalRemoval = true;
      });
      try {
        localStorage.setItem(this._getRemovedWrongPoolKey(), JSON.stringify(removedMap));
      } catch (e) {}

      const map = new Map();
      localWrong.forEach(q => {
        if (q && q.id) {
          const tLocal = new Date(q.lastReviewedDate || q.lastWrongDate || q.addedDate || 0).getTime();
          const removedAt = Number(removedMap[q.id]) || 0;
          if (removedAt && tLocal <= removedAt) {
            return;
          }
          map.set(q.id, q);
        }
      });
      const cloudIdSet = new Set();
      data.wrongPool.forEach(q => {
        if (q && q.id) {
          cloudIdSet.add(q.id);
          const tCloud = new Date(q.lastReviewedDate || q.lastWrongDate || q.addedDate || 0).getTime();
          const removedAt = Number(removedMap[q.id]) || 0;
          if (removedAt && tCloud <= removedAt) {
            return;
          }
          const existing = map.get(q.id);
          if (!existing) {
            map.set(q.id, q);
          } else {
            const tLocal = new Date(existing.lastReviewedDate || existing.lastWrongDate || existing.addedDate || 0).getTime();
            if (tCloud > tLocal) {
              map.set(q.id, { ...existing, ...q });
            }
          }
        }
      });
      const mergedWrongs = Array.from(map.values()).map(item => {
        if ((item.srsStage || 1) >= 2) {
          item.isCritical = false;
          item.wrongCount = 1;
        }
        return item;
      });
      const hasLocalExtraWrong = mergedWrongs.some(item => item && item.id && !cloudIdSet.has(item.id));
      const hadHeavyCloudPayload = data.wrongPool.some(q => q && q.explanation && q.explanation.length > 200);
      this._wrongPoolCache = null;
      localStorage.setItem(this.KEYS.WRONG_POOL, JSON.stringify(mergedWrongs));
      // Compact bulut kayıtlarını questions-db.js ile anında zenginleştir
      this.getWrongPool();

      // Yerelde bulutta olmayan yanlış/silme kaydı varsa veya bulut eski ağır formattaysa sıkıştırılmış hâlini buluta yaz
      if ((hasNewerLocalRemoval || hasLocalExtraWrong || (!isRealtimeSync && hadHeavyCloudPayload)) && typeof window !== 'undefined' && window.firebaseService) {
        window.firebaseService.syncAllDataToCloud(false);
      }
    }

    // 3. Yıldızlı Soruları Senkronize Et (Her zaman birleştir, yerel favoriler ASLA silinmez)
    if (Array.isArray(data.favorites)) {
      const localFav = this.getFavorites();
      const map = new Map();
      localFav.forEach(q => { if (q && q.id) map.set(q.id, q); });
      data.favorites.forEach(q => { if (q && q.id) map.set(q.id, q); });
      this._favoritesCache = null;
      this._favoriteIdSet = null;
      localStorage.setItem(this.KEYS.FAVORITES, JSON.stringify(Array.from(map.values())));
    }

    // 4. Özel Sorular
    if (Array.isArray(data.customQuestions) && data.customQuestions.length > 0) {
      this.addQuestions(data.customQuestions);
    }

    if (data.sources) localStorage.setItem(this.KEYS.SOURCES, JSON.stringify(data.sources));
    if (data.settings) localStorage.setItem(this.KEYS.SETTINGS, JSON.stringify(data.settings));
  }

  // --- YÖNETİCİ TARAFINDAN TANIMLANAN KULLANICILAR (KULLANICI ADI & ŞİFRE) ---
  getCustomUsers() {
    try {
      return JSON.parse(localStorage.getItem(this.KEYS.CUSTOM_USERS)) || [];
    } catch (e) {
      return [];
    }
  }

  saveCustomUser(user) {
    let users = this.getCustomUsers();
    const uname = (user.username || user.email || '').trim().toLowerCase();
    users = users.filter(u => (u.username || u.email || '').trim().toLowerCase() !== uname);
    users.push({
      ...user,
      username: uname,
      createdAt: user.createdAt || new Date().toISOString()
    });
    localStorage.setItem(this.KEYS.CUSTOM_USERS, JSON.stringify(users));
    this.syncCloud();
    return users;
  }

  removeCustomUser(username) {
    let users = this.getCustomUsers();
    const uname = (username || '').trim().toLowerCase();
    users = users.filter(u => (u.username || u.email || '').trim().toLowerCase() !== uname);
    localStorage.setItem(this.KEYS.CUSTOM_USERS, JSON.stringify(users));
    this.syncCloud();
    return users;
  }

  findCustomUser(username, password) {
    const users = this.getCustomUsers();
    const uname = (username || '').trim().toLowerCase();
    return users.find(u => (u.username || u.email || '').trim().toLowerCase() === uname && u.password === password);
  }
}

if (typeof window !== 'undefined') {
  window.storageService = new StorageService();
}
