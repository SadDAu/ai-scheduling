import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Button, Progress, Modal } from '@arco-design/web-react';
import { useNavigate, useLocation } from 'react-router-dom';
import { createPortal } from 'react-dom';
import { globalOnboardingSteps } from '../data/onboarding';

const GLOBAL_ONBOARDING_KEY = 'onboarding_global_seen_v3';

// ===================================================================
// 全局统一新手指引（v4 — 聚光灯 + 自动跳转）
//
// 特性：
// - Dialog 步骤式导览，零 Guide 叠加层
// - Spotlight 聚光灯遮罩高亮目标区域
// - 自动导航到对应功能页面，最后返回仪表盘
// - 渲染在 MainLayout，跨页面持久化
// ===================================================================

const Spotlight: React.FC<{
  targetRect: DOMRect | null;
  padding: number;
}> = ({ targetRect, padding }) => {
  if (!targetRect) return null;

  const width = targetRect.width + padding * 2;
  const height = targetRect.height + padding * 2;
  const top = targetRect.top - padding;
  const left = targetRect.left - padding;

  return createPortal(
    <div
      style={{
        position: 'fixed',
        top,
        left,
        width,
        height,
        borderRadius: 10,
        boxShadow: '0 0 0 9999px rgba(0, 0, 0, 0.55)',
        zIndex: 2500,
        pointerEvents: 'none',
        transition: 'all 0.35s cubic-bezier(0.4, 0, 0.2, 1)',
      }}
    />,
    document.body,
  );
};

export const OnboardingGuide: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();

  const [ready, setReady] = useState(false);
  const [hasSeen, setHasSeen] = useState(true);
  const [show, setShow] = useState(false);
  const [step, setStep] = useState(0);

  // Spotlight state
  const [spotlightRect, setSpotlightRect] = useState<DOMRect | null>(null);
  const [spotlightPadding, setSpotlightPadding] = useState(16);
  const [dialogVisible, setDialogVisible] = useState(false);
  const navigatingRef = useRef(false);
  const waitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const totalSteps = globalOnboardingSteps.length;
  const isFirst = step === 0;
  const isLast = step === totalSteps - 1;
  const current = globalOnboardingSteps[step];

  // ========== 初始化 ==========
  useEffect(() => {
    const seen = localStorage.getItem(GLOBAL_ONBOARDING_KEY) === '1';
    setHasSeen(seen);
    setReady(true);
    if (!seen) {
      // 首次访问：延迟弹出
      const timer = setTimeout(() => {
        setStep(0);
        setShow(true);
      }, 600);
      return () => clearTimeout(timer);
    }
  }, []);

  // ========== 步骤变化 → 导航 + 聚焦 ==========
  useEffect(() => {
    if (!show || !current) {
      setDialogVisible(false);
      setSpotlightRect(null);
      return;
    }

    const stepData = current;

    // 隐藏对话框，准备导航
    setDialogVisible(false);

    const navigateAndSpot = () => {
      // 如果当前路由与目标不同，自动导航
      if (location.pathname !== stepData.route && stepData.route) {
        navigatingRef.current = true;
        navigate(stepData.route, { replace: true });
      }

      // 等待页面渲染后查找聚焦目标
      const trySpotlight = () => {
        let el: Element | null = null;
        if (stepData.spotlight) {
          // 支持逗号分隔的多个选择器（fallback 链）
          const selectors = stepData.spotlight.split(',');
          for (const sel of selectors) {
            el = document.querySelector(sel.trim());
            if (el) break;
          }
        }

        if (el) {
          const rect = el.getBoundingClientRect();
          setSpotlightRect(rect);
          setSpotlightPadding(stepData.spotlightPadding ?? 16);
        } else {
          setSpotlightRect(null);
        }

        // 显示对话框
        navigatingRef.current = false;
        // 稍微延迟让 spotlight 动画先触发
        setTimeout(() => setDialogVisible(true), 200);
      };

      // 清除旧的等待定时器
      if (waitTimerRef.current) clearTimeout(waitTimerRef.current);
      // 等待页面渲染完成
      waitTimerRef.current = setTimeout(trySpotlight, 500);
    };

    navigateAndSpot();

    return () => {
      if (waitTimerRef.current) clearTimeout(waitTimerRef.current);
    };
  }, [show, step, current, navigate, location.pathname]);

  // ========== 回调 ==========
  const markSeen = useCallback(() => {
    localStorage.setItem(GLOBAL_ONBOARDING_KEY, '1');
    setShow(false);
    setDialogVisible(false);
    setSpotlightRect(null);
    setHasSeen(true);
  }, []);

  const finishTour = useCallback(() => {
    markSeen();
    // 返回仪表盘
    setTimeout(() => navigate('/', { replace: true }), 100);
  }, [markSeen, navigate]);

  const handleSkip = useCallback(() => {
    finishTour();
  }, [finishTour]);

  const handleFinish = useCallback(() => {
    finishTour();
  }, [finishTour]);

  const handlePrev = useCallback(() => {
    setStep((s) => Math.max(0, s - 1));
  }, []);

  const handleNext = useCallback(() => {
    if (isLast) {
      handleFinish();
    } else {
      setStep((s) => s + 1);
    }
  }, [isLast, handleFinish]);

  const handleRestart = useCallback(() => {
    localStorage.removeItem(GLOBAL_ONBOARDING_KEY);
    setHasSeen(false);
    setStep(0);
    // 如果不在仪表盘，先跳过去
    if (location.pathname !== '/') {
      navigate('/');
    }
    setTimeout(() => setShow(true), 300);
  }, [location.pathname, navigate]);

  // ========== 清理 ==========
  useEffect(() => {
    return () => {
      if (waitTimerRef.current) clearTimeout(waitTimerRef.current);
    };
  }, []);

  if (!ready) return null;

  return (
    <>
      {/* Spotlight 聚光灯遮罩 */}
      <Spotlight targetRect={dialogVisible ? spotlightRect : null} padding={spotlightPadding} />

      {/* 全局导览 Dialog */}
      {show && current && dialogVisible && (
        <Modal
          visible
          simple
          mask={false}
          maskClosable={false}
          escToExit={false}
          closable
          onCancel={handleSkip}
          title={
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
              <span style={{ fontSize: 18, fontWeight: 600 }}>{current.title}</span>
              <span style={{ fontSize: 13, color: '#888', fontWeight: 400 }}>
                {step + 1} / {totalSteps}
              </span>
            </div>
          }
          footer={null}
          style={{ width: 520, zIndex: 2600 }}
        >
          <div style={{ minHeight: 80 }}>
            {/* 步骤进度条 */}
            <Progress
              percent={Math.round(((step + 1) / totalSteps) * 100)}
              strokeWidth={4}
              showText={false}
              style={{ marginBottom: 18 }}
            />

            {/* 正文 */}
            <div
              style={{
                fontSize: 15,
                lineHeight: 1.85,
                color: '#555',
                padding: '4px 0 20px 0',
              }}
            >
              {current.body}
            </div>

            {/* 底部按钮 */}
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                borderTop: '1px solid #eee',
                paddingTop: 14,
              }}
            >
              <Button type="text" theme="default" onClick={handleSkip}>
                跳过
              </Button>

              <div style={{ display: 'flex', gap: 8 }}>
                {!isFirst && (
                  <Button type="outline" onClick={handlePrev}>
                    上一步
                  </Button>
                )}
                <Button type="primary" onClick={handleNext}>
                  {isLast ? '返回仪表盘' : '下一步'}
                </Button>
              </div>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
};

export default OnboardingGuide;
