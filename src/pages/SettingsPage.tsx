import React, { useState } from 'react';
import { Card, Form, Input, Button, Message, Switch, Select, Spin, Space, Popconfirm, InputNumber, Slider, Grid } from '@arco-design/web-react';
import { IconLock, IconCloud, IconNotification, IconSettings, IconFile, IconSearch, IconList } from '@arco-design/web-react/icon';
import { authApi, settingsApi, exportApi } from '../api';
import { useAuth } from '../contexts/AuthContext';
import { LoginConfigPanel } from '../components/LoginConfigPanel';


const { Row, Col } = Grid;

// Preset AI providers
const AI_PROVIDERS = [
  { label: 'DeepSeek', value: 'deepseek', baseUrl: 'https://api.deepseek.com', model: 'deepseek-chat' },
  { label: 'OpenAI', value: 'openai', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o' },
  { label: 'Moonshot (月之暗面)', value: 'moonshot', baseUrl: 'https://api.moonshot.cn/v1', model: 'moonshot-v1-8k' },
  { label: 'GLM (智谱)', value: 'glm', baseUrl: 'https://open.bigmodel.cn/api/paas/v4', model: 'glm-4-flash' },
  { label: 'Qwen (通义千问)', value: 'qwen', baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1', model: 'qwen-turbo' },
  { label: 'Spark (讯飞星火)', value: 'spark', baseUrl: 'https://spark-api-open.xf-yun.com/v1', model: 'generalv3.5' },
  { label: '自定义', value: 'custom', baseUrl: '', model: '' },
];

const PROVIDER_MODELS: Record<string, { label: string; value: string }[]> = {
  deepseek: [
    { label: 'deepseek-v4-flash', value: 'deepseek-v4-flash' },
    { label: 'deepseek-chat', value: 'deepseek-chat' },
    { label: 'deepseek-reasoner', value: 'deepseek-reasoner' },
  ],
  openai: [
    { label: 'gpt-4o', value: 'gpt-4o' },
    { label: 'gpt-4o-mini', value: 'gpt-4o-mini' },
    { label: 'gpt-4-turbo', value: 'gpt-4-turbo' },
    { label: 'gpt-3.5-turbo', value: 'gpt-3.5-turbo' },
  ],
  moonshot: [
    { label: 'moonshot-v1-8k', value: 'moonshot-v1-8k' },
    { label: 'moonshot-v1-32k', value: 'moonshot-v1-32k' },
    { label: 'moonshot-v1-128k', value: 'moonshot-v1-128k' },
  ],
  glm: [
    { label: 'glm-4-flash', value: 'glm-4-flash' },
    { label: 'glm-4-plus', value: 'glm-4-plus' },
    { label: 'glm-4-air', value: 'glm-4-air' },
    { label: 'glm-4-long', value: 'glm-4-long' },
  ],
  qwen: [
    { label: 'qwen-turbo', value: 'qwen-turbo' },
    { label: 'qwen-plus', value: 'qwen-plus' },
    { label: 'qwen-max', value: 'qwen-max' },
  ],
  spark: [
    { label: 'generalv3.5', value: 'generalv3.5' },
    { label: '4.0Ultra', value: '4.0Ultra' },
  ],
  custom: [],
};

const PROVIDER_LABEL_MAP: Record<string, string> = Object.fromEntries(AI_PROVIDERS.map(p => [p.value, p.label]));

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

interface HistoryRecord {
  id: string;
  provider: string;
  model: string;
  base_url: string;
  api_key_masked: string;
  created_at: string;
}

export default function SettingsPage() {
  const { user } = useAuth();
  const [passwordForm] = Form.useForm();
  const [systemForm] = Form.useForm();
  const [aiLoading, setAiLoading] = useState(true);
  const [aiSaving, setAiSaving] = useState(false);
  const [selectedProvider, setSelectedProvider] = useState('custom');
  const [apiKeySet, setApiKeySet] = useState(false);
  const [apiKeyMasked, setApiKeyMasked] = useState('');
  const [editKeyMode, setEditKeyMode] = useState(false);
  const [aiData, setAiData] = useState({ apiKey: '', model: '', baseUrl: '' });
  const [historyList, setHistoryList] = useState<HistoryRecord[]>([]);
  const [passwordData, setPasswordData] = useState<Record<string, any>>({});
  const [systemData, setSystemData] = useState<Record<string, any>>({});
  const [aiAdvancedData, setAiAdvancedData] = useState<Record<string, any>>({});
  const [notificationData, setNotificationData] = useState<Record<string, any>>({});
  const [schedulePrefs, setSchedulePrefs] = useState<Record<string, any>>({});
  const [aiTesting, setAiTesting] = useState(false);
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);

  const DEFAULT_UI_CONFIG = {
    ai: {
      provider: 'custom',
      apiKey: '',
      model: '',
      baseUrl: '',
    },
    system: {
      maxConsecutiveDays: '',
      minRestHours: '',
      minWeeklyRest: '',
      nightShiftRest: '',
      fairNightShift: false,
    },
  };

  // Load AI settings from backend
  React.useEffect(() => {
    settingsApi.getAISettings().then(res => {
      if (res.code === 0 && res.data) {
        const model = res.data.ai_model || '';
        const baseUrl = res.data.ai_base_url || '';
        const keySet = !!res.data.ai_api_key_set;
        const keyMasked = res.data.ai_api_key_masked || '';

        setAiData({ apiKey: keySet ? '__MASKED__' : '', model, baseUrl });
        setApiKeySet(keySet);
        setApiKeyMasked(keyMasked);
        setEditKeyMode(!keySet);

        const provider = detectProvider(baseUrl);
        setSelectedProvider(provider);
      }
      setAiLoading(false);
    }).catch(() => setAiLoading(false));
    // Load schedule rules from backend
    settingsApi.getScheduleRules().then(res => {
      if (res.code === 0 && res.data) {
        const d = res.data as Record<string, string>;
        const hasData = Object.values(d).some(v => !!v);
        if (hasData) {
          const parsed = {
            maxConsecutiveDays: d.schedule_max_consecutive_days ? Number(d.schedule_max_consecutive_days) : undefined,
            minRestHours: d.schedule_min_rest_hours ? Number(d.schedule_min_rest_hours) : undefined,
            minWeeklyRest: d.schedule_min_weekly_rest ? Number(d.schedule_min_weekly_rest) : undefined,
            nightShiftRest: d.schedule_night_shift_rest ? Number(d.schedule_night_shift_rest) : undefined,
            fairNightShift: d.schedule_fair_night_shift === '1',
            minStaffPerShift: d.schedule_min_staff_per_shift ? Number(d.schedule_min_staff_per_shift) : undefined,
            maxOverlapStaff: d.schedule_max_overlap_staff ? Number(d.schedule_max_overlap_staff) : undefined,
          };
          systemForm.setFieldsValue(parsed);
          setSystemData(parsed);
        }
      }
    }).catch(() => {});
    // Load AI advanced settings from backend
    settingsApi.getGroup('ai-advanced').then(res => {
      if (res.code === 0 && res.data) {
        const d = res.data as Record<string, string>;
        setAiAdvancedData({
          temperature: d.ai_temperature ? parseFloat(d.ai_temperature) : 0.7,
          maxTokens: d.ai_max_tokens ? Number(d.ai_max_tokens) : undefined,
          systemPrompt: d.ai_system_prompt || '',
          contextRounds: d.ai_context_rounds ? Number(d.ai_context_rounds) : undefined,
          streaming: d.ai_streaming !== '0',
        });
      }
    }).catch(() => {});
    // Load schedule preferences from backend
    settingsApi.getGroup('schedule-prefs').then(res => {
      if (res.code === 0 && res.data) {
        const d = res.data as Record<string, string>;
        setSchedulePrefs({
          defaultView: d.pref_default_view || 'table',
          weekStart: d.pref_week_start || '1',
          autoPublish: d.pref_auto_publish === '1',
          conflictAlert: d.pref_conflict_alert !== '0',
          holidayAutoRest: d.pref_holiday_auto_rest === '1',
        });
      }
    }).catch(() => {});
    // Load notification settings from backend
    settingsApi.getGroup('notification').then(res => {
      if (res.code === 0 && res.data) {
        const d = res.data as Record<string, string>;
        setNotificationData({
          schedulePublish: d.notify_schedule_publish !== '0',
          leaveApproval: d.notify_leave_approval !== '0',
          shiftChange: d.notify_shift_change !== '0',
          swapRequest: d.notify_swap_request !== '0',
          systemAnnounce: d.notify_system_announce !== '0',
        });
      }
    }).catch(() => {});
    // Load AI config history for dropdown
    settingsApi.getAIHistory().then(res => {
      if (res.code === 0) {
        setHistoryList((res.data as any) || []);
      }
    }).catch(() => {});
  }, []);

  const handleProviderChange = (value: string) => {
    setSelectedProvider(value);
    const provider = AI_PROVIDERS.find(p => p.value === value);
    if (provider && value !== 'custom') {
      setAiData(prev => ({ ...prev, baseUrl: provider.baseUrl, model: provider.model }));
    }
  };

  const handleDeleteApiKey = async () => {
    const res = await settingsApi.deleteAPIKey();
    if (res.code === 0) {
      Message.success('API Key已删除，请重新输入');
      setApiKeySet(false);
      setApiKeyMasked('');
      setEditKeyMode(true);
      setAiData(prev => ({ ...prev, apiKey: '' }));
    }
  };

  const handleTestAIConnection = async () => {
    if (!aiData.baseUrl) {
      Message.warning('请先填写 API 地址');
      return;
    }
    if (!aiData.model) {
      Message.warning('请先选择模型');
      return;
    }
    setAiTesting(true);
    try {
      const res = await settingsApi.testAIConnection();
      if (res.code === 0) {
        Message.success(res.message || '连接成功');
      } else {
        Message.error(res.message || '连接失败');
      }
    } catch {
      Message.error('测试连接失败，请检查网络');
    }
    setAiTesting(false);
  };

  const handleExportUIConfig = async () => {
    try {
      await exportApi.downloadBlob(settingsApi.exportExcel(), `系统配置_${new Date().toISOString().slice(0, 10)}.xlsx`);
      Message.success('导出成功');
    } catch (err: any) {
      Message.error('导出失败: ' + (err.message || '网络异常'));
    }
  };

  const handleImportUIConfig = () => {
    fileInputRef.current?.click();
  };

  const handleUIConfigFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result as string);
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
      });
      const base64 = dataUrl.split(',')[1];
      const res = await settingsApi.importExcel(base64);
      if (res.code === 0) {
        Message.success(res.message || '导入成功，请刷新页面查看效果');
        // 重新加载所有设置
        window.location.reload();
      } else {
        Message.error(res.message || '导入失败');
      }
    } catch (err: any) {
      Message.error('导入失败：' + (err?.message || '文件格式错误'));
    } finally {
      if (e.target) e.target.value = '';
    }
  };

  const handleResetUIConfig = async () => {
    try {
      const res = await settingsApi.resetAISettings();
      if (res.code === 0) {
        setSelectedProvider(DEFAULT_UI_CONFIG.ai.provider);
        setAiData({
          apiKey: DEFAULT_UI_CONFIG.ai.apiKey,
          model: DEFAULT_UI_CONFIG.ai.model,
          baseUrl: DEFAULT_UI_CONFIG.ai.baseUrl,
        });
        setApiKeySet(false);
        setApiKeyMasked('');
        setEditKeyMode(true);
        setSystemData(DEFAULT_UI_CONFIG.system);
        systemForm.setFieldsValue(DEFAULT_UI_CONFIG.system);
        Message.success('已恢复默认配置，AI设置已清除');
      } else {
        Message.error(res.message || '恢复默认配置失败');
      }
    } catch {
      Message.error('恢复默认配置失败，请检查网络连接');
    }
  };

  const handleChangePassword = async () => {
    const values = { ...passwordData };
    if (!values.oldPassword || !values.newPassword) {
      Message.warning('请填写完整');
      return;
    }
    const res = await authApi.changePassword(values.oldPassword, values.newPassword);
    if (res.code === 0) {
      Message.success('密码修改成功');
      passwordForm.resetFields();
      setPasswordData({});
    } else {
      Message.error(res.message || '修改失败');
    }
  };

  const handleSaveAISettings = async () => {
    const apiKey = aiData.apiKey;
    const model = aiData.model;
    const baseUrl = aiData.baseUrl;
    const isNewKey = editKeyMode && apiKey && apiKey !== '__MASKED__';

    if (isNewKey && !apiKey) {
      Message.warning('请输入 API Key');
      return;
    }
    if (!baseUrl) {
      Message.warning('请输入 API 地址');
      return;
    }
    if (!model) {
      Message.warning('请选择或输入模型名称');
      return;
    }

    setAiSaving(true);
    try {
      const res = await settingsApi.saveAISettings({
        ai_api_key: isNewKey ? apiKey : '__MASKED__',
        ai_model: model,
        ai_base_url: baseUrl,
        provider: selectedProvider,
      });
      if (res.code === 0) {
        Message.success('AI配置已保存');
        // Reload settings to get masked key
        const reload = await settingsApi.getAISettings();
        if (reload.code === 0 && reload.data) {
          const model = reload.data.ai_model || '';
          const baseUrl = reload.data.ai_base_url || '';
          const keySet = !!reload.data.ai_api_key_set;
          const keyMasked = reload.data.ai_api_key_masked || '';
          setApiKeySet(keySet);
          setApiKeyMasked(keyMasked);
          setEditKeyMode(false);
          setAiData({ apiKey: keySet ? '__MASKED__' : '', model, baseUrl });
          setSelectedProvider(detectProvider(baseUrl));
        }
      } else {
        Message.error(res.message || '保存失败');
      }
    } catch {
      Message.error('保存失败，请检查网络连接');
    }
    setAiSaving(false);
  };

  const handleActivateHistory = async (id: string) => {
    const res = await settingsApi.activateHistory(id);
    if (res.code === 0) {
      Message.success('已切换到历史配置');
      // Reload current settings
      const reload = await settingsApi.getAISettings();
      if (reload.code === 0 && reload.data) {
        const model = (reload.data as any).ai_model || '';
        const baseUrl = (reload.data as any).ai_base_url || '';
        const keySet = !!(reload.data as any).ai_api_key_set;
        const keyMasked = (reload.data as any).ai_api_key_masked || '';
        setAiData({ apiKey: keySet ? '__MASKED__' : '', model, baseUrl });
        setApiKeySet(keySet);
        setApiKeyMasked(keyMasked);
        setEditKeyMode(false);
        setSelectedProvider(detectProvider(baseUrl));
      }
      // Refresh history
      const histRes = await settingsApi.getAIHistory();
      if (histRes.code === 0) setHistoryList((histRes.data as any) || []);
    } else {
      Message.error(res.message || '切换失败');
    }
  };

  const handleSaveSystemSettings = async () => {
    const values = { ...systemData };
    try {
      await settingsApi.saveScheduleRules({
        schedule_max_consecutive_days: values.maxConsecutiveDays || '',
        schedule_min_rest_hours: values.minRestHours || '',
        schedule_min_weekly_rest: values.minWeeklyRest || '',
        schedule_night_shift_rest: values.nightShiftRest || '',
        schedule_fair_night_shift: values.fairNightShift ? '1' : '0',
        schedule_min_staff_per_shift: values.minStaffPerShift || '',
        schedule_max_overlap_staff: values.maxOverlapStaff || '',
      });
      Message.success('排班规则已保存');
    } catch {
      Message.error('保存失败');
    }
  };

  const handleSaveAiAdvanced = async () => {
    try {
      const res = await settingsApi.saveGroup('ai-advanced', {
        ai_temperature: String(aiAdvancedData.temperature ?? 0.7),
        ai_max_tokens: aiAdvancedData.maxTokens || '',
        ai_system_prompt: aiAdvancedData.systemPrompt || '',
        ai_context_rounds: aiAdvancedData.contextRounds || '',
        ai_streaming: aiAdvancedData.streaming !== false ? '1' : '0',
      });
      if (res.code === 0) {
        Message.success('AI高级设置已保存');
      } else {
        Message.error(res.message || '保存失败');
      }
    } catch {
      Message.error('保存失败');
    }
  };

  const handleSaveNotification = async () => {
    try {
      const res = await settingsApi.saveGroup('notification', {
        notify_schedule_publish: notificationData.schedulePublish !== false ? '1' : '0',
        notify_leave_approval: notificationData.leaveApproval !== false ? '1' : '0',
        notify_shift_change: notificationData.shiftChange !== false ? '1' : '0',
        notify_swap_request: notificationData.swapRequest !== false ? '1' : '0',
        notify_system_announce: notificationData.systemAnnounce !== false ? '1' : '0',
      });
      if (res.code === 0) {
        Message.success('通知设置已保存');
      } else {
        Message.error(res.message || '保存失败');
      }
    } catch {
      Message.error('保存失败');
    }
  };

  const handleSaveSchedulePrefs = async () => {
    try {
      const res = await settingsApi.saveGroup('schedule-prefs', {
        pref_default_view: schedulePrefs.defaultView || 'table',
        pref_week_start: schedulePrefs.weekStart || '1',
        pref_auto_publish: schedulePrefs.autoPublish ? '1' : '0',
        pref_conflict_alert: schedulePrefs.conflictAlert !== false ? '1' : '0',
        pref_holiday_auto_rest: schedulePrefs.holidayAutoRest ? '1' : '0',
      });
      if (res.code === 0) {
        Message.success('排班偏好已保存');
      } else {
        Message.error(res.message || '保存失败');
      }
    } catch {
      Message.error('保存失败');
    }
  };

  const modelOptions = PROVIDER_MODELS[selectedProvider] || [];

  const handleHistorySelectChange = async (value: string) => {
    if (!value) return;
    await handleActivateHistory(value);
  };

  return (
    <div className="settings-page">

      <h2 className="text-xl font-bold page-header-animate" style={{ marginBottom: 20 }}>系统设置</h2>

      {/* 第一区：AI 配置 */}
      <div className="settings-section" id="onboarding-settings-ai">
        <div className="settings-section-title"><IconCloud style={{ marginRight: 8 }} />AI 配置</div>
        <Row gutter={[16, 16]}>
          <Col xs={24} sm={24} md={14} lg={14}>
            <Card title="AI模型配置" bordered className="card-animate settings-card" style={{ animationDelay: '0.05s' }}>
              {aiLoading ? <div className="flex items-center justify-center py-8"><Spin /></div> : (
              <Form>
                {historyList.length > 0 && (
                  <Form.Item label="历史配置">
                    <Select
                      placeholder="选择历史配置快速切换"
                      onChange={(v) => handleHistorySelectChange(v as string)}
                      options={historyList.map(h => ({
                        label: `${PROVIDER_LABEL_MAP[h.provider] || h.provider} / ${h.model} (${h.api_key_masked})`,
                        value: h.id,
                      }))}
                    />
                  </Form.Item>
                )}
                <Form.Item label="服务提供商">
                  <Select
                    value={selectedProvider}
                    onChange={(v) => handleProviderChange(v as string)}
                    options={AI_PROVIDERS.map(p => ({ label: p.label, value: p.value }))}
                  />
                </Form.Item>
                <Form.Item label="API Key">
                  {apiKeySet && !editKeyMode ? (
                    <div className="flex items-center gap-2">
                      <Input value={apiKeyMasked} readOnly style={{ flex: 1 }} />
                      <Button type="outline" size="small" onClick={() => setEditKeyMode(true)}>修改</Button>
                      <Button type="outline" status="danger" size="small" onClick={handleDeleteApiKey}>删除</Button>
                    </div>
                  ) : (
                    <Input type="password" placeholder="sk-..." value={aiData.apiKey === '__MASKED__' ? '' : aiData.apiKey} onChange={(v: string) => setAiData(prev => ({ ...prev, apiKey: v }))} />
                  )}
                </Form.Item>
                <Form.Item label="模型">
                  {modelOptions.length > 0 ? (
                    <Select
                      value={aiData.model}
                      onChange={(v) => setAiData(prev => ({ ...prev, model: v as string }))}
                      options={modelOptions}
                      showSearch
                      placeholder="选择或输入模型名称"
                    />
                  ) : (
                    <Input placeholder="输入模型名称，如 gpt-4o" value={aiData.model} onChange={(v: string) => setAiData(prev => ({ ...prev, model: v }))} />
                  )}
                </Form.Item>
                <Form.Item label="API地址">
                  <Input placeholder="https://api.openai.com/v1" value={aiData.baseUrl} onChange={(v: string) => setAiData(prev => ({ ...prev, baseUrl: v }))} />
                </Form.Item>
                <Form.Item>
                  <Space>
                    <Button type="primary" icon={<IconCloud />} loading={aiSaving} onClick={handleSaveAISettings}>保存AI配置</Button>
                    <Button type="outline" icon={<IconSearch />} loading={aiTesting} onClick={handleTestAIConnection}>测试连接</Button>
                    <Button type="outline" onClick={handleExportUIConfig}>导出配置</Button>
                    <Button type="outline" icon={<IconFile />} title="下载空白模板，填入数据后导入" onClick={() => { exportApi.downloadTemplate('settings'); }}>下载模板</Button>
                    <Button type="outline" onClick={handleImportUIConfig}>导入配置</Button>
                    <Popconfirm content="确定恢复默认配置？这将清除已保存的AI设置（API Key、模型、地址）。" onOk={handleResetUIConfig}>
                      <Button type="outline" status="danger">恢复默认配置</Button>
                    </Popconfirm>
                  </Space>
                </Form.Item>
              </Form>
              )}
            </Card>
          </Col>

          <Col xs={24} sm={24} md={10} lg={10}>
            <Card title="AI高级参数" bordered className="card-animate settings-card" style={{ animationDelay: '0.1s' }}>
              <Form>
                <Form.Item label="温度(Temperature)">
                  <div className="flex items-center gap-3" style={{ width: '100%' }}>
                    <Slider value={aiAdvancedData.temperature ?? 0.7} onChange={(v: any) => setAiAdvancedData(prev => ({ ...prev, temperature: v }))} min={0} max={2} step={0.1} style={{ flex: 1 }} />
                    <span style={{ minWidth: 32, textAlign: 'right', fontSize: 13 }}>{aiAdvancedData.temperature ?? 0.7}</span>
                  </div>
                </Form.Item>
                <Form.Item label="最大Token数">
                  <InputNumber placeholder="4096" value={aiAdvancedData.maxTokens} onChange={(v: any) => setAiAdvancedData(prev => ({ ...prev, maxTokens: v }))} min={256} max={131072} step={256} style={{ width: '100%' }} />
                </Form.Item>
                <Form.Item label="系统提示词">
                  <Input placeholder="可选，自定义AI排班助手的角色描述" value={aiAdvancedData.systemPrompt} onChange={(v: any) => setAiAdvancedData(prev => ({ ...prev, systemPrompt: v }))} />
                </Form.Item>
                <Form.Item label="上下文轮数">
                  <InputNumber placeholder="10" value={aiAdvancedData.contextRounds} onChange={(v: any) => setAiAdvancedData(prev => ({ ...prev, contextRounds: v }))} min={1} max={50} style={{ width: '100%' }} />
                </Form.Item>
                <Form.Item label="流式输出">
                  <Switch checked={aiAdvancedData.streaming !== false} onChange={(v: any) => setAiAdvancedData(prev => ({ ...prev, streaming: v }))} />
                </Form.Item>
                <Form.Item>
                  <Button type="primary" onClick={handleSaveAiAdvanced}>保存高级设置</Button>
                </Form.Item>
              </Form>
            </Card>
          </Col>
        </Row>
      </div>

      {/* 第二区：排班设置 */}
      <div className="settings-section">
        <div className="settings-section-title"><IconSettings style={{ marginRight: 8 }} />排班设置</div>
        <Row gutter={[16, 16]}>
          <Col xs={24} sm={24} md={12} lg={12}>
            <Card title="排班规则" bordered className="card-animate settings-card" style={{ animationDelay: '0.15s' }}>
              <Form form={systemForm}>
                <Form.Item label="最大连续工作" field="maxConsecutiveDays" help="员工最多可连续工作的天数">
                  <InputNumber placeholder="6" value={systemData.maxConsecutiveDays} onChange={(v: any) => setSystemData(prev => ({ ...prev, maxConsecutiveDays: v }))} min={1} max={30} style={{ width: '100%' }} />
                </Form.Item>
                <Form.Item label="最少休息时间(h)" field="minRestHours" help="两班之间至少间隔的小时数">
                  <InputNumber placeholder="12" value={systemData.minRestHours} onChange={(v: any) => setSystemData(prev => ({ ...prev, minRestHours: v }))} min={0} max={48} style={{ width: '100%' }} />
                </Form.Item>
                <Form.Item label="每周最少休息" field="minWeeklyRest" help="每周至少休息的天数">
                  <InputNumber placeholder="2" value={systemData.minWeeklyRest} onChange={(v: any) => setSystemData(prev => ({ ...prev, minWeeklyRest: v }))} min={0} max={7} style={{ width: '100%' }} />
                </Form.Item>
                <Form.Item label="夜班后休息(h)" field="nightShiftRest" help="夜班后必须休息的小时数">
                  <InputNumber placeholder="12" value={systemData.nightShiftRest} onChange={(v: any) => setSystemData(prev => ({ ...prev, nightShiftRest: v }))} min={0} max={48} style={{ width: '100%' }} />
                </Form.Item>
                <Form.Item label="公平分配夜班" field="fairNightShift" help="自动平衡员工夜班次数">
                  <Switch checked={systemData.fairNightShift} onChange={(v: any) => setSystemData(prev => ({ ...prev, fairNightShift: v }))} />
                </Form.Item>
                <Form.Item label="每班最少人数" field="minStaffPerShift" help="每个班次至少安排的人数，AI排班时会参考此值">
                  <InputNumber placeholder="1" value={systemData.minStaffPerShift} onChange={(v: any) => setSystemData(prev => ({ ...prev, minStaffPerShift: v }))} min={0} max={999} style={{ width: '100%' }} />
                </Form.Item>
                <Form.Item label="重叠时段上限" field="maxOverlapStaff" help="同一时段最多允许在岗人数，超出会提示人力冗余">
                  <InputNumber placeholder="不限" value={systemData.maxOverlapStaff} onChange={(v: any) => setSystemData(prev => ({ ...prev, maxOverlapStaff: v }))} min={0} max={999} style={{ width: '100%' }} />
                </Form.Item>
                <Form.Item>
                  <Button type="primary" icon={<IconSettings />} onClick={handleSaveSystemSettings}>保存规则</Button>
                </Form.Item>
              </Form>
            </Card>
          </Col>

          <Col xs={24} sm={24} md={12} lg={12}>
            <Card title="排班偏好" bordered className="card-animate settings-card" style={{ animationDelay: '0.2s' }}>
              <Form>
                <Form.Item label="默认视图">
                  <Select
                    value={schedulePrefs.defaultView || 'table'}
                    onChange={(v: any) => setSchedulePrefs(prev => ({ ...prev, defaultView: v }))}
                    options={[
                      { label: '表格视图', value: 'table' },
                      { label: '月历视图', value: 'calendar' },
                    ]}
                  />
                </Form.Item>
                <Form.Item label="每周起始日">
                  <Select
                    value={schedulePrefs.weekStart || '1'}
                    onChange={(v: any) => setSchedulePrefs(prev => ({ ...prev, weekStart: v }))}
                    options={[
                      { label: '周一', value: '1' },
                      { label: '周日', value: '0' },
                      { label: '周六', value: '6' },
                    ]}
                  />
                </Form.Item>
                <Form.Item label="自动发布排班">
                  <Switch checked={!!schedulePrefs.autoPublish} onChange={(v: any) => setSchedulePrefs(prev => ({ ...prev, autoPublish: v }))} />
                </Form.Item>
                <Form.Item label="排班冲突提醒">
                  <Switch checked={schedulePrefs.conflictAlert !== false} onChange={(v: any) => setSchedulePrefs(prev => ({ ...prev, conflictAlert: v }))} />
                </Form.Item>
                <Form.Item label="假期自动排休">
                  <Switch checked={!!schedulePrefs.holidayAutoRest} onChange={(v: any) => setSchedulePrefs(prev => ({ ...prev, holidayAutoRest: v }))} />
                </Form.Item>
                <Form.Item>
                  <Button type="primary" onClick={handleSaveSchedulePrefs}>保存偏好</Button>
                </Form.Item>
              </Form>
            </Card>
          </Col>
        </Row>
      </div>

      {/* 第三区：其他设置 */}
      <div className="settings-section">
        <div className="settings-section-title"><IconNotification style={{ marginRight: 8 }} />其他设置</div>
        <Row gutter={[16, 16]}>
          <Col xs={24} sm={24} md={12} lg={12}>
            <Card title="通知设置" bordered className="card-animate settings-card" style={{ animationDelay: '0.25s' }}>
              <Form>
                <Form.Item label="排班发布通知" help="排班方案发布后自动通知相关人员">
                  <Switch checked={notificationData.schedulePublish !== false} onChange={(v: any) => setNotificationData(prev => ({ ...prev, schedulePublish: v }))} />
                </Form.Item>
                <Form.Item label="请假审批通知" help="请假申请审批结果自动通知">
                  <Switch checked={notificationData.leaveApproval !== false} onChange={(v: any) => setNotificationData(prev => ({ ...prev, leaveApproval: v }))} />
                </Form.Item>
                <Form.Item label="排班变更通知" help="排班被修改时自动通知相关人员">
                  <Switch checked={notificationData.shiftChange !== false} onChange={(v: any) => setNotificationData(prev => ({ ...prev, shiftChange: v }))} />
                </Form.Item>
                <Form.Item label="换班申请通知" help="员工提交换班申请时通知管理员">
                  <Switch checked={notificationData.swapRequest !== false} onChange={(v: any) => setNotificationData(prev => ({ ...prev, swapRequest: v }))} />
                </Form.Item>
                <Form.Item label="系统公告通知" help="系统维护、更新等公告通知">
                  <Switch checked={notificationData.systemAnnounce !== false} onChange={(v: any) => setNotificationData(prev => ({ ...prev, systemAnnounce: v }))} />
                </Form.Item>
                <Form.Item>
                  <Button type="primary" icon={<IconNotification />} onClick={handleSaveNotification}>保存通知设置</Button>
                </Form.Item>
              </Form>
            </Card>
          </Col>

          <Col xs={24} sm={24} md={12} lg={12}>
            <Card title="修改密码" bordered className="card-animate settings-card" style={{ animationDelay: '0.3s' }}>
              <Form form={passwordForm}>
                <Form.Item label="当前密码" field="oldPassword">
                  <Input type="password" prefix={<IconLock />} placeholder="请输入当前密码" value={passwordData.oldPassword} onChange={(v: any) => setPasswordData(prev => ({ ...prev, oldPassword: v }))} />
                </Form.Item>
                <Form.Item label="新密码" field="newPassword">
                  <Input type="password" prefix={<IconLock />} placeholder="请输入新密码" value={passwordData.newPassword} onChange={(v: any) => setPasswordData(prev => ({ ...prev, newPassword: v }))} />
                </Form.Item>
                <Form.Item>
                  <Button type="primary" onClick={handleChangePassword}>修改密码</Button>
                </Form.Item>
              </Form>
            </Card>
          </Col>
        </Row>
      </div>

      {/* 第四区：登录页自定义 & 界面个性化 */}
      <div className="settings-section">
        <div className="settings-section-title"><IconList style={{ marginRight: 8 }} />登录页自定义 &amp; 界面个性化</div>
        <LoginConfigPanel embedded />
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept=".xlsx,.xls"
        style={{ display: 'none' }}
        onChange={handleUIConfigFileChange}
      />
    </div>
  );
}
