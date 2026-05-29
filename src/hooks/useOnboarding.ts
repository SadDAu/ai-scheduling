const GLOBAL_ONBOARDING_KEY = 'onboarding_global_seen_v3';
const LS_PREFIX = 'onboarding_seen_';
const GLOBAL_LEGACY_KEYS = ['onboarding_global_seen_v2'];

/** 全局重置新手指引（清除 v3 标记 + v2 标记 + 所有旧版分页标记） */
export function resetAllOnboarding() {
  localStorage.removeItem(GLOBAL_ONBOARDING_KEY);
  for (const k of GLOBAL_LEGACY_KEYS) {
    localStorage.removeItem(k);
  }
  const keys: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k?.startsWith(LS_PREFIX)) keys.push(k);
  }
  keys.forEach(k => localStorage.removeItem(k));
}

// 保留旧版 hook 导出以避免编译错误
export function useOnboarding(_pageKey: string) {
  return {
    show: false,
    hasSeen: true,
    ready: true,
    markSeen: () => {},
    restart: () => {},
  };
}
