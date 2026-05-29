import React, { useState, useMemo } from 'react';
import { Button, Tag, Message } from '@arco-design/web-react';
import {
  IconLeft,
  IconRight,
  IconPlus,
} from '@arco-design/web-react/icon';
import type { Schedule, Shift } from '../types';
import { SNOWADMIN_THEME } from '../types';

interface ScheduleCalendarProps {
  schedules: Schedule[];
  shifts: Shift[];
  onEdit?: (schedule: Schedule) => void;
  onDelete?: (id: string) => void;
  onAdd?: () => void;
  onDateClick?: (date: string) => void;
}

const ScheduleCalendar: React.FC<ScheduleCalendarProps> = ({
  schedules,
  shifts,
  onEdit,
  onDelete,
  onAdd,
  onDateClick,
}) => {
  const [currentDate, setCurrentDate] = useState(new Date());

  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();

  const weekDays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

  const calendarDays = useMemo(() => {
    const firstDay = new Date(year, month, 1);
    const lastDay = new Date(year, month + 1, 0);
    const startDayOfWeek = firstDay.getDay();
    const daysInMonth = lastDay.getDate();

    const days: Array<{
      date: string;
      day: number;
      isCurrentMonth: boolean;
      isToday: boolean;
      schedules: Schedule[];
    }> = [];

    // Previous month days
    const prevMonthLastDay = new Date(year, month, 0).getDate();
    for (let i = startDayOfWeek - 1; i >= 0; i--) {
      const day = prevMonthLastDay - i;
      const date = formatDate(year, month - 1, day);
      days.push({
        date,
        day,
        isCurrentMonth: false,
        isToday: false,
        schedules: getSchedulesForDate(date),
      });
    }

    // Current month days
    const today = new Date();
    for (let day = 1; day <= daysInMonth; day++) {
      const date = formatDate(year, month, day);
      days.push({
        date,
        day,
        isCurrentMonth: true,
        isToday: today.getFullYear() === year && today.getMonth() === month && today.getDate() === day,
        schedules: getSchedulesForDate(date),
      });
    }

    // Next month days
    const remainingDays = 42 - days.length;
    for (let day = 1; day <= remainingDays; day++) {
      const date = formatDate(year, month + 1, day);
      days.push({
        date,
        day,
        isCurrentMonth: false,
        isToday: false,
        schedules: getSchedulesForDate(date),
      });
    }

    return days;
  }, [year, month, schedules]);

  const formatDate = (y: number, m: number, d: number): string => {
    const date = new Date(y, m, d);
    return date.toISOString().split('T')[0];
  };

  const getSchedulesForDate = (date: string): Schedule[] => {
    return schedules.filter((s) => s.date === date);
  };

  const handlePrevMonth = () => {
    setCurrentDate(new Date(year, month - 1, 1));
  };

  const handleNextMonth = () => {
    setCurrentDate(new Date(year, month + 1, 1));
  };

  const handleToday = () => {
    setCurrentDate(new Date());
  };

  const handleCellClick = (date: string, hasSchedules: boolean) => {
    if (hasSchedules) {
      onDateClick?.(date);
    } else {
      onAdd?.();
    }
  };

  const getShiftColor = (shiftId: string): string => {
    const shift = shifts.find((s) => s.id === shiftId);
    return shift?.color || SNOWADMIN_THEME.info;
  };

  return (
    <div className="schedule-calendar">
      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-4">
          <h3 className="text-lg font-semibold">
            {year}年 {month + 1}月
          </h3>
          <Button size="small" type="outline" onClick={handleToday}>
            今天
          </Button>
        </div>
        <div className="flex items-center gap-2">
          <Button size="small" type="outline" icon={<IconLeft />} onClick={handlePrevMonth} />
          <Button size="small" type="outline" icon={<IconRight />} onClick={handleNextMonth} />
        </div>
      </div>

      {/* Week days header */}
      <div className="calendar-grid-header">
        <div className="grid grid-cols-7 gap-px bg-gray-200 dark:bg-gray-700">
          {weekDays.map((day) => (
            <div
              key={day}
              className="bg-gray-100 dark:bg-gray-800 text-center py-2 text-sm font-medium text-gray-600 dark:text-gray-300"
            >
              {day}
            </div>
          ))}
        </div>
      </div>

      {/* Calendar grid */}
      <div className="calendar-grid bg-gray-200 dark:bg-gray-700 rounded-lg overflow-hidden">
        {calendarDays.map((day, index) => (
          <div
            key={index}
            className={`calendar-cell ${!day.isCurrentMonth ? 'other-month' : ''} ${
              day.isToday ? 'today' : ''
            }`}
            onClick={() => handleCellClick(day.date, day.schedules.length > 0)}
          >
            <div className="flex items-center justify-between mb-2">
              <span
                className={`text-sm font-medium ${
                  day.isToday
                    ? 'bg-blue-500 text-white rounded-full w-7 h-7 flex items-center justify-center'
                    : ''
                }`}
              >
                {day.day}
              </span>
              {day.schedules.length === 0 && day.isCurrentMonth && (
                <Button
                  size="small"
                  type="text"
                  icon={<IconPlus />}
                  className="opacity-0 hover:opacity-100"
                  onClick={(e) => {
                    e.stopPropagation();
                    onAdd?.();
                  }}
                />
              )}
            </div>
            <div className="space-y-1">
              {day.schedules.slice(0, 3).map((schedule) => (
                <div
                  key={schedule.id}
                  className="text-xs p-1 rounded truncate cursor-pointer hover:opacity-80 transition-opacity"
                  style={{
                    backgroundColor: getShiftColor(schedule.shiftId) + '20',
                    color: getShiftColor(schedule.shiftId),
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    onEdit?.(schedule);
                  }}
                  title={`${schedule.userName} - ${schedule.shiftName}`}
                >
                  {schedule.userName} · {schedule.shiftName}
                </div>
              ))}
              {day.schedules.length > 3 && (
                <div className="text-xs text-gray-500 pl-1">
                  +{day.schedules.length - 3} 更多
                </div>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Legend */}
      <div className="mt-4 flex flex-wrap gap-4">
        <span className="text-sm text-gray-500">班次图例：</span>
        {shifts.slice(0, 5).map((shift) => (
          <div key={shift.id} className="flex items-center gap-1">
            <div
              className="w-3 h-3 rounded"
              style={{ backgroundColor: shift.color }}
            />
            <span className="text-xs">{shift.name}</span>
          </div>
        ))}
      </div>
    </div>
  );
};

export default ScheduleCalendar;
