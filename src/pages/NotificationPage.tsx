import React, { useEffect, useState } from 'react';
import { Card, Button, Tag, Message, Space, List } from '@arco-design/web-react';
import { IconCheck, IconDelete, IconSearch } from '@arco-design/web-react/icon';
import { useNavigate } from 'react-router-dom';
import { notificationApi } from '../api';

import type { Notification } from '../types';

export default function NotificationPage() {
  const navigate = useNavigate();
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(false);
  const [unread, setUnread] = useState(0);

  useEffect(() => { loadNotifications(); }, []);

  const loadNotifications = async () => {
    setLoading(true);
    const res = await notificationApi.list({ pageSize: '100' });
    if (res.code === 0) {
      setNotifications((res.data as any)?.list || []);
      setUnread((res.data as any)?.unread || 0);
    }
    setLoading(false);
  };

  const handleMarkRead = async (id: string) => {
    await notificationApi.markRead(id);
    loadNotifications();
  };

  const handleMarkAllRead = async () => {
    await notificationApi.markAllRead();
    Message.success('全部已读');
    loadNotifications();
  };

  const handleDelete = async (id: string) => {
    await notificationApi.delete(id);
    loadNotifications();
  };

  const handleClick = (n: Notification) => {
    if (!n.is_read) handleMarkRead(n.id);
    if (n.link) navigate(n.link);
  };

  const typeColorMap: Record<string, string> = {
    swap_request: 'blue',
    swap_approved: 'green',
    swap_rejected: 'red',
    swap_pending_approval: 'orange',
    schedule_published: 'blue',
    leave_approved: 'green',
    leave_rejected: 'red',
  };

  return (
    <div className="space-y-4">

      <div className="flex items-center justify-between page-header-animate">
        <h2 className="text-xl font-bold">
          消息通知
          {unread > 0 && <Tag size="small" style={{ marginLeft: 8 }}>{unread} 未读</Tag>}
        </h2>
        <Space>
          <Button type="outline" icon={<IconSearch />} onClick={handleMarkAllRead} disabled={unread === 0}>全部已读</Button>
        </Space>
      </div>

      <Card bordered className="card-animate" style={{ animationDelay: '0.1s' }}>
        {notifications.length === 0 ? (
          <div className="text-center py-8" style={{ color: 'var(--td-text-color-placeholder)' }}>暂无通知</div>
        ) : (
          <List>
            {notifications.map(n => (
              <List.Item key={n.id} style={{ cursor: n.link ? 'pointer' : 'default', opacity: n.is_read ? 0.6 : 1 }} onClick={() => handleClick(n)}>
                <div className="flex items-center justify-between w-full">
                  <div className="flex items-center gap-3">
                    {!n.is_read && <div style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--td-brand-color)' }} />}
                    <div>
                      <div className="font-medium">{n.title}</div>
                      {n.content && <div className="text-sm mt-1" style={{ color: 'var(--td-text-color-secondary)' }}>{n.content}</div>}
                      <div className="text-xs mt-1" style={{ color: 'var(--td-text-color-placeholder)' }}>{n.created_at?.replace('T', ' ').slice(0, 16)}</div>
                    </div>
                  </div>
                  <Space>
                    {!n.is_read && (
                      <Button type="text" size="small" icon={<IconCheck />} onClick={(e) => { e.stopPropagation(); handleMarkRead(n.id); }}>已读</Button>
                    )}
                    <Button type="text" size="small" status="danger" icon={<IconDelete />} onClick={(e) => { e.stopPropagation(); handleDelete(n.id); }}>删除</Button>
                  </Space>
                </div>
              </List.Item>
            ))}
          </List>
        )}
      </Card>
    </div>
  );
}
