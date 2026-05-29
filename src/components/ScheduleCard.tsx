import React from 'react';
import { Tag, Button, Space, Dropdown, Avatar } from '@arco-design/web-react';
import { IconEdit, IconDelete, IconCheck, IconMore } from '@arco-design/web-react/icon';
import type { Schedule } from '../types';
import { SNOWADMIN_THEME } from '../types';

interface ScheduleCardProps {
  schedule: Schedule;
  onEdit?: (schedule: Schedule) => void;
  onDelete?: (id: string) => void;
  onOk?: (id: string) => void;
  compact?: boolean;
}

const ScheduleCard: React.FC<ScheduleCardProps> = ({
  schedule,
  onEdit,
  onDelete,
  onOk,
  compact = false,
}) => {
  const getStatusLabel = (status: string) => {
    const statusMap: Record<string, string> = {
      draft: '草稿',
      published: '已发布',
      confirmed: '已确认',
    };
    return statusMap[status] || status;
  };

  const getStatusColor = (status: string) => {
    const colorMap: Record<string, string> = {
      draft: 'default',
      published: 'primary',
      confirmed: 'success',
    };
    return colorMap[status] || 'default';
  };

  const menuOptions = [
    {
      content: '编辑',
      value: 'edit',
      onClick: () => onEdit?.(schedule),
    },
    {
      content: '确认',
      value: 'confirm',
      onClick: () => onOk?.(schedule.id),
    },
    {
      content: '删除',
      value: 'delete',
      onClick: () => onDelete?.(schedule.id),
    },
  ].filter((option) => {
    if (option.value === 'confirm' && schedule.status !== 'published') return false;
    return true;
  });

  if (compact) {
    return (
      <div className="flex items-center gap-3 p-2 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors">
        <Avatar
          size="small"
          shape="circle"
          image={schedule.userAvatar}
          fallback={
            <div
              className="w-8 h-8 rounded-full flex items-center justify-center text-white text-sm"
              style={{ backgroundColor: schedule.shiftColor }}
            >
              {schedule.userName.charAt(0)}
            </div>
          }
        />
        <div className="flex-1 min-w-0">
          <div className="text-sm font-medium truncate">{schedule.userName}</div>
          <div className="flex items-center gap-2 mt-1">
            <span
              className="text-xs px-1.5 py-0.5 rounded"
              style={{
                backgroundColor: schedule.shiftColor + '20',
                color: schedule.shiftColor,
              }}
            >
              {schedule.shiftName}
            </span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className="snow-card schedule-card"
      style={{ borderLeftColor: schedule.shiftColor }}
    >
      <div className="flex items-start justify-between">
        <div className="flex items-center gap-3">
          <Avatar
            size="medium"
            shape="circle"
            image={schedule.userAvatar}
            fallback={
              <div
                className="w-10 h-10 rounded-full flex items-center justify-center text-white font-medium"
                style={{ backgroundColor: schedule.shiftColor }}
              >
                {schedule.userName.charAt(0)}
              </div>
            }
          />
          <div>
            <div className="font-medium">{schedule.userName}</div>
            <div className="text-sm" style={{ color: SNOWADMIN_THEME.textSecondary }}>{schedule.departmentName}</div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Tag color={getStatusColor(schedule.status)} className="mr-2">
            {getStatusLabel(schedule.status)}
          </Tag>
          <Dropdown
            trigger="click"
            placement="bottom-right"
            options={menuOptions}
          >
            <Button type="text" size="small" icon={<IconMore />} />
          </Dropdown>
        </div>
      </div>

      <div className="mt-4 flex items-center gap-4">
        <div className="flex items-center gap-2">
          <div
            className="w-3 h-3 rounded-full"
            style={{ backgroundColor: schedule.shiftColor }}
          />
          <span className="font-medium">{schedule.shiftName}</span>
        </div>
        <div style={{ color: SNOWADMIN_THEME.textSecondary }} className="text-sm">{schedule.date}</div>
      </div>

      {schedule.note && (
        <div className="mt-3 pt-3 border-t">
          <p className="text-sm" style={{ color: SNOWADMIN_THEME.textSecondary }}>{schedule.note}</p>
        </div>
      )}

      {schedule.status === 'published' && (
        <div className="mt-4 pt-4 border-t flex gap-2">
          <Button
            size="small"
            status="success"
            type="outline"
            icon={<IconCheck />}
            onClick={() => onOk?.(schedule.id)}
            className="flex-1"
          >
            确认
          </Button>
          <Button
            size="small"
            type="outline"
            icon={<IconEdit />}
            onClick={() => onEdit?.(schedule)}
            className="flex-1"
          >
            编辑
          </Button>
        </div>
      )}
    </div>
  );
};

export default ScheduleCard;
