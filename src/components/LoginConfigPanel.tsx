import React, { useEffect, useState, useRef } from 'react';
import { Button, Input, Select, Switch, Message } from '@arco-design/web-react';
import { IconSettings, IconUp, IconDown } from '@arco-design/web-react/icon';
import { settingsApi } from '../api';
import { useBrand } from '../contexts/BrandContext';

// ===== Types =====
export interface LoginConfig {
  login_title: string;
  login_subtitle: string;
  login_welcome_text: string;
  login_welcome_subtext: string;
  login_footer_text: string;
  login_bg_color1: string;
  login_bg_color2: string;
  login_cover_type: string;
  login_bg_image_url: string;
  login_logo_url: string;
  login_dynamic_background: string;
  ui_menu_order: string;
  ui_theme_mode: string;
  ui_sidebar_compact: string;
  ui_font_size: string;
  ui_primary_color: string;
}

// ===== Defaults =====
export const DEFAULT_LOGIN_CONFIG: LoginConfig = {
  login_title: 'AI智能排班系统',
  login_subtitle: '智能排班 · 高效管理 · AI驱动',
  login_welcome_text: '欢迎回来',
  login_welcome_subtext: '请登录你的账号以继续',
  login_footer_text: '默认管理员账号: admin / admin123',
  login_bg_color1: '#0f172a',
  login_bg_color2: '#1e3a5f',
  login_cover_type: 'gradient',
  login_bg_image_url: '',
  login_logo_url: '',
  login_dynamic_background: 'true',
  ui_menu_order: JSON.stringify([
    '/',
    '/my-schedule',
    '/schedules',
    '/employees',
    '/departments',
    '/shifts',
    '/ai-assistant',
    '/leaves',
    '/leave-balances',
    '/swaps',
    '/templates',
    '/reports',
    '/operation-logs',
    '/notifications',
    '/settings',
    '/api-guide',
  ]),
  ui_theme_mode: 'light',
  ui_sidebar_compact: 'false',
  ui_font_size: '14',
  ui_primary_color: '#0052D9',
};

export const COVER_OPTIONS = [
  { value: 'gradient', label: '渐变背景' },
  { value: 'wave', label: '抽象波纹' },
  { value: 'stars', label: '星空壁纸' },
  { value: 'image', label: '自定义图片' },
];

export const MENU_DEFAULT_ORDER = [
  '/',
  '/my-schedule',
  '/schedules',
  '/employees',
  '/departments',
  '/shifts',
  '/ai-assistant',
  '/leaves',
  '/leave-balances',
  '/swaps',
  '/templates',
  '/reports',
  '/operation-logs',
  '/notifications',
  '/settings',
  '/api-guide',
];

export const MENU_LABELS: Record<string, string> = {
  '/': '仪表盘',
  '/my-schedule': '我的工作台',
  '/schedules': '排班管理',
  '/employees': '员工管理',
  '/departments': '部门管理',
  '/shifts': '班次管理',
  '/ai-assistant': 'AI助手',
  '/leaves': '请假管理',
  '/leave-balances': '假期余额',
  '/swaps': '换班管理',
  '/templates': '排班模板',
  '/reports': '报表中心',
  '/operation-logs': '操作日志',
  '/notifications': '消息通知',
  '/settings': '系统设置',
  '/api-guide': 'API接口指引',
};

// ===== Utility Functions =====
export function applyUISettings(cfg: Partial<LoginConfig>) {
  const root = document.documentElement;
  if (cfg.ui_theme_mode) {
    localStorage.setItem('ui_theme_mode', cfg.ui_theme_mode);
    if (cfg.ui_theme_mode === 'dark') {
      root.setAttribute('theme-mode', 'dark');
    } else if (cfg.ui_theme_mode === 'light') {
      root.removeAttribute('theme-mode');
    } else {
      const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      if (prefersDark) root.setAttribute('theme-mode', 'dark');
      else root.removeAttribute('theme-mode');
    }
  }
  if (cfg.ui_primary_color) {
    localStorage.setItem('ui_primary_color', cfg.ui_primary_color);
    root.style.setProperty('--td-brand-color', cfg.ui_primary_color);
    root.style.setProperty('--td-brand-color-hover', cfg.ui_primary_color + 'cc');
    root.style.setProperty('--td-brand-color-active', cfg.ui_primary_color + 'dd');
  }
  if (cfg.ui_font_size) {
    localStorage.setItem('ui_font_size', cfg.ui_font_size);
    root.style.setProperty('--td-font-size-body-medium', cfg.ui_font_size + 'px');
    root.style.fontSize = cfg.ui_font_size + 'px';
  }
  if (cfg.ui_sidebar_compact !== undefined) {
    localStorage.setItem('ui_sidebar_compact', cfg.ui_sidebar_compact);
    window.dispatchEvent(new Event('ui-settings-updated'));
  }
}

export function restoreUISettings() {
  const theme = localStorage.getItem('ui_theme_mode');
  const color = localStorage.getItem('ui_primary_color');
  const fontSize = localStorage.getItem('ui_font_size');
  if (theme || color || fontSize) {
    applyUISettings({
      ui_theme_mode: theme || 'light',
      ui_primary_color: color || '#0052D9',
      ui_font_size: fontSize || '14',
      ui_sidebar_compact: localStorage.getItem('ui_sidebar_compact') || 'false',
    } as LoginConfig);
  }
}

export function getMenuOrderFromStorage(): string[] {
  try {
    const raw = localStorage.getItem('ui_menu_order');
    if (!raw) return MENU_DEFAULT_ORDER;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return MENU_DEFAULT_ORDER;
    return parsed;
  } catch {
    return MENU_DEFAULT_ORDER;
  }
}

export function updateMenuOrderStorage(order: string[]) {
  localStorage.setItem('ui_menu_order', JSON.stringify(order));
}

// ===== LoginConfigPanel Component =====
interface LoginConfigPanelProps {
  onClose?: () => void;
  embedded?: boolean;
}

export function LoginConfigPanel({ onClose, embedded }: LoginConfigPanelProps) {
  const [config, setConfig] = useState<LoginConfig>(DEFAULT_LOGIN_CONFIG);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [menuOrder, setMenuOrder] = useState<string[]>(getMenuOrderFromStorage());
  const { updateBrand } = useBrand();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const logoInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    settingsApi.getLoginSettings().then(res => {
      if (res.code === 0 && res.data) {
        const merged = {
          ...DEFAULT_LOGIN_CONFIG,
          ...Object.fromEntries(
            Object.entries(res.data!).filter(([, v]) => v !== null && v !== undefined && v !== '')
          ),
        };
        setConfig(prev => ({ ...prev, ...merged }));
        if (merged.ui_menu_order) {
          try {
            const order = JSON.parse(merged.ui_menu_order);
            if (Array.isArray(order)) {
              setMenuOrder(order);
              updateMenuOrderStorage(order);
            }
          } catch {
            // ignore
          }
        }
      }
    }).catch(() => {});
  }, []);

  const handleSave = async () => {
    setSaving(true);
    try {
      const payload = {
        ...config,
        ui_menu_order: JSON.stringify(menuOrder),
      };
      const res = await settingsApi.saveLoginSettings(payload);
      if (res.code === 0) {
        updateBrand(config.login_title, config.login_subtitle);
        updateMenuOrderStorage(menuOrder);
        window.dispatchEvent(new Event('menu-order-updated'));
        applyUISettings(config);
        Message.success('配置已保存并应用');
      } else {
        Message.error(res.message || '保存失败');
      }
    } catch {
      Message.error('保存失败');
    }
    setSaving(false);
  };

  const handleReset = () => {
    setConfig(DEFAULT_LOGIN_CONFIG);
    setMenuOrder(MENU_DEFAULT_ORDER);
    updateBrand(DEFAULT_LOGIN_CONFIG.login_title, DEFAULT_LOGIN_CONFIG.login_subtitle);
    updateMenuOrderStorage(MENU_DEFAULT_ORDER);
    if (!embedded) {
      applyUISettings(DEFAULT_LOGIN_CONFIG);
    }
    Message.info('已恢复默认配置，请点击保存生效');
  };

  const updateField = (key: keyof LoginConfig, value: string) => {
    setConfig(prev => ({ ...prev, [key]: value }));
  };

  const handleImageUpload = async (file: File, field: 'login_bg_image_url' | 'login_logo_url') => {
    if (!file.type.startsWith('image/')) {
      Message.error('请选择图片文件');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      Message.error('图片大小不能超过 2MB');
      return;
    }
    setUploading(true);
    try {
      const reader = new FileReader();
      const base64 = await new Promise<string>((resolve, reject) => {
        reader.onload = () => resolve(reader.result as string);
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
      const res = await settingsApi.uploadImage(base64, file.name.replace(/\.[^.]+$/, ''));
      if (res.code === 0 && res.data?.url) {
        updateField(field, res.data.url);
        Message.success('图片上传成功');
      } else {
        Message.error(res.message || '上传失败');
      }
    } catch {
      Message.error('上传失败');
    }
    setUploading(false);
  };

  const moveMenuItem = (index: number, direction: 'up' | 'down') => {
    const target = direction === 'up' ? index - 1 : index + 1;
    if (target < 0 || target >= menuOrder.length) return;
    const next = [...menuOrder];
    [next[index], next[target]] = [next[target], next[index]];
    setMenuOrder(next);
  };

  const handleResetMenuOrder = () => {
    setMenuOrder(MENU_DEFAULT_ORDER);
    updateMenuOrderStorage(MENU_DEFAULT_ORDER);
    Message.success('路由菜单顺序已恢复默认');
  };

  const headerClass = embedded ? '' : 'dashboard-layout-panel-header';
  const containerClass = embedded ? '' : 'dashboard-layout-panel';

  return (
    <div className={containerClass}>
      {!embedded && (
        <div className={headerClass}>
          <span className="dashboard-layout-panel-title">
            <IconSettings size="16px" style={{ marginRight: 6, verticalAlign: -2 }} />
            登录页配置
          </span>
          <div className="dashboard-layout-panel-actions">
            <Button type="text" size="small" onClick={handleReset}>恢复默认</Button>
            {onClose && <Button type="outline" size="small" onClick={onClose}>取消</Button>}
            <Button type="primary" size="small" loading={saving} onClick={handleSave}>保存</Button>
          </div>
        </div>
      )}

      <div className="login-config-form">
        {/* 品牌信息 */}
        <div className="login-config-section">
          <div className="login-config-section-title">品牌信息</div>
          <div className="login-config-fields">
            <div className="login-config-field">
              <label>系统名称</label>
              <Input
                value={config.login_title}
                onChange={(v) => updateField('login_title', v as string)}
                placeholder="显示在登录页左侧标题"
              />
            </div>
            <div className="login-config-field">
              <label>副标题</label>
              <Input
                value={config.login_subtitle}
                onChange={(v) => updateField('login_subtitle', v as string)}
                placeholder="显示在标题下方"
              />
            </div>
          </div>
        </div>

        {/* 登录区文字 */}
        <div className="login-config-section">
          <div className="login-config-section-title">登录区文字</div>
          <div className="login-config-fields">
            <div className="login-config-field">
              <label>欢迎语</label>
              <Input
                value={config.login_welcome_text}
                onChange={(v) => updateField('login_welcome_text', v as string)}
                placeholder="如：欢迎回来"
              />
            </div>
            <div className="login-config-field">
              <label>欢迎副文字</label>
              <Input
                value={config.login_welcome_subtext}
                onChange={(v) => updateField('login_welcome_subtext', v as string)}
                placeholder="如：请登录你的账号以继续"
              />
            </div>
            <div className="login-config-field">
              <label>底部提示</label>
              <Input
                value={config.login_footer_text}
                onChange={(v) => updateField('login_footer_text', v as string)}
                placeholder="显示在登录按钮下方"
              />
            </div>
          </div>
        </div>

        {/* 背景配色 */}
        <div className="login-config-section">
          <div className="login-config-section-title">背景配色</div>
          <div className="login-config-fields">
            <div className="login-config-field">
              <label>渐变色1</label>
              <div className="login-config-color-row">
                <input
                  type="color"
                  value={config.login_bg_color1}
                  onChange={(e) => updateField('login_bg_color1', e.target.value)}
                  style={{ width: 32, height: 32, border: 'none', padding: 0, cursor: 'pointer' }}
                />
                <Input
                  value={config.login_bg_color1}
                  onChange={(v) => updateField('login_bg_color1', v as string)}
                  style={{ width: 120 }}
                />
              </div>
            </div>
            <div className="login-config-field">
              <label>渐变色2</label>
              <div className="login-config-color-row">
                <input
                  type="color"
                  value={config.login_bg_color2}
                  onChange={(e) => updateField('login_bg_color2', e.target.value)}
                  style={{ width: 32, height: 32, border: 'none', padding: 0, cursor: 'pointer' }}
                />
                <Input
                  value={config.login_bg_color2}
                  onChange={(v) => updateField('login_bg_color2', v as string)}
                  style={{ width: 120 }}
                />
              </div>
            </div>
          </div>
          <div
            className="login-config-preview-bar"
            style={{
              background: `linear-gradient(135deg, ${config.login_bg_color1} 0%, ${config.login_bg_color2} 50%, ${config.login_bg_color1} 100%)`,
            }}
          />
        </div>

        {/* 背景样式 */}
        <div className="login-config-section">
          <div className="login-config-section-title">背景样式</div>
          <div className="login-config-fields">
            <div className="login-config-field">
              <label>封面类型</label>
              <Select
                value={config.login_cover_type}
                options={COVER_OPTIONS}
                onChange={(value) => updateField('login_cover_type', value as string)}
                style={{ width: '100%' }}
              />
            </div>
            {config.login_cover_type === 'image' && (
              <div className="login-config-field">
                <label>背景图片</label>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <Input
                    value={config.login_bg_image_url}
                    onChange={(v) => updateField('login_bg_image_url', v as string)}
                    placeholder="输入URL或上传图片"
                    style={{ flex: 1 }}
                  />
                  <Button
                    size="small"
                    type="outline"
                    loading={uploading}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    上传
                  </Button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/jpg"
                    style={{ display: 'none' }}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) handleImageUpload(file, 'login_bg_image_url');
                      e.target.value = '';
                    }}
                  />
                </div>
                <div style={{ marginTop: 4, fontSize: 12, color: 'var(--td-text-color-placeholder)' }}>
                  支持 JPG/PNG/WebP 格式，建议分辨率 1920×1080，文件不超过 2MB，背景图片将自适应铺满全屏
                </div>
                {config.login_bg_image_url && (
                  <div className="login-config-image-preview">
                    <img src={config.login_bg_image_url} alt="背景预览" />
                  </div>
                )}
              </div>
            )}
            <div className="login-config-field" style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <label style={{ minWidth: 82 }}>动态背景</label>
              <Switch
                checked={config.login_dynamic_background === 'true'}
                onChange={(checked) => updateField('login_dynamic_background', checked ? 'true' : 'false')}
              />
            </div>
          </div>
        </div>

        {/* Logo 上传 */}
        <div className="login-config-section">
          <div className="login-config-section-title">Logo 图片</div>
          <div className="login-config-fields">
            <div className="login-config-field">
              <label>系统 Logo</label>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <Input
                  value={config.login_logo_url}
                  onChange={(v) => updateField('login_logo_url', v as string)}
                  placeholder="输入URL或上传Logo图片"
                  style={{ flex: 1 }}
                />
                <Button
                  size="small"
                  type="outline"
                  loading={uploading}
                  onClick={() => logoInputRef.current?.click()}
                >
                  上传
                </Button>
                <input
                  ref={logoInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/svg+xml"
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) handleImageUpload(file, 'login_logo_url');
                    e.target.value = '';
                  }}
                />
              </div>
              <div style={{ marginTop: 4, fontSize: 12, color: 'var(--td-text-color-placeholder)' }}>
                支持 PNG/JPG/SVG/WebP 格式，建议正方形图片（≥64×64px），文件不超过 2MB
              </div>
              {config.login_logo_url && (
                <div className="login-config-image-preview" style={{ height: 48 }}>
                  <img src={config.login_logo_url} alt="Logo预览" style={{ maxHeight: 40, objectFit: 'contain' }} />
                </div>
              )}
            </div>
          </div>
        </div>

        {/* 菜单顺序 */}
        <div className="login-config-section">
          <div className="login-config-section-title">路由菜单顺序</div>
          <div className="login-config-fields">
            <div className="login-config-field" style={{ flexDirection: 'column', gap: 8 }}>
              <div style={{ marginBottom: 8, color: 'var(--td-text-color-secondary)' }}>
                可拖动或上下移动菜单项，保存后当前用户侧边栏菜单顺序将同步应用。
              </div>
              {menuOrder.map((path, idx) => (
                <div key={path} className="login-config-menu-item" style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                  <div style={{ flex: 1 }}>{MENU_LABELS[path] || path}</div>
                  <div style={{ display: 'flex', gap: 4 }}>
                    <Button size="small" type="outline" icon={<IconUp />} disabled={idx === 0} onClick={() => moveMenuItem(idx, 'up')} />
                    <Button size="small" type="outline" icon={<IconDown />} disabled={idx === menuOrder.length - 1} onClick={() => moveMenuItem(idx, 'down')} />
                  </div>
                </div>
              ))}
              <Button size="small" type="text" onClick={handleResetMenuOrder}>恢复默认菜单顺序</Button>
            </div>
          </div>
        </div>

        {/* 界面个性化 */}
        <div className="login-config-section">
          <div className="login-config-section-title">界面个性化</div>
          <div className="login-config-fields">
            <div className="login-config-field">
              <label>主题模式</label>
              <Select
                value={config.ui_theme_mode}
                options={[
                  { value: 'light', label: '浅色模式' },
                  { value: 'dark', label: '深色模式' },
                  { value: 'auto', label: '跟随系统' },
                ]}
                onChange={(value) => updateField('ui_theme_mode', value as string)}
                style={{ width: '100%' }}
              />
            </div>
            <div className="login-config-field">
              <label>主题色</label>
              <div className="login-config-color-row">
                <input
                  type="color"
                  value={config.ui_primary_color}
                  onChange={(e) => updateField('ui_primary_color', e.target.value)}
                  style={{ width: 32, height: 32, border: 'none', padding: 0, cursor: 'pointer' }}
                />
                <Input
                  value={config.ui_primary_color}
                  onChange={(v) => updateField('ui_primary_color', v as string)}
                  style={{ width: 120 }}
                />
              </div>
            </div>
            <div className="login-config-field">
              <label>字体大小</label>
              <Select
                value={config.ui_font_size}
                options={[
                  { value: '12', label: '小 (12px)' },
                  { value: '14', label: '默认 (14px)' },
                  { value: '16', label: '大 (16px)' },
                  { value: '18', label: '特大 (18px)' },
                ]}
                onChange={(value) => updateField('ui_font_size', value as string)}
                style={{ width: '100%' }}
              />
            </div>
            <div className="login-config-field" style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <label style={{ minWidth: 82 }}>紧凑侧边栏</label>
              <Switch
                checked={config.ui_sidebar_compact === 'true'}
                onChange={(checked) => updateField('ui_sidebar_compact', checked ? 'true' : 'false')}
              />
            </div>
          </div>
        </div>

        {embedded && (
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 16, padding: '0 4px' }}>
            <Button type="text" onClick={handleReset}>恢复默认</Button>
            <Button type="primary" loading={saving} onClick={handleSave}>保存并应用</Button>
          </div>
        )}
      </div>
    </div>
  );
}
