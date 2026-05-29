import React, { useState, useRef, useEffect } from 'react';
import { Button, Input, Space, Tag } from '@arco-design/web-react';
import {
  IconSend,
  IconBulb,
  IconUser,
  IconStar,
  IconRefresh,
} from '@arco-design/web-react/icon';
import type { ChatMessage } from '../types';
import { SNOWADMIN_THEME } from '../types';

interface AIChatPanelProps {
  messages: ChatMessage[];
  onSend: (message: string) => void;
  onApplySchedules?: (schedules: any[]) => void;
  loading?: boolean;
}

const AIChatPanel: React.FC<AIChatPanelProps> = ({
  messages,
  onSend,
  onApplySchedules,
  loading = false,
}) => {
  const [inputValue, setInputValue] = useState('');
  const [suggestions, setSuggestions] = useState<any[]>([]);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const quickPrompts = [
    '生成本周排班',
    '优化当前排班',
    '分析排班冲突',
    '推荐换班方案',
  ];

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  useEffect(() => {
    const latestMessage = messages[messages.length - 1];
    if ((latestMessage as any)?.suggestions) {
      setSuggestions((latestMessage as any).suggestions);
    }
  }, [messages]);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  const handleSend = () => {
    if (inputValue.trim()) {
      onSend(inputValue);
      setInputValue('');
    }
  };

  const handleQuickPrompt = (prompt: string) => {
    onSend(prompt);
  };

  const handleApplySuggestions = () => {
    if (suggestions.length > 0 && onApplySchedules) {
      onApplySchedules(suggestions);
      setSuggestions([]);
    }
  };

  const renderMarkdown = (content: string) => {
    return content.split('\n').map((line, index) => {
      if (line.startsWith('• ') || line.startsWith('- ')) {
        return (
          <div key={index} className="flex items-start gap-2">
            <span style={{ color: 'var(--td-brand-color)' }}>•</span>
            <span>{line.substring(2)}</span>
          </div>
        );
      }
      if (line.match(/^\d+\./)) {
        const match = line.match(/^(\d+)\.\s*(.*)$/);
        if (match) {
          return (
            <div key={index} className="flex items-start gap-2">
              <span style={{ color: 'var(--td-brand-color)', fontWeight: 500 }}>{match[1]}.</span>
              <span>{match[2]}</span>
            </div>
          );
        }
      }
      if (line.trim() === '') {
        return <div key={index} style={{ height: 8 }} />;
      }
      return <div key={index}>{line}</div>;
    });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', background: 'var(--td-bg-color-container)', borderRadius: 8 }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 16px', borderBottom: '1px solid var(--td-component-stroke)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <IconBulb style={{ color: 'var(--td-brand-color)' }} />
          <span style={{ fontWeight: 500 }}>AI助手</span>
        </div>
        <Button type="text" size="small" icon={<IconRefresh />}>
          新对话
        </Button>
      </div>

      {/* Messages */}
      <div style={{ flex: 1, overflow: 'auto', padding: 16, display: 'flex', flexDirection: 'column', gap: 16 }}>
        {messages.length === 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100%', color: 'var(--td-text-color-placeholder)' }}>
            <IconBulb style={{ fontSize: 48, color: 'var(--td-brand-color)', marginBottom: 16, opacity: 0.3 }} />
            <p style={{ textAlign: 'center', marginBottom: 16 }}>
              你好！我是AI排班助手
              <br />
              <span style={{ fontSize: 12 }}>
                用自然语言描述你的排班需求
              </span>
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'center' }}>
              {quickPrompts.map((prompt, index) => (
                <Tag
                  key={index}
                  style={{ cursor: 'pointer' }}
                  onClick={() => handleQuickPrompt(prompt)}
                >
                  <IconStar style={{ marginRight: 4 }} />
                  {prompt}
                </Tag>
              ))}
            </div>
          </div>
        )}

        {messages.map((message) => (
          <div
            key={message.id || message.timestamp}
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: 12,
              flexDirection: message.role === 'user' ? 'row-reverse' : 'row',
            }}
          >
            <div
              style={{
                width: 32, height: 32, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
                background: message.role === 'user' ? 'var(--td-brand-color)' : SNOWADMIN_THEME.info,
                color: '#fff',
              }}
            >
              {message.role === 'user' ? <IconUser /> : <IconBulb />}
            </div>
            <div
              className={message.role === 'user' ? 'chat-bubble-user' : 'chat-bubble-ai'}
              style={{ maxWidth: '80%', padding: '12px 16px', fontSize: 14 }}
            >
              {renderMarkdown(message.content)}
            </div>
          </div>
        ))}

        {loading && (
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
            <div style={{ width: 32, height: 32, borderRadius: '50%', background: SNOWADMIN_THEME.info, color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <IconBulb />
            </div>
            <div className="chat-bubble-ai" style={{ padding: '12px 16px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ fontSize: 12, color: 'var(--td-text-color-secondary)' }}>AI思考中...</span>
              </div>
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Suggestions */}
      {suggestions.length > 0 && (
        <div style={{ padding: '12px 16px', borderTop: '1px solid var(--td-component-stroke)', background: 'var(--td-bg-color-page)' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
            <span style={{ fontSize: 12, fontWeight: 500 }}>排班建议 ({suggestions.length} 条)</span>
            <Button size="small" type="primary" onClick={handleApplySuggestions}>
              应用全部
            </Button>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {suggestions.slice(0, 3).map((suggestion, index) => (
              <Tag key={index} color="arcoblue">
                {suggestion.date} - {suggestion.shiftId}
              </Tag>
            ))}
            {suggestions.length > 3 && (
              <Tag>+{suggestions.length - 3} 更多</Tag>
            )}
          </div>
        </div>
      )}

      {/* Quick prompts */}
      {messages.length > 0 && (
        <div style={{ padding: '8px 16px', borderTop: '1px solid var(--td-component-stroke)' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {quickPrompts.map((prompt, index) => (
              <Tag
                key={index}
                style={{ cursor: 'pointer' }}
                onClick={() => handleQuickPrompt(prompt)}
              >
                {prompt}
              </Tag>
            ))}
          </div>
        </div>
      )}

      {/* Input */}
      <div style={{ padding: '12px 16px', borderTop: '1px solid var(--td-component-stroke)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Input
            value={inputValue}
            onChange={(value: string) => setInputValue(value)}
            placeholder="输入排班需求..."
            onEnter={() => handleSend()}
            style={{ flex: 1 }}
          />
          <Button
            type="primary"
            icon={<IconSend />}
            onClick={handleSend}
            disabled={!inputValue.trim() || loading}
          />
        </div>
      </div>
    </div>
  );
};

export default AIChatPanel;
