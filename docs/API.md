# API 文档

## 概述

Night-Shift Optimizer 提供两套 API：
- **Python FastAPI** (端口 8000)：核心优化引擎
- **Node.js Express** (端口 3000)：Web 前端代理

建议生产环境通过 Express 代理访问 FastAPI，以获得更好的跨域支持和统一的 API 风格。

## 服务器启动

### Python FastAPI 服务

```bash
cd src/python
uvicorn api_server:app --host 0.0.0.0 --port 8000
```

### Node.js Express 代理

```bash
cd src/typescript
npx ts-node src/server.ts
# 或编译后运行
npm run build
node dist/server.js
```

## Python FastAPI 端点

### GET /api/health

健康检查接口。

**响应示例：**
```json
{
  "status": "healthy",
  "version": "1.0.0",
  "uptime": 3600.5
}
```

### GET /api/metrics

返回运行指标。

**响应示例：**
```json
{
  "total_optimizations": 42,
  "avg_solve_time_ms": 2350.5,
  "last_optimization": "2024-01-08T14:30:00Z",
  "pareto_solutions_count": 39
}
```

### POST /api/optimize

执行排班优化。

**请求体：**
```json
{
  "departments": [
    {
      "name": "内科",
      "night_shift_required": 7,
      "min_staff_per_night": 3,
      "required_skills": ["内科基础"]
    }
  ],
  "nurses": [
    {
      "id": "N001",
      "name": "张三",
      "department": "内科",
      "skills": ["内科基础", "静脉穿刺"],
      "max_nights_per_week": 5,
      "preferred_nights": [1, 2, 3]
    }
  ],
  "weights": {
    "department_satisfaction": 0.4,
    "fairness": 0.3,
    "requirement_met": 0.3
  },
  "population_size": 100,
  "generations": 50
}
```

**响应示例：**
```json
{
  "success": true,
  "pareto_front": [
    {
      "id": "solution_1",
      "objectives": {
        "department_satisfaction": 0.85,
        "fairness": 0.78,
        "requirement_met": 0.92
      },
      "assignments": [
        {
          "nurse_id": "N001",
          "department": "内科",
          "nights": [1, 3, 5]
        }
      ],
      "total_score": 0.85
    }
  ],
  "statistics": {
    "total_solutions": 39,
    "computation_time_ms": 2340,
    "population_size": 100,
    "generations": 50
  }
}
```

### GET /api/solutions

获取所有帕累托解。

**查询参数：**
- `limit` (int, 可选)：返回数量上限，默认 50
- `sort_by` (string, 可选)：排序字段，可选值 `department_satisfaction`, `fairness`, `requirement_met`

**响应示例：**
```json
{
  "solutions": [
    {
      "id": "solution_1",
      "objectives": {
        "department_satisfaction": 0.85,
        "fairness": 0.78,
        "requirement_met": 0.92
      },
      "assignments": [...],
      "total_score": 0.85
    }
  ],
  "total": 39
}
```

### GET /api/satisfaction

获取满意度报告。

**查询参数：**
- `solution_id` (string, 可选)：指定解 ID，不指定则使用最优解

**响应示例：**
```json
{
  "solution_id": "solution_1",
  "department_satisfaction": [
    {
      "department": "内科",
      "score": 0.85,
      "nights_assigned": 7,
      "nights_required": 7,
      "coverage_rate": 1.0
    }
  ],
  "nurse_satisfaction": [
    {
      "nurse_id": "N001",
      "name": "张三",
      "score": 0.82,
      "nights_assigned": 3,
      "preferred_nights_match": 2
    }
  ],
  "fairness_index": 0.78,
  "gini_coefficient": 0.22
}
```

### GET /api/departments

获取科室列表。

**响应示例：**
```json
{
  "departments": [
    {
      "name": "内科",
      "night_shift_required": 7,
      "min_staff_per_night": 3,
      "required_skills": ["内科基础"]
    }
  ]
}
```

### GET /api/nurses

获取护士列表。

**响应示例：**
```json
{
  "nurses": [
    {
      "id": "N001",
      "name": "张三",
      "department": "内科",
      "skills": ["内科基础", "静脉穿刺"],
      "max_nights_per_week": 5,
      "preferred_nights": [1, 2, 3]
    }
  ]
}
```

## Node.js Express 代理端点

Express 服务器代理所有 FastAPI 端点，路径前缀 `/api`：

| 路径 | 方法 | 代理目标 | 说明 |
|------|------|----------|------|
| `/api/health` | GET | FastAPI `/api/health` | 健康检查 |
| `/api/metrics` | GET | FastAPI `/api/metrics` | 运行指标 |
| `/api/optimize` | POST | FastAPI `/api/optimize` | 执行优化 |
| `/api/solutions` | GET | FastAPI `/api/solutions` | 获取解列表 |
| `/api/satisfaction` | GET | FastAPI `/api/satisfaction` | 获取满意度报告 |
| `/api/departments` | GET | FastAPI `/api/departments` | 获取科室列表 |
| `/api/nurses` | GET | FastAPI `/api/nurses` | 获取护士列表 |

## TypeScript API 客户端

### 安装

```typescript
import { NightShiftClient } from './api_client';

const client = new NightShiftClient({
  baseUrl: 'http://localhost:8000',  // 或 Express 代理 'http://localhost:3000'
  timeout: 30000
});
```

### 方法

#### `optimize(departments, nurses, options?)`

执行优化。

```typescript
const solutions = await client.optimize(departments, nurses, {
  weights: { department_satisfaction: 0.4, fairness: 0.3, requirement_met: 0.3 },
  population_size: 100,
  generations: 50
});
```

#### `getSolutions(params?)`

获取帕累托解列表。

```typescript
const { solutions } = await client.getSolutions({
  limit: 20,
  sort_by: 'department_satisfaction'
});
```

#### `getSatisfaction(solutionId?)`

获取满意度报告。

```typescript
const report = await client.getSatisfaction('solution_1');
```

#### `healthCheck()`

健康检查。

```typescript
const isHealthy = await client.healthCheck();
```

#### `getMetrics()`

获取运行指标。

```typescript
const metrics = await client.getMetrics();
```

## 错误响应

所有端点可能返回以下错误：

| 状态码 | 说明 | 响应体 |
|--------|------|--------|
| 400 | 请求参数错误 | `{"error": "Invalid parameter", "detail": "..."}` |
| 404 | 资源不存在 | `{"error": "Not found", "detail": "..."}` |
| 500 | 服务器内部错误 | `{"error": "Internal server error", "detail": "..."}` |
| 503 | 服务不可用 | `{"error": "Service unavailable", "detail": "..."}` |

## 速率限制

Express 代理默认限制：
- `/api/optimize`：每分钟 10 次
- 其他端点：每分钟 60 次

生产环境建议使用 Nginx 或 API Gateway 实现更严格的速率控制。

## WebSocket（预留）

未来版本可能支持 WebSocket 实时推送优化进度。

```
ws://localhost:8000/ws/optimize
```