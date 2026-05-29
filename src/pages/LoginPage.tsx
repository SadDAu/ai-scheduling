import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Input, Button, Checkbox, Message } from '@arco-design/web-react';
import { IconLock, IconUser, IconBulb, IconCalendar, IconDriveFile, IconClockCircle } from '@arco-design/web-react/icon';
import { useAuth } from '../contexts/AuthContext';
import { useBrand } from '../contexts/BrandContext';
import { settingsApi } from '../api';
import { SNOWADMIN_THEME } from '../types';

// ===== 默认配置 =====
const DEFAULT_LOGIN_CONFIG = {
  login_title: 'AI智能排班系统',
  login_subtitle: '智能排班 · 高效管理 · AI驱动',
  login_welcome_text: '欢迎回来',
  login_welcome_subtext: '请登录你的账号以继续',
  login_footer_text: '默认管理员账号: admin / admin123',
  login_bg_color1: '#0f172a',
  login_bg_color2: '#1e3a5f',
  login_cover_type: 'gradient',
  login_bg_image_url: '',
  login_dynamic_background: 'true',
  login_logo_url: '',
};

function getLoginBackgroundStyle(config: typeof DEFAULT_LOGIN_CONFIG) {
  const gradient = `linear-gradient(135deg, ${config.login_bg_color1} 0%, ${config.login_bg_color2} 50%, ${config.login_bg_color1} 100%)`;
  if (config.login_cover_type === 'image' && config.login_bg_image_url) {
    return {
      backgroundImage: `linear-gradient(135deg, rgba(15, 23, 42, 0.65) 0%, rgba(30, 58, 95, 0.45) 60%, rgba(15, 23, 42, 0.65) 100%), url(${config.login_bg_image_url})`,
      backgroundSize: 'cover',
      backgroundPosition: 'center',
      backgroundRepeat: 'no-repeat',
    };
  }

  if (config.login_cover_type === 'wave') {
    return {
      backgroundImage: `${gradient}, radial-gradient(circle at 20% 20%, rgba(255,255,255,0.14), transparent 18%), radial-gradient(circle at 80% 15%, rgba(255,255,255,0.1), transparent 14%)`,
      backgroundSize: 'cover',
    };
  }

  if (config.login_cover_type === 'stars') {
    return {
      backgroundImage: `${gradient}, radial-gradient(circle at 20% 15%, rgba(255,255,255,0.18), transparent 6%), radial-gradient(circle at 80% 35%, rgba(255,255,255,0.08), transparent 4%), radial-gradient(circle at 50% 50%, rgba(255,255,255,0.06), transparent 2%)`,
      backgroundSize: 'cover',
    };
  }

  return {
    background: gradient,
  };
}

// ===== 浮动粒子组件 =====
function FloatingParticles() {
  const [particles] = useState(() =>
    Array.from({ length: 18 }, (_, i) => ({
      id: i,
      x: Math.random() * 100,
      y: Math.random() * 100,
      size: Math.random() * 6 + 2,
      duration: Math.random() * 20 + 15,
      delay: Math.random() * -20,
      opacity: Math.random() * 0.15 + 0.05,
    }))
  );

  return (
    <div className="login-particles">
      {particles.map((p) => (
        <div
          key={p.id}
          className="login-particle"
          style={{
            left: `${p.x}%`,
            top: `${p.y}%`,
            width: p.size,
            height: p.size,
            opacity: p.opacity,
            animationDuration: `${p.duration}s`,
            animationDelay: `${p.delay}s`,
          }}
        />
      ))}
    </div>
  );
}

// ===== 特性卡片 =====
function FeatureCard({ icon, title, desc, color, delay }: {
  icon: React.ReactNode; title: string; desc: string; color: string; delay: number;
}) {
  return (
    <div className="login-feature-card login-animate-in" style={{ animationDelay: `${delay}ms` }}>
      <div className="login-feature-icon" style={{ background: `${color}18`, color }}>
        {icon}
      </div>
      <div className="login-feature-text">
        <div className="login-feature-title">{title}</div>
        <div className="login-feature-desc">{desc}</div>
      </div>
    </div>
  );
}

// ===== 实时时钟（与仪表盘同风格） =====
function LoginClock() {
  const [time, setTime] = useState(new Date());
  useEffect(() => {
    const timer = setInterval(() => setTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const weekDays = ['日', '一', '二', '三', '四', '五', '六'];
  const h = time.getHours().toString().padStart(2, '0');
  const m = time.getMinutes().toString().padStart(2, '0');
  const s = time.getSeconds().toString().padStart(2, '0');

  return (
    <div className="login-clock">
      <IconClockCircle style={{ color: 'rgba(255,255,255,0.7)', fontSize: 16 }} />
      <span className="login-clock-time">
        {h}<span className="clock-blink">:</span>{m}<span className="clock-blink">:</span>{s}
      </span>
      <span className="login-clock-date">
        {time.getMonth() + 1}月{time.getDate()}日 周{weekDays[time.getDay()]}
      </span>
    </div>
  );
}

// ===== 主页面 =====
export default function LoginPage() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const { login } = useAuth();
  const navigate = useNavigate();
  const { updateBrand } = useBrand();

  // 登录页配置
  const [config, setConfig] = useState(DEFAULT_LOGIN_CONFIG);

  useEffect(() => {
    settingsApi.getLoginSettings().then(res => {
      if (res.code === 0 && res.data) {
        const merged = {
          ...DEFAULT_LOGIN_CONFIG,
          ...Object.fromEntries(
            Object.entries(res.data!).filter(([, v]) => v !== null && v !== undefined && v !== '')
          ),
        };
        setConfig(merged);
        if (merged.login_title) updateBrand(merged.login_title, merged.login_subtitle);
      }
    }).catch(() => {});
  }, []);

  const handleLogin = async () => {
    if (!username || !password) {
      Message.warning('请输入用户名和密码');
      return;
    }
    setLoading(true);
    const success = await login(username, password);
    setLoading(false);
    if (success) {
      Message.success('登录成功');
      navigate('/');
    } else {
      Message.error('用户名或密码错误');
    }
  };

  const dynamicEnabled = config.login_dynamic_background !== 'false';
  const pageStyle = getLoginBackgroundStyle(config);

  return (
    <div
      className={`login-page${config.login_cover_type === 'image' && config.login_bg_image_url ? ' login-bg-image' : ''}`}
      style={{ ...pageStyle }}
    >
      {/* 动态背景 */}
      {dynamicEnabled && <FloatingParticles />}

      {/* 左侧品牌区 */}
      <div className="login-brand">
        <div className="login-brand-content">
          {/* 时钟 */}
          <div className="login-brand-clock">
            <LoginClock />
          </div>

          {/* 品牌信息 */}
          <div className="login-brand-info login-animate-in" style={{ animationDelay: '200ms' }}>
            <div className={`login-brand-logo${config.login_logo_url ? ' login-brand-logo-image' : ''}`}>
              {config.login_logo_url ? (
                <img src={config.login_logo_url} alt="系统Logo" className="login-brand-logo-img" />
              ) : (
                <IconBulb style={{ fontSize: 32 }} />
              )}
            </div>
            <h1 className="login-brand-title" style={{ color: SNOWADMIN_THEME.textPrimary }}>{config.login_title}</h1>
            <p className="login-brand-subtitle" style={{ color: SNOWADMIN_THEME.textSecondary }}>
              {config.login_subtitle}
            </p>
          </div>

          {/* 特性展示 */}
          <div className="login-features">
            <FeatureCard
              icon={<IconBulb style={{ fontSize: 22 }} />}
              title="AI智能排班"
              desc="自动生成最优排班方案，减少人工干预"
              color={SNOWADMIN_THEME.primary}
              delay={400}
            />
            <FeatureCard
              icon={<IconCalendar style={{ fontSize: 22 }} />}
              title="灵活排班管理"
              desc="支持多班次、多规则自由配置"
              color={SNOWADMIN_THEME.info}
              delay={500}
            />
            <FeatureCard
              icon={<IconDriveFile style={{ fontSize: 22 }} />}
              title="数据可视化"
              desc="实时统计与可视化报表一目了然"
              color={SNOWADMIN_THEME.success}
              delay={600}
            />
          </div>
        </div>
      </div>

      {/* 右侧登录区 */}
      <div className="login-form-section">
        <div className="login-form-wrapper login-animate-in" style={{ animationDelay: '300ms' }}>
          <div className="login-form-header">
            <h2 className="login-form-title">{config.login_welcome_text}</h2>
            <p className="login-form-subtitle">{config.login_welcome_subtext}</p>
          </div>

          <div className="login-form-body">
            <div className="login-input-group">
              <label className="login-input-label" style={{ color: SNOWADMIN_THEME.textPrimary }}>用户名</label>
              <Input
                prefix={<IconUser />}
                placeholder="请输入用户名"
                value={username}
                onChange={setUsername}
                size="large"
                onKeyDown={(e) => e.key === 'Enter' && handleLogin()}
                className="login-input"
                style={{ borderColor: SNOWADMIN_THEME.border }}
              />
            </div>
            <div className="login-input-group">
              <label className="login-input-label" style={{ color: SNOWADMIN_THEME.textPrimary }}>密码</label>
              <Input
                prefix={<IconLock />}
                type="password"
                placeholder="请输入密码"
                value={password}
                onChange={setPassword}
                size="large"
                onKeyDown={(e) => e.key === 'Enter' && handleLogin()}
                className="login-input"
                style={{ borderColor: SNOWADMIN_THEME.border }}
              />
            </div>
            <div className="login-form-options">
              <Checkbox>记住我</Checkbox>
            </div>
            <Button
              type="primary"
              long
              size="large"
              onClick={handleLogin}
              loading={loading}
              className="login-submit-btn"
              style={{ backgroundColor: SNOWADMIN_THEME.primary }}
            >
              登 录
            </Button>
          </div>

          <div className="login-form-footer">
            {config.login_footer_text}
          </div>
        </div>
      </div>
    </div>
  );
}
