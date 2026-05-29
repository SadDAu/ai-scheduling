import React from 'react';
import { SNOWADMIN_THEME } from '../types';

interface EmptyStateProps {
  icon?: React.ReactNode;
  title?: string;
  description?: string;
  action?: React.ReactNode;
}

const DefaultIcon: React.FC = () => (
  <svg width="64" height="64" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
    <rect x="8" y="8" width="48" height="48" rx="12" stroke={SNOWADMIN_THEME.border} strokeWidth="2" fill="var(--td-bg-color-component)" />
    <rect x="20" y="22" width="24" height="3" rx="1.5" fill={SNOWADMIN_THEME.border} />
    <rect x="20" y="30" width="16" height="3" rx="1.5" fill={SNOWADMIN_THEME.border} />
    <rect x="20" y="38" width="20" height="3" rx="1.5" fill={SNOWADMIN_THEME.border} />
  </svg>
);

const EmptyState: React.FC<EmptyStateProps> = ({
  icon,
  title = '暂无数据',
  description,
  action,
}) => {
  return (
    <div className="empty-state-container">
      <div className="empty-state-icon">{icon || <DefaultIcon />}</div>
      <div className="empty-state-title">{title}</div>
      {description && <div className="empty-state-desc">{description}</div>}
      {action && <div className="empty-state-action">{action}</div>}
    </div>
  );
};

export default EmptyState;
