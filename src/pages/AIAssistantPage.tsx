import React, { useState, useRef, useEffect } from 'react';
import { Card, Button, DatePicker, Input, Space, Tag, Message, Spin, Select, Tooltip } from '@arco-design/web-react';
import { IconSend, IconBulb, IconStar, IconRefresh, IconFile, IconSwap, IconCopy, IconImport, IconCheckCircle, IconDelete, IconSave, IconHistory, IconPlus } from '@arco-design/web-react/icon';
import { aiApi, departmentApi, shiftApi, scheduleApi, aiChatApi } from '../api';
import { useAuth } from '../contexts/AuthContext';

import type { Department, Shift, ChatMessage } from '../types';

const QUICK_PROMPTS = [
  { label: '生成本周排班', Icon: IconStar, prompt: '请为我生成本周的排班方案' },
  { label: '优化当前排班', Icon: IconRefresh, prompt: '请帮我优化当前的排班方案，找出不合理之处并给出建议' },
  { label: '推荐换班方案', Icon: IconSwap, prompt: '有员工需要换班，请帮我推荐合理的换班方案' },
];

export function extractJsonBlocks(content: string): string[] {
  const blocks: string[] = [];
  const regex = /```(?:json)?\s*\n?([\s\S]*?)```/g;
  let match;
  while ((match = regex.exec(content)) !== null) {
    const block = match[1].trim();
    try { JSON.parse(block); blocks.push(block); } catch {}
  }
  if (blocks.length === 0) {
    const standaloneRegex = /(\[[\s\S]*?\]|\{[\s\S]*?"schedules"[\s\S]*?\})/g;
    while ((match = standaloneRegex.exec(content)) !== null) {
      try { JSON.parse(match[1]); blocks.push(match[1]); } catch {}
    }
  }
  return blocks;
}

function removeJsonBlocks(content: string): string {
  let text = content.replace(/```(?:json)?\s*\n?[\s\S]*?```/g, '').trim();
  text = text.replace(/\n{3,}/g, '\n\n');
  return text;
}

export function extractSchedulesArray(jsonStr: string): any[] | null {
  try {
    const parsed = JSON.parse(jsonStr);
    if (Array.isArray(parsed)) return parsed;
    if (parsed.schedules && Array.isArray(parsed.schedules)) return parsed.schedules;
    return null;
  } catch { return null; }
}

export default function AIAssistantPage() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [selectedDept, setSelectedDept] = useState('');
  const [forecastStartDate, setForecastStartDate] = useState('');
  const [forecastEndDate, setForecastEndDate] = useState('');
  const [historyWeekCount, setHistoryWeekCount] = useState('4');
  const [recentBusyLevel, setRecentBusyLevel] = useState('中等');
  const [historyDataInput, setHistoryDataInput] = useState('');
  const [allJsonBlocks, setAllJsonBlocks] = useState<{ id: number; content: string; label: string }[]>([]);
  const [autoScroll, setAutoScroll] = useState(true);
  const [currentAIOutput, setCurrentAIOutput] = useState('');
  const [showOutputPanel, setShowOutputPanel] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [sessions, setSessions] = useState<any[]>([]);
  const [currentSessionId, setCurrentSessionId] = useState<string | null>(null);
  const [quickCommands, setQuickCommands] = useState<{ id: string; label: string; prompt: string }[]>([]);
  const [newQuickLabel, setNewQuickLabel] = useState('');
  const [savingQuickCommand, setSavingQuickCommand] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const aiOutputRef = useRef<HTMLDivElement>(null);
  const { user } = useAuth();

  useEffect(() => {
    departmentApi.list().then(res => { if (res.code === 0) setDepartments(res.data || []); });
    shiftApi.list().then(res => { if (res.code === 0) setShifts(res.data || []); });
    loadSessions();
    loadQuickCommands();
  }, []);

  const loadSessions = async () => {
    const res = await aiChatApi.sessions();
    if (res.code === 0) setSessions(res.data || []);
  };

  const loadQuickCommands = async () => {
    const res = await aiChatApi.quickCommands();
    if (res.code === 0) {
      setQuickCommands(res.data || []);
    }
  };

  const handleNewSession = () => {
    setMessages([]);
    setAllJsonBlocks([]);
    setCurrentSessionId(null);
    setCurrentAIOutput('');
    setShowOutputPanel(false);
  };

  const handleLoadSession = async (sessionId: string) => {
    const res = await aiChatApi.getSession(sessionId);
    if (res.code === 0 && res.data) {
      const msgs = (res.data.messages || []).map((m: any) => ({ role: m.role, content: m.content }));
      setMessages(msgs);
      setCurrentSessionId(sessionId);
      setAllJsonBlocks([]);
      setShowHistory(false);
    }
  };

  const handleSaveSession = async () => {
    if (messages.length === 0) return;
    if (currentSessionId) {
      await aiChatApi.saveMessages(currentSessionId, messages);
      Message.success('会话已保存');
    } else {
      const createRes = await aiChatApi.createSession();
      if (createRes.code === 0 && createRes.data) {
        const newId = createRes.data.id;
        await aiChatApi.saveMessages(newId, messages);
        setCurrentSessionId(newId);
        Message.success('会话已保存');
        loadSessions();
      }
    }
  };

  const handleDeleteSession = async (sessionId: string) => {
    await aiChatApi.deleteSession(sessionId);
    if (currentSessionId === sessionId) handleNewSession();
    loadSessions();
  };

  const handleCreateQuickCommand = async () => {
    const prompt = input.trim();
    if (!prompt) {
      Message.warning('请输入要保存的快捷指令内容');
      return;
    }
    if (!newQuickLabel) {
      Message.warning('请输入快捷指令名称');
      return;
    }
    setSavingQuickCommand(true);
    try {
      const res = await aiChatApi.createQuickCommand({ label: newQuickLabel, prompt });
      if (res.code === 0) {
        Message.success('快捷指令已保存');
        setNewQuickLabel('');
        loadQuickCommands();
      } else {
        Message.error(res.message || '保存失败');
      }
    } catch (e: any) {
      Message.error('保存失败: ' + (e?.message || '网络错误'));
    }
    setSavingQuickCommand(false);
  };

  const handleDeleteQuickCommand = async (id: string) => {
    const res = await aiChatApi.deleteQuickCommand(id);
    if (res.code === 0) {
      Message.success('快捷指令已删除');
      loadQuickCommands();
    }
  };

  const handleGenerateSchedule = async () => {
    if (!selectedDept || !forecastStartDate || !forecastEndDate) {
      Message.warning('请选择部门和预测范围后生成排班');
      return;
    }
    addMessage('user', `请为部门 ${departments.find(d => d.id === selectedDept)?.name || '未知'} 生成 ${forecastStartDate} 至 ${forecastEndDate} 的排班方案`);
    setStreaming(true);
    addMessage('assistant', '');
    setAutoScroll(true);
    setCurrentAIOutput('');
    setShowOutputPanel(true);

    try {
      const res = await aiApi.generate(selectedDept, forecastStartDate, forecastEndDate);
      const data = res.data as any;
      if (res.code === 0 && data?.result) {
        const result = data.result;
        updateLastMessage(result);
        setCurrentAIOutput(result);
        const blocks = extractJsonBlocks(result);
        if (blocks.length > 0) {
          setAllJsonBlocks(prev => [
            ...prev,
            ...blocks.map((b, i) => ({ id: Date.now() + i, content: b, label: `AI生成结果 - JSON ${prev.length + i + 1}` })),
          ]);
        }
      } else {
        const msg = res.message || 'AI生成排班失败';
        updateLastMessage(msg);
        setCurrentAIOutput(msg);
      }
    } catch (e: any) {
      const errMsg = `生成失败: ${e?.message || '未知错误'}`;
      updateLastMessage(errMsg);
      setCurrentAIOutput(errMsg);
    } finally {
      setStreaming(false);
    }
  };

  const handleAnalyzeConflicts = async () => {
    if (!selectedDept || !forecastStartDate || !forecastEndDate) {
      Message.warning('请选择部门和分析范围后进行冲突分析');
      return;
    }
    addMessage('user', `请分析部门 ${departments.find(d => d.id === selectedDept)?.name || '未知'} 在 ${forecastStartDate} 至 ${forecastEndDate} 期间的排班冲突与覆盖问题`);
    setStreaming(true);
    addMessage('assistant', '');
    setAutoScroll(true);
    setCurrentAIOutput('');
    setShowOutputPanel(true);

    try {
      const res = await aiApi.analyze(selectedDept, forecastStartDate, forecastEndDate);
      const data = res.data as any;
      if (res.code === 0 && data?.result) {
        const result = data.result;
        updateLastMessage(result);
        setCurrentAIOutput(result);
      } else {
        const msg = res.message || 'AI冲突分析失败';
        updateLastMessage(msg);
        setCurrentAIOutput(msg);
      }
    } catch (e: any) {
      const errMsg = `分析失败: ${e?.message || '未知错误'}`;
      updateLastMessage(errMsg);
      setCurrentAIOutput(errMsg);
    } finally {
      setStreaming(false);
    }
  };

  useEffect(() => {
    if (autoScroll) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, autoScroll]);

  useEffect(() => {
    if (aiOutputRef.current) {
      aiOutputRef.current.scrollTop = aiOutputRef.current.scrollHeight;
    }
  }, [currentAIOutput]);

  const addMessage = (role: ChatMessage['role'], content: string, jsonBlocks?: string[]) => {
    setMessages(prev => [...prev, { role, content, timestamp: new Date().toISOString(), jsonBlocks }]);
  };

  const updateLastMessage = (content: string) => {
    setMessages(prev => {
      const newMsgs = [...prev];
      if (newMsgs.length > 0) {
        const jsonBlocks = extractJsonBlocks(content);
        newMsgs[newMsgs.length - 1] = { ...newMsgs[newMsgs.length - 1], content, jsonBlocks };
      }
      return newMsgs;
    });
  };

  const handleSend = async (promptText?: string) => {
    const text = promptText || input.trim();
    if (!text || streaming) return;

    setInput('');
    addMessage('user', text);
    setStreaming(true);
    addMessage('assistant', '');
    setAutoScroll(true);
    setCurrentAIOutput('');
    setShowOutputPanel(true);

    try {
      const deptInfo = selectedDept
        ? `\n当前选中部门: ${departments.find(d => d.id === selectedDept)?.name || '未知'}（ID: ${selectedDept}）`
        : '\n当前未选择特定部门，请参考所有部门数据';
      const contextMsg = `用户角色: ${user?.role === 'admin' ? '管理员' : user?.role === 'manager' ? '经理' : '员工'}${deptInfo}\n\n用户消息: ${text}`;

      const chatMessages = [
        ...messages.filter(m => m.role !== 'system').map(m => ({ role: m.role, content: m.content })),
        { role: 'user' as const, content: contextMsg },
      ];

      const response = await aiApi.chatStream(chatMessages, selectedDept || undefined);

      if (!response.ok) {
        throw new Error('AI服务连接失败');
      }

      const reader = response.body?.getReader();
      const decoder = new TextDecoder();
      let fullContent = '';

      if (reader) {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          const chunk = decoder.decode(value);
          const lines = chunk.split('\n');
          for (const line of lines) {
            if (line.startsWith('data: ')) {
              try {
                const data = JSON.parse(line.slice(6));
                if (data.content) {
                  fullContent += data.content;
                  updateLastMessage(fullContent);
                  setCurrentAIOutput(fullContent);
                }
                if (data.error) {
                  throw new Error(data.error);
                }
              } catch (e: any) {
                if (e.message && !e.message.includes('JSON')) throw e;
              }
            }
          }
        }
      }

      if (fullContent) {
        const blocks = extractJsonBlocks(fullContent);
        if (blocks.length > 0) {
          setAllJsonBlocks(prev => [
            ...prev,
            ...blocks.map((b, i) => ({
              id: Date.now() + i,
              content: b,
              label: `回复 #${messages.length + 1} - JSON ${prev.length + i + 1}`,
            })),
          ]);
        }
      }

      if (!fullContent) {
        updateLastMessage('AI服务暂未配置或返回为空，请在系统设置中配置AI API Key后重试。');
        setCurrentAIOutput('AI服务暂未配置或返回为空，请在系统设置中配置AI API Key后重试。');
      }
    } catch (e: any) {
      const errMsg = `请求失败: ${e.message || '未知错误'}。请检查AI服务配置。`;
      updateLastMessage(errMsg);
      setCurrentAIOutput(errMsg);
    } finally {
      setStreaming(false);
    }
  };

  const handleForecastSchedule = () => {
    const deptName = selectedDept ? departments.find(d => d.id === selectedDept)?.name || '该部门' : '所有部门';
    if (!forecastStartDate || !forecastEndDate) {
      Message.warning('请选择预测开始和结束日期');
      return;
    }
    const historyInfo = `最近 ${historyWeekCount} 周的繁忙程度为：${recentBusyLevel}。`;
    const manualHistory = historyDataInput ? `
用户输入的历史数据说明：${historyDataInput}` : '';
    handleSend(`请根据最近几周${deptName}的历史排班负荷和忙碌趋势，${historyInfo}${manualHistory}预测并生成${forecastStartDate}到${forecastEndDate}的排班方案，并输出可导入的 schedules JSON 数据。`);
  };

  const handleCopyJson = (content: string) => {
    navigator.clipboard.writeText(content).then(() => {
      Message.success('已复制到剪贴板');
    }).catch(() => {
      Message.error('复制失败');
    });
  };

  const handleImportSchedule = async (jsonStr: string) => {
    const schedules = extractSchedulesArray(jsonStr);
    if (!schedules || schedules.length === 0) {
      Message.warning('未找到可导入的排班数据');
      return;
    }
    try {
      const res = await scheduleApi.importJson(schedules);
      if (res.code === 0) {
        Message.success(res.message || `成功导入${schedules.length}条排班`);
        if ((res.data as any)?.errors?.length > 0) {
          Message.warning(`${(res.data as any).errors.length}条跳过`);
        }
      } else {
        Message.error(res.message || '导入失败');
      }
    } catch (e: any) {
      Message.error('导入失败: ' + e.message);
    }
  };

  const handleImportAllJsonBlocks = async () => {
    const scheduleBlocks = allJsonBlocks
      .map(block => extractSchedulesArray(block.content))
      .filter((s): s is any[] => Array.isArray(s) && s.length > 0);
    if (scheduleBlocks.length === 0) {
      Message.warning('当前没有可导入的排班 JSON 块');
      return;
    }
    const allSchedules = scheduleBlocks.flat();
    try {
      const res = await scheduleApi.importJson(allSchedules);
      if (res.code === 0) {
        Message.success(res.message || `成功导入${allSchedules.length}条排班`);
      } else {
        Message.error(res.message || '导入失败');
      }
    } catch (e: any) {
      Message.error('导入失败: ' + e.message);
    }
  };

  const handleClearMessages = () => {
    setMessages([]);
    setAllJsonBlocks([]);
    setCurrentAIOutput('');
    setShowOutputPanel(false);
  };

  const handleRemoveJsonBlock = (id: number) => {
    setAllJsonBlocks(prev => prev.filter(b => b.id !== id));
  };

  const scheduleBlockCount = allJsonBlocks.filter(block => !!extractSchedulesArray(block.content)).length;
  const [showForecastPanel, setShowForecastPanel] = useState(false);

  return (
    <div className="ai-assistant-page" style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>

      {/* Header */}
      <div className="flex items-center justify-between page-header-animate" style={{ marginBottom: 10, gap: 8 }}>
        <h2 className="text-lg font-bold flex items-center gap-2" style={{ margin: 0, whiteSpace: 'nowrap' }}>
          <IconBulb style={{ color: 'var(--td-brand-color)' }} />
          AI排班助手
        </h2>
        <div className="flex items-center gap-2">
          <Select
            placeholder="选择部门"
            value={selectedDept}
            onChange={(v) => setSelectedDept((v as string) || '')}
            options={departments.map(d => ({ label: d.name, value: d.id }))}
            allowClear
            size="small"
            style={{ width: 130 }}
          />
          <Tooltip content="预测排班">
            <Button size="small" icon={<IconFile />} onClick={() => setShowForecastPanel(!showForecastPanel)} />
          </Tooltip>
          <Tooltip content="保存对话">
            <Button type="outline" size="small" icon={<IconSave />} onClick={handleSaveSession} disabled={streaming || messages.length === 0} />
          </Tooltip>
          <Tooltip content="历史会话">
            <Button type="outline" size="small" icon={<IconHistory />} onClick={() => { setShowHistory(!showHistory); loadSessions(); }} />
          </Tooltip>
          <Tooltip content="新对话">
            <Button type="outline" size="small" icon={<IconPlus />} onClick={handleNewSession} disabled={streaming} />
          </Tooltip>
          <Tooltip content="清空对话">
            <Button type="outline" size="small" icon={<IconDelete />} onClick={handleClearMessages} disabled={streaming} />
          </Tooltip>
        </div>
      </div>

      {/* Collapsible Forecast Panel */}
      {showForecastPanel && (
        <div style={{ marginBottom: 10, padding: '10px 14px', borderRadius: 8, border: '1px solid var(--td-component-stroke)', background: 'var(--td-bg-color-container)' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
            <DatePicker placeholder="开始日期" value={forecastStartDate} onChange={(v: any) => setForecastStartDate(v)} size="small" style={{ width: 140 }} format="YYYY-MM-DD" />
            <DatePicker placeholder="结束日期" value={forecastEndDate} onChange={(v: any) => setForecastEndDate(v)} size="small" style={{ width: 140 }} format="YYYY-MM-DD" />
            <Select
              placeholder="历史跨度"
              value={historyWeekCount}
              onChange={(v) => setHistoryWeekCount((v as string) || '')}
              options={[{ label: '2周', value: '2' }, { label: '4周', value: '4' }, { label: '6周', value: '6' }, { label: '8周', value: '8' }]}
              size="small"
              style={{ width: 90 }}
            />
            <Select
              placeholder="繁忙程度"
              value={recentBusyLevel}
              onChange={(v) => setRecentBusyLevel((v as string) || '')}
              options={[{ label: '轻松', value: '轻松' }, { label: '中等', value: '中等' }, { label: '繁忙', value: '繁忙' }, { label: '非常繁忙', value: '非常繁忙' }]}
              size="small"
              style={{ width: 100 }}
            />
            <Button type="primary" size="small" onClick={handleForecastSchedule} disabled={streaming}>预测排班</Button>
            <Button size="small" onClick={handleGenerateSchedule} disabled={streaming}>自动排班</Button>
            <Button size="small" onClick={handleAnalyzeConflicts} disabled={streaming}>冲突分析</Button>
          </div>
          {/* Optional: history data input, collapsed by default */}
          <Input.TextArea
            placeholder="补充说明（可选）：如上周有连续高峰日、员工请假较多等"
            value={historyDataInput}
            onChange={setHistoryDataInput}
            autoSize={{ minRows: 1, maxRows: 3 }}
            style={{ marginTop: 8 }}
          />
        </div>
      )}

      {/* Main Content: 左侧对话 + 右侧AI输出/JSON */}
      <div style={{ flex: 1, display: 'flex', gap: 10, minHeight: 0 }}>
        {/* History Sidebar */}
        {showHistory && (
          <div style={{
            width: 200, borderRight: '1px solid var(--td-border-level-1-color)',
            overflowY: 'auto', padding: '6px', background: 'var(--td-bg-color-container)',
            borderRadius: 8, flexShrink: 0,
          }}>
            <div style={{ fontSize: 13, fontWeight: 'bold', marginBottom: 6, padding: '4px 8px' }}>历史会话</div>
            {sessions.length === 0 ? (
              <div style={{ fontSize: 12, color: 'var(--td-text-color-placeholder)', textAlign: 'center', padding: 20 }}>暂无历史会话</div>
            ) : (
              sessions.map((s: any) => (
                <div
                  key={s.id}
                  style={{
                    padding: '8px 10px', borderRadius: 6, marginBottom: 4, cursor: 'pointer',
                    background: currentSessionId === s.id ? 'var(--td-brand-color-light)' : 'transparent',
                    display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                  }}
                  onClick={() => handleLoadSession(s.id)}
                >
                  <div style={{ flex: 1, overflow: 'hidden' }}>
                    <div style={{ fontSize: 13, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{s.title}</div>
                    <div style={{ fontSize: 11, color: 'var(--td-text-color-placeholder)' }}>{s.message_count}条消息</div>
                  </div>
                  <Button
                    size="small" type="text" shape="circle" status="danger"
                    icon={<IconDelete />}
                    onClick={(e) => { e.stopPropagation(); handleDeleteSession(s.id); }}
                    disabled={streaming}
                  />
                </div>
              ))
            )}
          </div>
        )}
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
          {/* Quick Prompts + Custom Commands in one row */}
          <div style={{ display: 'flex', gap: 6, marginBottom: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            {QUICK_PROMPTS.map((qp, i) => (
              <Button key={i} size="small" type="outline" icon={<qp.Icon />} onClick={() => handleSend(qp.prompt)} disabled={streaming}>
                {qp.label}
              </Button>
            ))}
            {quickCommands.map((item) => (
              <Tag key={item.id} color="arcoblue" size="small" style={{ cursor: 'pointer', userSelect: 'none' }} onClick={() => handleSend(item.prompt)}>
                {item.label}
              </Tag>
            ))}
          </div>

          {/* Messages Area */}
          <div
            ref={messagesContainerRef}
            className="ai-chat-messages"
            style={{
              flex: 1,
              overflowY: 'auto',
              padding: '12px 14px',
              borderRadius: 8,
              border: '1px solid var(--td-component-stroke)',
              background: 'var(--td-bg-color-container)',
              minHeight: 0,
            }}
            onScroll={() => {
              const el = messagesContainerRef.current;
              if (!el) return;
              const isBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
              setAutoScroll(isBottom);
            }}
          >
            {messages.length === 0 && (
              <div className="text-center py-10" style={{ color: 'var(--td-text-color-placeholder)' }}>
                <IconBulb style={{ fontSize: 32, color: 'var(--td-brand-color)', marginBottom: 8 }} />
                <div className="text-sm">选择快捷指令或输入排班需求开始对话</div>
              </div>
            )}
            {messages.map((msg, i) => (
              <div key={i} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'} ai-message`} style={{ marginBottom: 10 }}>
                <div className={`max-w-[85%] px-3 py-2 ${msg.role === 'user' ? 'chat-bubble-user' : 'chat-bubble-ai'}`}>
                  {msg.role === 'assistant' && i === messages.length - 1 && streaming && !msg.content ? (
                    <Spin size={24} tip="思考中..." />
                  ) : msg.role === 'assistant' ? (
                    <div className="whitespace-pre-wrap text-sm" style={{ lineHeight: 1.8 }}>
                      {removeJsonBlocks(msg.content) || (msg.jsonBlocks?.length ? '（已生成排班数据，请查看右侧输出面板）' : '')}
                      {msg.jsonBlocks && msg.jsonBlocks.length > 0 && (
                        <div style={{ marginTop: 8 }}>
                          <Tag color="arcoblue" size="small">
                            检测到 {msg.jsonBlocks.length} 个 JSON 数据块 →
                          </Tag>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="whitespace-pre-wrap text-sm" style={{ lineHeight: 1.8 }}>
                      {msg.content}
                    </div>
                  )}
                </div>
              </div>
            ))}
            <div ref={messagesEndRef} />
          </div>

          <div style={{ marginTop: 8 }}>
            <div className="flex gap-2" style={{ alignItems: 'center' }}>
              <Input
                placeholder="描述你的排班需求，如：帮我安排下周技术部的排班..."
                value={input}
                onChange={setInput}
                onKeyDown={(e: any) => e.key === 'Enter' && !e.shiftKey && handleSend()}
                disabled={streaming}
                style={{ flex: 1 }}
                size="default"
              />
              <Button type="primary" icon={<IconSend />} onClick={() => handleSend()} loading={streaming} disabled={!input.trim() || streaming}>
                发送
              </Button>
              <Tooltip content="将当前输入保存为快捷指令">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <Input
                    placeholder="指令名"
                    value={newQuickLabel}
                    onChange={setNewQuickLabel}
                    disabled={streaming}
                    size="small"
                    style={{ width: 80 }}
                  />
                  <Button
                    size="small"
                    type="outline"
                    onClick={handleCreateQuickCommand}
                    loading={savingQuickCommand}
                    disabled={streaming || !input.trim() || !newQuickLabel.trim()}
                  >
                    存
                  </Button>
                </span>
              </Tooltip>
            </div>
          </div>
        </div>

        {/* Right: AI Output Panel - only show when there's content */}
        {(streaming || currentAIOutput || allJsonBlocks.length > 0) && (
        <div style={{ width: 280, minWidth: 240, maxWidth: 320, display: 'flex', flexDirection: 'column', gap: 8, minHeight: 0, flexShrink: 0 }}>
          {/* AI 实时输出 */}
          <Card
            bordered
            title={
              <div className="flex items-center gap-2">
                <span style={{ fontSize: 13, fontWeight: 600 }}>实时输出</span>
                {streaming && <Tag color="arcoblue" size="small">输出中</Tag>}
              </div>
            }
            style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }}
            bodyStyle={{ flex: 1, overflow: 'hidden', padding: 0, display: 'flex', flexDirection: 'column' }}
          >
            <div
              ref={aiOutputRef}
              className="ai-output-scroll"
              style={{
                flex: 1,
                overflowY: 'auto',
                padding: '12px 16px',
                fontFamily: 'ui-monospace, "SF Mono", Menlo, Monaco, "Cascadia Code", monospace',
                fontSize: 13,
                lineHeight: 1.7,
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-word',
                color: 'var(--td-text-color-primary)',
                background: 'var(--td-bg-color-page)',
                minHeight: 0,
              }}
            >
              {currentAIOutput || (
                <span style={{ color: 'var(--td-text-color-placeholder)' }}>
                  AI 输出内容将在此实时显示...
                </span>
              )}
              {streaming && <span className="ai-cursor-blink">▌</span>}
            </div>
          </Card>

          {/* JSON Blocks Panel */}
          {allJsonBlocks.length > 0 && (
            <Card
              bordered
              style={{ maxHeight: '40%', display: 'flex', flexDirection: 'column', minHeight: 0 }}
              bodyStyle={{ flex: 1, overflow: 'auto', padding: '8px 12px' }}
              title={
                <div className="flex items-center justify-between w-full">
                  <span className="flex items-center gap-1" style={{ fontSize: 13 }}>
                    <IconImport style={{ color: 'var(--td-brand-color)' }} />
                    JSON 数据
                    <Tag size="small" style={{ marginLeft: 4 }}>{allJsonBlocks.length}</Tag>
                  </span>
                  <div className="flex items-center gap-1">
                    {scheduleBlockCount > 0 && (
                      <Button size="small" type="primary" icon={<IconCheckCircle />} onClick={handleImportAllJsonBlocks} disabled={streaming}>
                        全部导入
                      </Button>
                    )}
                    <Button size="small" type="text" icon={<IconDelete />} onClick={() => setAllJsonBlocks([])} disabled={streaming}>
                      清空
                    </Button>
                  </div>
                </div>
              }
            >
              <div className="space-y-2">
                {allJsonBlocks.map((block) => {
                  const schedules = extractSchedulesArray(block.content);
                  return (
                    <div key={block.id} className="rounded-lg overflow-hidden" style={{ border: '1px solid var(--td-component-stroke)' }}>
                      <div className="flex items-center justify-between px-2 py-1" style={{ background: 'var(--td-bg-color-page)' }}>
                        <span className="text-xs" style={{ color: 'var(--td-text-color-secondary)' }}>
                          {schedules ? `${schedules.length} 条排班` : 'JSON'}
                        </span>
                        <Space size={2}>
                          <Tooltip content="复制">
                            <Button size="small" type="text" shape="circle" icon={<IconCopy />} onClick={() => handleCopyJson(block.content)} />
                          </Tooltip>
                          {schedules && (
                            <Tooltip content="导入排班">
                              <Button size="small" type="text" shape="circle"  icon={<IconCheckCircle />} onClick={() => handleImportSchedule(block.content)} disabled={streaming} />
                            </Tooltip>
                          )}
                          <Tooltip content="移除">
                            <Button size="small" type="text" shape="circle" icon={<IconDelete />} onClick={() => handleRemoveJsonBlock(block.id)} disabled={streaming} />
                          </Tooltip>
                        </Space>
                      </div>
                      <pre
                        className="px-2 py-1 overflow-auto text-xs"
                        style={{
                          maxHeight: 120,
                          fontFamily: 'monospace',
                          lineHeight: 1.5,
                          background: 'var(--td-bg-color-container)',
                          color: 'var(--td-text-color-primary)',
                          margin: 0,
                        }}
                      >
                        {block.content.length > 400 ? block.content.slice(0, 400) + '\n...' : block.content}
                      </pre>
                    </div>
                  );
                })}
              </div>
            </Card>
          )}
        </div>
        )}
      </div>
    </div>
  );
}
