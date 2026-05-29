import React, { useState, useEffect } from 'react';
import { Outlet, useNavigate, useLocation } from 'react-router-dom';
import { Layout, Menu, Avatar, Dropdown, Button, Badge } from '@arco-design/web-react';
import {
  IconApps,
  IconCalendar,
  IconUser,
  IconFolder,
  IconClockCircle,
  IconBulb,
  IconFile,
  IconSettings,
  IconMenuFold,
  IconMenuUnfold,
  IconPoweroff,
  IconCode,
  IconSwap,
  IconNotification,
  IconDriveFile,
  IconSafe,
  IconHistory,
  IconHome,
} from '@arco-design/web-react/icon';
import { useAuth } from '../contexts/AuthContext';
import { useBrand } from '../contexts/BrandContext';
import { notificationApi, settingsApi } from '../api';
import { resetAllOnboarding } from '../hooks/useOnboarding';
import { OnboardingGuide } from '../components/OnboardingGuide';

const { Sider, Header, Content } = Layout;

const MENU_ORDER_STORAGE_KEY = 'ui_menu_order';

const defaultMenuItems = [
  { key: '/', label: '仪表盘', icon: <IconApps /> },
  { key: '/my-schedule', label: '我的工作台', icon: <IconHome /> },
  { key: '/schedules', label: '排班管理', icon: <IconCalendar /> },
  { key: '/employees', label: '员工管理', icon: <IconUser /> },
  { key: '/departments', label: '部门管理', icon: <IconFolder /> },
  { key: '/shifts', label: '班次管理', icon: <IconClockCircle /> },
  { key: '/ai-assistant', label: 'AI助手', icon: <IconBulb /> },
  { key: '/leaves', label: '请假管理', icon: <IconFile /> },
  { key: '/leave-balances', label: '假期余额', icon: <IconSafe /> },
  { key: '/swaps', label: '换班管理', icon: <IconSwap /> },
  { key: '/templates', label: '排班模板', icon: <IconFile /> },
  { key: '/reports', label: '报表中心', icon: <IconDriveFile /> },
  { key: '/workload', label: '工作量数据', icon: <IconDriveFile /> },
  { key: '/operation-logs', label: '操作日志', icon: <IconHistory /> },
  { key: '/notifications', label: '消息通知', icon: <IconNotification /> },
  { key: '/settings', label: '系统设置', icon: <IconSettings /> },
  { key: '/api-guide', label: 'API接口指引', icon: <IconCode /> },
];

function getStoredMenuOrder() {
  try {
    const raw = localStorage.getItem(MENU_ORDER_STORAGE_KEY);
    if (!raw) return null;
    const order = JSON.parse(raw);
    if (!Array.isArray(order)) return null;
    return order as string[];
  } catch {
    return null;
  }
}

function sortMenuItems(items: typeof defaultMenuItems, order: string[] | null) {
  if (!order) return items;
  const orderMap = new Map(order.map((value, index) => [value, index]));
  return [...items].sort((a, b) => {
    const ai = orderMap.get(a.key);
    const bi = orderMap.get(b.key);
    if (ai === undefined && bi === undefined) return 0;
    if (ai === undefined) return 1;
    if (bi === undefined) return -1;
    return ai - bi;
  });
}

function useIsMobile(breakpoint = 768) {
  const [isMobile, setIsMobile] = useState(window.innerWidth <= breakpoint);
  useEffect(() => {
    const handler = () => setIsMobile(window.innerWidth <= breakpoint);
    window.addEventListener('resize', handler);
    return () => window.removeEventListener('resize', handler);
  }, [breakpoint]);
  return isMobile;
}

export default function MainLayout() {
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('ui_sidebar_compact') === 'true');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [orderedMenuItems, setOrderedMenuItems] = useState<typeof defaultMenuItems>(defaultMenuItems);
  const [onboardingKey, setOnboardingKey] = useState(0);
  const isMobile = useIsMobile();
  const navigate = useNavigate();
  const location = useLocation();
  const { user, logout } = useAuth();
  const { title } = useBrand();

  useEffect(() => {
    const storedOrder = getStoredMenuOrder();
    settingsApi.getLoginSettings().then(res => {
      if (res.code === 0 && res.data && res.data.ui_menu_order) {
        try {
          const order = JSON.parse(res.data.ui_menu_order);
          if (Array.isArray(order)) {
            localStorage.setItem(MENU_ORDER_STORAGE_KEY, JSON.stringify(order));
            setOrderedMenuItems(sortMenuItems(defaultMenuItems, order));
            return;
          }
        } catch {
          // fallback to stored or default
        }
      }
      if (storedOrder) {
        setOrderedMenuItems(sortMenuItems(defaultMenuItems, storedOrder));
      }
    }).catch(() => {
      if (storedOrder) {
        setOrderedMenuItems(sortMenuItems(defaultMenuItems, storedOrder));
      }
    });
  }, []);

  // 监听 localStorage 变化，实时同步菜单顺序和侧边栏状态
  useEffect(() => {
    const handleStorage = (e: StorageEvent) => {
      if (e.key === MENU_ORDER_STORAGE_KEY) {
        const order = getStoredMenuOrder();
        setOrderedMenuItems(sortMenuItems(defaultMenuItems, order));
      }
      if (e.key === 'ui_sidebar_compact') {
        setCollapsed(e.newValue === 'true');
      }
    };
    window.addEventListener('storage', handleStorage);

    const handleCustom = () => {
      const order = getStoredMenuOrder();
      setOrderedMenuItems(sortMenuItems(defaultMenuItems, order));
    };
    window.addEventListener('menu-order-updated', handleCustom);

    const handleUIUpdate = () => {
      setCollapsed(localStorage.getItem('ui_sidebar_compact') === 'true');
    };
    window.addEventListener('ui-settings-updated', handleUIUpdate);

    return () => {
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener('menu-order-updated', handleCustom);
      window.removeEventListener('ui-settings-updated', handleUIUpdate);
    };
  }, []);

  const roleLabels: Record<string, string> = { admin: '管理员', manager: '经理', employee: '员工' };

  // Close mobile menu on route change
  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname]);

  // Poll unread notifications
  useEffect(() => {
    const fetchUnread = () => {
      notificationApi.unreadCount().then(res => {
        if (res.code === 0) setUnreadCount((res.data as any)?.count || 0);
      });
    };
    fetchUnread();
    const timer = setInterval(fetchUnread, 30000);
    return () => clearInterval(timer);
  }, []);

  const selectedKeys = [location.pathname];

  const userDropList = (
    <Menu onClickMenuItem={(key) => {
      if (key === 'logout') { logout(); navigate('/login'); }
      if (key === 'settings') navigate('/settings');
      if (key === 'onboarding-reset') { resetAllOnboarding(); setOnboardingKey(k => k + 1); navigate('/'); }
    }}>
      <Menu.Item key="settings">个人设置</Menu.Item>
      <Menu.Item key="onboarding-reset">🔰 新手指引</Menu.Item>
      <Menu.Item key="logout">退出登录</Menu.Item>
    </Menu>
  );

  return (
    <Layout style={{ minHeight: '100vh' }}>
      {/* Mobile overlay */}
      {isMobile && (
        <div
          className={`responsive-sidebar-overlay ${mobileMenuOpen ? 'is-open' : ''}`}
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      <Sider
        className={isMobile ? `responsive-sidebar ${mobileMenuOpen ? 'is-open' : ''}` : 'main-aside-transition'}
        width={240}
        collapsedWidth={64}
        collapsed={isMobile ? false : collapsed}
        style={{
          background: 'var(--sidebar-bg, #F8F9FB)',
          ...(isMobile ? { position: 'fixed', height: '100vh', zIndex: 1000, transform: mobileMenuOpen ? 'translateX(0)' : 'translateX(-100%)', transition: 'transform 0.2s ease' } : {}),
        }}
      >
        <div className="flex items-center h-16 px-4 border-b" style={{ borderColor: 'var(--color-border-2)' }}>
          <IconBulb style={{ fontSize: 28, color: 'rgb(var(--primary-6, 22, 93, 255))', flexShrink: 0 }} />
          {(!collapsed || isMobile) && (
            <span className="ml-2 text-lg font-bold whitespace-nowrap" style={{ color: 'rgb(var(--primary-6, 22, 93, 255))' }}>
              {title}
            </span>
          )}
        </div>
        <div style={{ flex: 1, overflow: 'auto' }}>
          <Menu
            className="sidebar-menu"
            selectedKeys={selectedKeys}
            collapse={isMobile ? false : collapsed}
            onClickMenuItem={(key) => {
              navigate(key);
              if (isMobile) setMobileMenuOpen(false);
            }}
            style={{ border: 'none' }}
          >
            {orderedMenuItems.map((item) => (
              <Menu.Item key={item.key}>
                {item.icon}
                {item.label}
              </Menu.Item>
            ))}
          </Menu>
        </div>
      </Sider>

      <Layout style={{ flex: 1, minWidth: 0, transition: 'all 0.2s' }}>
        <Header
          className="flex items-center justify-between px-4 responsive-header"
          style={{
            height: 56,
            background: 'var(--color-bg-2)',
            borderBottom: '1px solid var(--color-border-2)',
          }}
        >
          <Button
            type="text"
            icon={isMobile ? <IconMenuUnfold /> : (collapsed ? <IconMenuUnfold /> : <IconMenuFold />)}
            onClick={() => isMobile ? setMobileMenuOpen(!mobileMenuOpen) : setCollapsed(!collapsed)}
            style={{ fontSize: 20 }}
          />
          <div className="flex items-center gap-3">
            <Badge count={unreadCount} dotStyle={{ backgroundColor: 'rgb(var(--primary-6))' }}>
              <Button type="text" icon={<IconNotification style={{ fontSize: 20 }} />} onClick={() => navigate('/notifications')} />
            </Badge>
            <Dropdown droplist={userDropList} trigger="click" position="br">
              <div className="flex items-center gap-2 cursor-pointer hover:opacity-80">
                <Avatar size={32} style={{ backgroundColor: 'rgb(var(--primary-6))' }}>
                  {user?.name?.[0] || 'U'}
                </Avatar>
                {!isMobile && (
                  <div className="text-sm">
                    <div className="font-medium" style={{ color: 'var(--color-text-1)' }}>{user?.name || '用户'}</div>
                    <div className="text-xs" style={{ color: 'var(--color-text-3)' }}>
                      {roleLabels[user?.role || 'employee']}
                    </div>
                  </div>
                )}
              </div>
            </Dropdown>
          </div>
        </Header>

        <OnboardingGuide key={onboardingKey} />

        <Content style={{ background: 'var(--page-bg, #F2F4F8)', padding: 16, overflow: 'auto', minWidth: 0, display: 'flex', flexDirection: 'column', flex: 1 }}>
          <div className="page-animate" key={location.pathname} style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
            <Outlet />
          </div>
        </Content>
      </Layout>
    </Layout>
  );
}
