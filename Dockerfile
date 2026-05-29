# ===== 阶段1：构建前端 =====
FROM node:20-alpine AS frontend-builder

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

# ===== 阶段2：生产镜像 =====
FROM node:20-alpine

WORKDIR /app

# 安装生产依赖
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

# 复制后端源码
COPY server ./server
COPY tsconfig.json ./

# 复制前端构建产物，后端将托管静态文件
COPY --from=frontend-builder /app/dist ./dist/public

# 创建数据目录
RUN mkdir -p /app/data

# 环境变量默认值（可通过 docker run -e 或 docker-compose 覆盖）
ENV PORT=3000 \
    NODE_ENV=production \
    DB_PATH=./data/scheduling.db \
    CORS_ORIGINS=http://localhost:3000 \
    JWT_SECRET=change-me-in-production

EXPOSE 3000

# 数据持久化
VOLUME ["/app/data"]

CMD ["npx", "tsx", "server/index.ts"]
