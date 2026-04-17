# 部署指南

## 目录

- [快速开始](#快速开始)
- [Docker 部署](#docker-部署)
- [手动部署](#手动部署)
- [配置说明](#配置说明)
- [验证部署](#验证部署)
- [故障排查](#故障排查)

---

## 快速开始

### 使用 Docker Compose 一键部署

```bash
# 克隆项目
git clone <repository-url>
cd night-shift-optimizer

# 一键启动（推荐）
docker-compose up -d

# 查看服务状态
docker-compose ps

# 查看日志
docker-compose logs -f
```

访问地址：
- Web 界面：http://localhost:3000
- 大屏展示：http://localhost:3000/bigscreen.html
- API 文档：http://localhost:8000/docs

---

## Docker 部署

### 环境要求

- Docker 20.10+
- Docker Compose 2.0+

### 部署步骤

#### 1. 配置文件

```bash
# 复制环境变量模板
cp .env.example .env

# 编辑配置（可选）
nano .env
```

#### 2. 构建并启动

```bash
# 构建镜像
docker-compose build

# 启动服务
docker-compose up -d

# 查看服务状态
docker-compose ps
```

#### 3. 访问服务

| 服务 | 地址 |
|------|------|
| Web 可视化 | http://localhost:3000 |
| 大屏展示 | http://localhost:3000/bigscreen.html |
| FastAPI 文档 | http://localhost:8000/docs |
| API 健康检查 | http://localhost:8000/api/health |

### 部署模式

#### 分离部署（推荐生产环境）

分别启动 Python API 和 Node.js Web 服务：

```bash
# 启动 Python API
docker-compose up -d python-api

# 启动 Web 服务器
docker-compose up -d web-server
```

#### 一体化部署（开发/测试用）

使用 combined 服务同时启动两个组件：

```bash
docker-compose up -d production
```

### 数据持久化

- `./data` 目录挂载到容器 `/app/data`
- 日志存储在 Docker volume `python-logs`

### 停止服务

```bash
docker-compose down

# 停止并删除数据卷
docker-compose down -v
```

---

## 手动部署

### 环境要求

- Python 3.10+
- Node.js 18+
- npm 或 yarn

### Python 后端部署

```bash
# 进入 Python 目录
cd src/python

# 创建虚拟环境
python -m venv venv
source venv/bin/activate  # Linux/Mac
# venv\Scripts\activate  # Windows

# 安装依赖
pip install -r requirements.txt

# 启动服务
uvicorn api_server:app --host 0.0.0.0 --port 8000
```

### Node.js 前端部署

```bash
# 进入 TypeScript 目录
cd src/typescript

# 安装依赖
npm install

# 编译 TypeScript
npm run build

# 启动服务
node dist/server.js
```

### 使用 systemd 管理服务

创建 `/etc/systemd/system/night-shift-api.service`:

```ini
[Unit]
Description=Night Shift Optimizer Python API
After=network.target

[Service]
User=www-data
WorkingDirectory=/opt/night-shift-optimizer/src/python
ExecStart=/opt/night-shift-optimizer/venv/bin/uvicorn api_server:app --host 0.0.0.0 --port 8000
Restart=always

[Install]
WantedBy=multi-user.target
```

创建 `/etc/systemd/system/night-shift-web.service`:

```ini
[Unit]
Description=Night Shift Optimizer Web Server
After=network.target

[Service]
User=www-data
WorkingDirectory=/opt/night-shift-optimizer/src/typescript
ExecStart=/usr/bin/node dist/server.js
Restart=always

[Install]
WantedBy=multi-user.target
```

启动服务：

```bash
sudo systemctl daemon-reload
sudo systemctl enable night-shift-api night-shift-web
sudo systemctl start night-shift-api night-shift-web
```

---

## 配置说明

### 环境变量

| 变量 | 默认值 | 说明 |
|------|--------|------|
| `FASTAPI_PORT` | 8000 | Python API 服务端口 |
| `WEB_API_PORT` | 3000 | Node.js Web 服务端口 |
| `PYTHON_API_URL` | http://python-api:8000 | Python API 地址 |
| `LOG_LEVEL` | INFO | 日志级别 |
| `OPT_POP_SIZE` | 100 | 优化种群大小 |
| `OPT_GENERATIONS` | 50 | 优化迭代次数 |

### 端口修改

修改 `.env` 文件后重启服务：

```bash
# 编辑配置
nano .env

# 重启服务
docker-compose down
docker-compose up -d
```

---

## 验证部署

### 健康检查

```bash
# 检查 Python API
curl http://localhost:8000/api/health

# 检查 Node.js Web
curl http://localhost:3000/api/health

# 检查 metrics
curl http://localhost:8000/api/metrics
```

### 功能测试

```bash
# 使用 CLI 测试优化
docker-compose exec web-server night-shift optimize --input /app/data/sample_input.yaml

# 查看帕累托解
docker-compose exec web-server night-shift solutions

# 查看满意度报告
docker-compose exec web-server night-shift satisfaction
```

### Web 界面测试

1. 打开浏览器访问 http://localhost:3000
2. 确认帕累托前沿散点图加载正常
3. 确认科室满意度雷达图显示正常
4. 测试方案选择功能

---

## 故障排查

### 服务启动失败

#### 检查日志

```bash
# 查看所有服务日志
docker-compose logs -f

# 查看特定服务日志
docker-compose logs -f python-api
docker-compose logs -f web-server
```

#### 常见问题

**问题：端口被占用**

```bash
# 检查端口占用
netstat -tlnp | grep 8000
netstat -tlnp | grep 3000

# 修改 .env 中的端口配置
FASTAPI_PORT=8001
WEB_API_PORT=3001
```

**问题：容器无法启动**

```bash
# 检查 Docker 状态
docker ps -a

# 删除并重新构建
docker-compose down
docker-compose build --no-cache
docker-compose up -d
```

**问题：API 调用失败**

```bash
# 检查网络连接
docker-compose exec web-server curl http://python-api:8000/api/health

# 检查环境变量
docker-compose exec web-server env | grep PYTHON_API_URL
```

### 性能问题

**问题：优化速度慢**

- 增加种群大小：`OPT_POP_SIZE=200`
- 减少迭代次数：`OPT_GENERATIONS=30`

**问题：内存不足**

- 限制 Docker 内存使用
- 减少优化种群大小

### 数据问题

**问题：数据无法写入**

```bash
# 检查目录权限
ls -la data/

# 修改权限
chmod -R 755 data/
```

---

## 生产环境建议

### 安全建议

1. 使用反向代理（Nginx）
2. 配置 HTTPS
3. 设置防火墙规则
4. 定期更新镜像

### Nginx 配置示例

```nginx
server {
    listen 80;
    server_name your-domain.com;

    # Web 前端
    location / {
        proxy_pass http://localhost:3000;
        proxy_set_header Host $host;
    }

    # API 反向代理
    location /api {
        proxy_pass http://localhost:8000;
        proxy_set_header Host $host;
    }
}
```

### 备份策略

```bash
# 备份数据目录
tar -czf backup-$(date +%Y%m%d).tar.gz data/

# 备份 Docker 卷
docker run --rm -v night-shift_python-logs:/data -v $(pwd):/backup alpine tar -czf /backup/logs-backup.tar.gz /data
```
