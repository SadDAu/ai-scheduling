import { Router } from 'express';
import { get, all, run } from '../db.js';
import { authMiddleware, roleMiddleware } from '../auth.js';
import { v4 as uuid } from 'uuid';
import fs from 'fs';
import path from 'path';
import * as XLSX from 'xlsx';

const router = Router();

// ===== 图片上传 =====
// 接收 base64 图片，保存到 public/uploads/ 目录，返回可访问的 URL
router.post('/upload', authMiddleware, roleMiddleware('admin'), (req, res): void => {
  try {
    const { image, filename } = req.body;
    if (!image) {
      res.json({ code: 400, message: '请提供图片数据' });
      return;
    }

    // 解析 base64 data URL
    const matches = image.match(/^data:image\/(png|jpe?g|gif|webp|svg\+xml);base64,(.+)$/i);
    if (!matches) {
      res.json({ code: 400, message: '无效的图片格式，支持 png/jpg/gif/webp/svg' });
      return;
    }

    const ext = matches[1].replace('+xml', '').replace('jpeg', 'jpg');
    const data = Buffer.from(matches[2], 'base64');

    // 限制 2MB
    if (data.length > 2 * 1024 * 1024) {
      res.json({ code: 400, message: '图片大小不能超过 2MB' });
      return;
    }

    // 确保 uploads 目录存在
    const publicDir = path.resolve(process.cwd(), 'public');
    const uploadsDir = path.join(publicDir, 'uploads');
    if (!fs.existsSync(uploadsDir)) {
      fs.mkdirSync(uploadsDir, { recursive: true });
    }

    // 生成文件名
    const safeName = (filename || 'image').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32);
    const finalName = `${safeName}_${Date.now()}.${ext}`;
    const filePath = path.join(uploadsDir, finalName);

    fs.writeFileSync(filePath, data);

    const url = `/uploads/${finalName}`;
    res.json({ code: 0, data: { url }, message: '上传成功' });
  } catch (err: any) {
    res.json({ code: 500, message: err.message || '上传失败' });
  }
});

// Mask API key: show first 4 and last 4 chars, mask the rest
function maskApiKey(key: string): string {
  if (!key || key.length <= 8) return key ? '****' : '';
  return key.slice(0, 4) + '*'.repeat(key.length - 8) + key.slice(-4);
}

// Get current AI settings (API key masked)
router.get('/ai', authMiddleware, (req, res) => {
  const keys = ['ai_api_key', 'ai_model', 'ai_base_url'];
  const result: Record<string, string> = {};
  for (const key of keys) {
    const row = get<{ value: string }>('SELECT value FROM settings WHERE key = ?', [key]);
    result[key] = row?.value || '';
  }
  // Never return raw API key to frontend
  res.json({
    code: 0,
    data: {
      ai_api_key_masked: maskApiKey(result.ai_api_key),
      ai_api_key_set: !!result.ai_api_key,
      ai_model: result.ai_model,
      ai_base_url: result.ai_base_url,
    },
  });
});

// Get AI config history
router.get('/ai/history', authMiddleware, (req, res) => {
  const rows = all<{ id: string; provider: string; model: string; base_url: string; api_key_masked: string; created_at: string }>(
    'SELECT id, provider, model, base_url, api_key_masked, created_at FROM ai_config_history ORDER BY created_at DESC LIMIT 3',
  );
  res.json({ code: 0, data: rows });
});

// Activate a history config
router.post('/ai/history/:id/activate', authMiddleware, roleMiddleware('admin'), (req, res) => {
  const row = get<{ id: string; provider: string; model: string; base_url: string; api_key: string }>(
    'SELECT * FROM ai_config_history WHERE id = ?', [req.params.id]
  );
  if (!row) {
    res.json({ code: 404, message: '配置记录不存在' });
    return;
  }
  // Save to current settings
  const settings: Record<string, string> = {
    ai_api_key: row.api_key,
    ai_model: row.model,
    ai_base_url: row.base_url,
  };
  for (const [key, value] of Object.entries(settings)) {
    const existing = get('SELECT key FROM settings WHERE key = ?', [key]);
    if (existing) {
      run('UPDATE settings SET value = ?, updated_at = datetime(\'now\') WHERE key = ?', [value, key]);
    } else {
      run('INSERT INTO settings (key, value, updated_at) VALUES (?, ?, datetime(\'now\'))', [key, value]);
    }
  }
  res.json({ code: 0, message: '已切换到历史配置' });
});

// Delete a history config
router.delete('/ai/history/:id', authMiddleware, roleMiddleware('admin'), (req, res) => {
  run('DELETE FROM ai_config_history WHERE id = ?', [req.params.id]);
  res.json({ code: 0, message: '已删除' });
});

// Save AI settings (with history)
router.post('/ai', authMiddleware, roleMiddleware('admin'), (req, res) => {
  const { ai_api_key, ai_model, ai_base_url, provider } = req.body;
  const settings: Record<string, string> = {};
  if (ai_model !== undefined && ai_model !== '') settings['ai_model'] = ai_model;
  if (ai_base_url !== undefined && ai_base_url !== '') settings['ai_base_url'] = ai_base_url;

  // Handle API key: if masked placeholder, keep existing; otherwise save new key
  if (ai_api_key && ai_api_key !== '__MASKED__') {
    settings['ai_api_key'] = ai_api_key;
  } else if (ai_api_key === '__MASKED__') {
    // Keep existing key - don't overwrite
    const existing = get<{ value: string }>('SELECT value FROM settings WHERE key = ?', ['ai_api_key']);
    if (existing?.value) {
      settings['ai_api_key'] = existing.value;
    }
    // If no existing key, don't add ai_api_key to settings (don't write empty string)
  }

  for (const [key, value] of Object.entries(settings)) {
    const existing = get('SELECT key FROM settings WHERE key = ?', [key]);
    if (existing) {
      run('UPDATE settings SET value = ?, updated_at = datetime(\'now\') WHERE key = ?', [value, key]);
    } else {
      run('INSERT INTO settings (key, value, updated_at) VALUES (?, ?, datetime(\'now\'))', [key, value]);
    }
  }

  // Save to history (only when a real API key is provided)
  if (settings['ai_api_key'] && ai_api_key !== '__MASKED__') {
    run(
      'INSERT INTO ai_config_history (id, provider, model, base_url, api_key, api_key_masked, created_at) VALUES (?, ?, ?, ?, ?, ?, datetime(\'now\'))',
      [uuid(), provider || detectProvider(settings['ai_base_url'] || ai_base_url || ''), settings['ai_model'] || ai_model || '', settings['ai_base_url'] || ai_base_url || '', settings['ai_api_key'], maskApiKey(settings['ai_api_key'])]
    );
    // Keep only the latest 3 history records
    run(
      `DELETE FROM ai_config_history WHERE id NOT IN (
         SELECT id FROM ai_config_history ORDER BY created_at DESC LIMIT 3
       )`
    );
  }

  res.json({ code: 0, message: 'AI配置已保存' });
});

// Delete current API key (clear it)
router.delete('/ai/key', authMiddleware, roleMiddleware('admin'), (req, res) => {
  run('DELETE FROM settings WHERE key = ?', ['ai_api_key']);
  res.json({ code: 0, message: 'API Key已删除' });
});

// Reset all AI settings (key, model, base_url)
router.delete('/ai/reset', authMiddleware, roleMiddleware('admin'), (req, res) => {
  run('DELETE FROM settings WHERE key = ?', ['ai_api_key']);
  run('DELETE FROM settings WHERE key = ?', ['ai_model']);
  run('DELETE FROM settings WHERE key = ?', ['ai_base_url']);
  res.json({ code: 0, message: '已恢复默认配置' });
});

// Test AI connection
router.post('/ai/test', authMiddleware, roleMiddleware('admin'), async (req, res) => {
  try {
    const apiKey = get<{ value: string }>('SELECT value FROM settings WHERE key = ?', ['ai_api_key']);
    const aiModel = get<{ value: string }>('SELECT value FROM settings WHERE key = ?', ['ai_model']);
    const baseUrl = get<{ value: string }>('SELECT value FROM settings WHERE key = ?', ['ai_base_url']);

    if (!apiKey?.value) {
      res.json({ code: 400, message: '请先在左侧保存 API Key' });
      return;
    }
    if (!baseUrl?.value) {
      res.json({ code: 400, message: '请先配置 API 地址' });
      return;
    }

    const model = aiModel?.value || 'gpt-4o';
    const url = baseUrl.value.replace(/\/+$/, '') + '/chat/completions';

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey.value}`,
      },
      body: JSON.stringify({
        model,
        messages: [{ role: 'user', content: 'say ok' }],
        max_tokens: 5,
      }),
      signal: AbortSignal.timeout(10000),
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => '无法读取错误详情');
      res.json({ code: -1, message: `连接失败 (HTTP ${response.status}): ${errorText.slice(0, 200)}` });
      return;
    }

    res.json({ code: 0, message: `连接成功！当前模型: ${model}` });
  } catch (err: any) {
    res.json({ code: -1, message: `连接异常: ${err.message || '未知错误'}` });
  }
});

function detectProvider(baseUrl: string): string {
  if (!baseUrl) return 'custom';
  if (baseUrl.includes('deepseek')) return 'deepseek';
  if (baseUrl.includes('openai')) return 'openai';
  if (baseUrl.includes('moonshot')) return 'moonshot';
  if (baseUrl.includes('bigmodel')) return 'glm';
  if (baseUrl.includes('dashscope') || baseUrl.includes('aliyuncs')) return 'qwen';
  if (baseUrl.includes('spark-api') || baseUrl.includes('xf-yun')) return 'spark';
  return 'custom';
}

// ===== Schedule Rules Configuration =====
const SCHEDULE_RULE_KEYS = [
  'schedule_max_consecutive_days',
  'schedule_min_rest_hours',
  'schedule_min_weekly_rest',
  'schedule_night_shift_rest',
  'schedule_fair_night_shift',
  'schedule_min_staff_per_shift',
  'schedule_max_overlap_staff',
];

// Get schedule rules
router.get('/schedule-rules', authMiddleware, (req, res) => {
  const result: Record<string, string> = {};
  for (const key of SCHEDULE_RULE_KEYS) {
    const row = get<{ value: string }>('SELECT value FROM settings WHERE key = ?', [key]);
    result[key] = row?.value || '';
  }
  res.json({ code: 0, data: result });
});

// Save schedule rules
router.post('/schedule-rules', authMiddleware, roleMiddleware('admin'), (req, res) => {
  for (const key of SCHEDULE_RULE_KEYS) {
    const value = req.body[key];
    if (value !== undefined) {
      const existing = get('SELECT key FROM settings WHERE key = ?', [key]);
      if (existing) {
        run('UPDATE settings SET value = ?, updated_at = datetime(\'now\') WHERE key = ?', [String(value), key]);
      } else {
        run('INSERT INTO settings (key, value, updated_at) VALUES (?, ?, datetime(\'now\'))', [key, String(value)]);
      }
    }
  }
  res.json({ code: 0, message: '排班规则已保存' });
});

// ===== UI Personalization Configuration =====
const LOGIN_SETTING_KEYS = [
  'login_title',
  'login_subtitle',
  'login_welcome_text',
  'login_welcome_subtext',
  'login_footer_text',
  'login_bg_color1',
  'login_bg_color2',
  'login_cover_type',
  'login_bg_image_url',
  'login_logo_url',
  'login_dynamic_background',
  'ui_menu_order',
  'ui_theme_mode',
  'ui_sidebar_compact',
  'ui_font_size',
  'ui_primary_color',
];

// Get login page settings
router.get('/login', (req, res) => {
  const result: Record<string, string> = {};
  for (const key of LOGIN_SETTING_KEYS) {
    const row = get<{ value: string }>('SELECT value FROM settings WHERE key = ?', [key]);
    result[key] = row?.value || '';
  }
  res.json({ code: 0, data: result });
});

// Save login page settings
router.post('/login', authMiddleware, roleMiddleware('admin'), (req, res) => {
  for (const key of LOGIN_SETTING_KEYS) {
    const value = req.body[key];
    if (value !== undefined) {
      const existing = get('SELECT key FROM settings WHERE key = ?', [key]);
      if (existing) {
        run('UPDATE settings SET value = ?, updated_at = datetime(\'now\') WHERE key = ?', [value, key]);
      } else {
        run('INSERT INTO settings (key, value, updated_at) VALUES (?, ?, datetime(\'now\'))', [key, value]);
      }
    }
  }
  res.json({ code: 0, message: '登录页配置已保存' });
});

// ===== Generic batch settings (for AI advanced, schedule prefs, notification) =====
const ALLOWED_SETTING_GROUPS: Record<string, string[]> = {
  'ai-advanced': ['ai_temperature', 'ai_max_tokens', 'ai_system_prompt', 'ai_context_rounds', 'ai_streaming'],
  'schedule-prefs': ['pref_default_view', 'pref_week_start', 'pref_auto_publish', 'pref_conflict_alert', 'pref_holiday_auto_rest'],
  'notification': ['notify_schedule_publish', 'notify_leave_approval', 'notify_shift_change', 'notify_swap_request', 'notify_system_announce'],
};

router.get('/group/:group', authMiddleware, (req, res) => {
  const keys = ALLOWED_SETTING_GROUPS[req.params.group];
  if (!keys) {
    res.json({ code: 404, message: '未知设置组' });
    return;
  }
  const result: Record<string, string> = {};
  for (const key of keys) {
    const row = get<{ value: string }>('SELECT value FROM settings WHERE key = ?', [key]);
    result[key] = row?.value || '';
  }
  res.json({ code: 0, data: result });
});

router.post('/group/:group', authMiddleware, (req, res) => {
  const keys = ALLOWED_SETTING_GROUPS[req.params.group];
  if (!keys) {
    res.json({ code: 404, message: '未知设置组' });
    return;
  }
  for (const key of keys) {
    const value = req.body[key];
    if (value !== undefined) {
      const existing = get('SELECT key FROM settings WHERE key = ?', [key]);
      if (existing) {
        run('UPDATE settings SET value = ?, updated_at = datetime(\'now\') WHERE key = ?', [String(value), key]);
      } else {
        run('INSERT INTO settings (key, value, updated_at) VALUES (?, ?, datetime(\'now\'))', [key, String(value)]);
      }
    }
  }
  res.json({ code: 0, message: '设置已保存' });
});

// Get a single setting value
router.get('/:key', authMiddleware, (req, res) => {
  const row = get<{ value: string }>('SELECT value FROM settings WHERE key = ?', [req.params.key]);
  res.json({ code: 0, data: row?.value || null });
});

// 导出全部系统配置为 Excel
router.get('/export/excel', authMiddleware, roleMiddleware('admin'), (_req, res) => {
  try {
    const rows = all<{ key: string; value: string }>('SELECT key, value FROM settings ORDER BY key');
    // 添加分组标识
    const GROUP_MAP: Record<string, string> = {
      'ai_': 'AI配置',
      'schedule_': '排班规则',
      'pref_': '排班偏好',
      'notify_': '通知设置',
      'login_': '登录页',
      'ui_': '界面设置',
    };
    const data = rows.map(r => {
      let group = '其他';
      for (const [prefix, name] of Object.entries(GROUP_MAP)) {
        if (r.key.startsWith(prefix)) { group = name; break; }
      }
      return { '分组': group, '设置键': r.key, '设置值': r.value };
    });

    const ws = XLSX.utils.json_to_sheet(data);
    // 设置列宽
    ws['!cols'] = [{ wch: 12 }, { wch: 30 }, { wch: 50 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, '系统配置');
    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent('系统配置.xlsx')}`);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.send(buf);
  } catch (e: any) {
    res.json({ code: 500, message: e.message });
  }
});

// 从 Excel 导入系统配置
router.post('/import/excel', authMiddleware, roleMiddleware('admin'), (req, res) => {
  try {
    const { fileData } = req.body;
    if (!fileData) return res.json({ code: 400, message: '请上传Excel文件' });

    const buf = Buffer.from(fileData, 'base64');
    const wb = XLSX.read(buf, { type: 'buffer' });
    const ws = wb.Sheets[wb.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json<any>(ws);

    let saved = 0;
    for (const row of rows) {
      const key = row['设置键'] || row['key'];
      const value = row['设置值'] || row['value'];
      if (!key) continue;
      if (value === undefined) continue;

      const existing = get('SELECT key FROM settings WHERE key = ?', [key]);
      if (existing) {
        run('UPDATE settings SET value = ?, updated_at = datetime(\'now\') WHERE key = ?', [String(value), key]);
      } else {
        run('INSERT INTO settings (key, value, updated_at) VALUES (?, ?, datetime(\'now\'))', [key, String(value)]);
      }
      saved++;
    }

    return res.json({ code: 0, message: `导入完成：共保存 ${saved} 条配置` });
  } catch (e: any) {
    return res.json({ code: 500, message: e.message });
  }
});

export default router;
