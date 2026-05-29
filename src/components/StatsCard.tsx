import React from 'react';
import { Card } from '@arco-design/web-react';
import { SNOWADMIN_THEME } from '../types';

interface StatsCardProps {
  icon: React.ReactNode;
  title: string;
  value: number | string;
  color?: string;
  trend?: string;
}

export default function StatsCard({ icon, title, value, color = SNOWADMIN_THEME.primary, trend }: StatsCardProps) {
  return (
    <Card border className="snow-card" style={{ padding: '16px 20px' }}>
      <div className="flex items-center gap-3">
        <div
          className="flex items-center justify-center w-12 h-12 rounded-xl"
          style={{ background: `${color}15`, color }}
        >
          {icon}
        </div>
        <div>
          <div className="text-sm" style={{ color: SNOWADMIN_THEME.textSecondary }}>{title}</div>
          <div className="text-2xl font-bold mt-1">{value}</div>
          {trend && (
            <div className="text-xs mt-1" style={{ color: trend.startsWith('+') ? SNOWADMIN_THEME.success : SNOWADMIN_THEME.error }}>
              {trend}
            </div>
          )}
        </div>
      </div>
    </Card>
  );
}
