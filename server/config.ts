import dotenv from 'dotenv';
import { homedir, platform } from 'os';
import { join } from 'path';
dotenv.config();

// 数据库存储在系统本地固定路径，确保数据持久化
function getDefaultDbPath(): string {
  const os = platform();
  if (os === 'win32') {
    // Windows: C:\ProgramData\AIScheduling\data\scheduling.db
    return join(process.env.PROGRAMDATA || 'C:\\ProgramData', 'AIScheduling', 'data', 'scheduling.db');
  } else if (os === 'darwin') {
    // macOS: ~/Library/Application Support/AIScheduling/data/scheduling.db
    return join(homedir(), 'Library', 'Application Support', 'AIScheduling', 'data', 'scheduling.db');
  } else {
    // Linux: /var/lib/ai-scheduling/data/scheduling.db
    return join('/var', 'lib', 'ai-scheduling', 'data', 'scheduling.db');
  }
}

export const config = {
  server: {
    port: parseInt(process.env.PORT || '3000', 10),
    corsOrigins: process.env.CORS_ORIGINS || 'http://localhost:5173',
  },
  jwt: {
    secret: process.env.JWT_SECRET || 'default-dev-secret',
    expiresIn: '7d',
  },
  db: {
    path: process.env.DB_PATH || getDefaultDbPath(),
  },
  ai: {
    apiKey: process.env.AI_API_KEY || '',
    model: process.env.AI_MODEL || 'gpt-4o',
    baseUrl: process.env.AI_BASE_URL || 'https://api.openai.com/v1',
  },
};
