/// <reference types="vitest/globals" />
/// <reference types="@testing-library/jest-dom/vitest" />
vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({
    user: { id: '1', name: 'Admin', role: 'admin' },
    token: 'token',
    login: vi.fn(),
    logout: vi.fn(),
    loading: false,
  }),
}));

vi.mock('../api', () => {
  const departmentList = vi.fn(() => Promise.resolve({ code: 0, data: [] }));
  const shiftList = vi.fn(() => Promise.resolve({ code: 0, data: [] }));
  const sessions = vi.fn(() => Promise.resolve({ code: 0, data: [] }));
  const quickCommands = vi.fn(() => Promise.resolve({ code: 0, data: [] }));
  const chatStream = vi.fn();
  const importJson = vi.fn(() => Promise.resolve({ code: 0 }));

  return {
    departmentApi: { list: departmentList },
    shiftApi: { list: shiftList },
    aiChatApi: {
      sessions,
      quickCommands,
    },
    aiApi: {
      chatStream,
    },
    scheduleApi: {
      importJson,
    },
  };
});

import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import AIAssistantPage, { extractJsonBlocks, extractSchedulesArray } from './AIAssistantPage';
import * as api from '../api';

let chatStreamMock: ReturnType<typeof vi.fn>;

describe('AIAssistantPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    chatStreamMock = vi.mocked(api.aiApi.chatStream);
  });

  it('renders expected AI assistant controls', async () => {
    render(<AIAssistantPage />);

    expect(await screen.findByText('发送')).toBeInTheDocument();
    expect(screen.getByText('AI自动生成排班')).toBeEnabled();
    expect(screen.getByText('AI冲突分析')).toBeEnabled();
    expect(screen.getByText('生成预测排班')).toBeEnabled();
  });

  it('sends a chat request when the user enters text and clicks send', async () => {
    chatStreamMock.mockResolvedValue(new Response('data: {"content":"你好"}\n\n', { status: 200 }));

    render(<AIAssistantPage />);

    const input = await screen.findByPlaceholderText(/描述你的排班需求/);
    await userEvent.type(input, '测试消息');

    const sendButton = screen.getByText('发送');
    expect(sendButton).toBeEnabled();

    await userEvent.click(sendButton);

    await waitFor(() => expect(chatStreamMock).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(sendButton).toBeEnabled());
  });

  it('parses JSON blocks and schedule arrays', () => {
    const jsonText = '这里是说明\n```json\n[{"id":"1"}]\n```\n';
    const blocks = extractJsonBlocks(jsonText);

    expect(blocks).toHaveLength(1);
    expect(JSON.parse(blocks[0])).toEqual([{ id: '1' }]);
    expect(extractSchedulesArray(blocks[0])).toEqual([{ id: '1' }]);
    expect(extractSchedulesArray('{"schedules":[{"id":"2"}]}')).toEqual([{ id: '2' }]);
  });
});
