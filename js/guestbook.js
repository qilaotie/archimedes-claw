// 🏆 通关荣誉留言板：拉取 GitHub Issue #1 全服公共留言 + 本地即时刻碑
window.AC = window.AC || {};

AC.Guestbook = {
  ISSUE_API: 'https://api.github.com/repos/qilaotie/archimedes-claw/issues/1/comments?per_page=30',
  ISSUE_URL: 'https://github.com/qilaotie/archimedes-claw/issues/1',
  STORAGE_KEY: 'ac_guestbook_v1',

  getLocalEntries() {
    try {
      const raw = localStorage.getItem(this.STORAGE_KEY);
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (_) {
      return [];
    }
  },

  addLocalEntry(name, message, meta) {
    const cleanName = (name || '无名叙拉古守卫').trim().slice(0, 20);
    const cleanMsg = (message || '').trim().slice(0, 140);
    if (!cleanMsg) return null;
    const entry = {
      id: `local_${Date.now()}`,
      author: cleanName,
      body: cleanMsg,
      mode: meta.mode || '普通',
      score: meta.score || 0,
      date: new Date().toLocaleDateString('zh-CN'),
      source: 'local',
    };
    const list = this.getLocalEntries();
    list.unshift(entry);
    try {
      localStorage.setItem(this.STORAGE_KEY, JSON.stringify(list.slice(0, 30)));
    } catch (_) {}
    return entry;
  },

  async fetchAllEntries() {
    const local = this.getLocalEntries();
    let remote = [];
    try {
      const res = await fetch(this.ISSUE_API, { headers: { Accept: 'application/vnd.github+json' } });
      if (res.ok) {
        const comments = await res.json();
        remote = comments.map((c) => ({
          id: `gh_${c.id}`,
          author: (c.user && c.user.login) || 'GitHub 玩家',
          body: (c.body || '').slice(0, 240),
          date: c.created_at ? new Date(c.created_at).toLocaleDateString('zh-CN') : '',
          source: 'github',
        })).reverse();
      }
    } catch (_) {
      // 离线或限流时安静回退到本地记录
    }
    return [...local, ...remote];
  },

  formatShareText(name, message, meta) {
    return `🏆 **叙拉古守卫者**：${name || '无名守卫'}\n⚔️ **通关模式**：${meta.mode || '普通'} | 🏅 **得分**：${meta.score || 0}\n💬 **感言**：${message}`;
  },
};
