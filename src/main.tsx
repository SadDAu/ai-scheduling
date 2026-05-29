import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { ConfigProvider } from '@arco-design/web-react';
import '@arco-design/web-react/dist/css/arco.css';
import './index.css';
import App from './App';

// 页面加载时恢复已保存的 UI 个性化设置
(function initUISettings() {
  const root = document.documentElement;
  const body = document.body;
  const theme = localStorage.getItem('ui_theme_mode');
  const color = localStorage.getItem('ui_primary_color');
  const fontSize = localStorage.getItem('ui_font_size');

  if (theme === 'dark') {
    body.classList.add('arco-theme-dark');
  } else if (theme === 'auto') {
    if (window.matchMedia('(prefers-color-scheme: dark)').matches) {
      body.classList.add('arco-theme-dark');
    }
  }
  if (color) {
    root.style.setProperty('--primary-6', color);
    root.style.setProperty('--primary-5', color + 'cc');
    root.style.setProperty('--primary-7', color + 'dd');
  }
  if (fontSize) {
    root.style.fontSize = fontSize + 'px';
  }
})();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ConfigProvider>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </ConfigProvider>
  </React.StrictMode>
);
