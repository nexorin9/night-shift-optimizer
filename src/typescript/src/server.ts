/**
 * Express API Server
 * 代理 Python FastAPI 优化结果，提供 Web API 接口
 */

/* eslint-disable @typescript-eslint/no-require-imports */
const express = require('express');
const cors = require('cors');
const axios = require('axios');
const { AxiosError } = axios;
import type {
  OptimizeResponse,
  SolutionsResponse,
  HealthResponse,
  SatisfactionReport,
  ParetoSolution,
  Department,
  Nurse,
} from './types';

// ==================== 类型定义 ====================

interface PythonOptimizeRequest {
  departments: Department[];
  nurses: Nurse[];
  days?: number;
  pop_size?: number;
  n_generations?: number;
  use_mock_data?: boolean;
}

interface OptimizeRequestBody {
  departments: Department[];
  nurses: Nurse[];
  days?: number;
  pop_size?: number;
  n_generations?: number;
  use_mock_data?: boolean;
}

interface SatisfactionRequestBody {
  departments: Department[];
  nurses: Nurse[];
  solutions: ParetoSolution[];
  selected_solution_id?: string;
}

interface ApiHealthResponse {
  status: 'healthy' | 'error';
  timestamp: string;
  version: string;
  python_api?: string;
  error?: string;
}

// ==================== 常量配置 ====================

const PORT = parseInt(process.env.PORT || '3000', 10);
const PYTHON_API_URL = process.env.PYTHON_API_URL || 'http://localhost:8000';
const API_TIMEOUT = 120000; // 120 秒超时

// ==================== Express 应用 ====================

const app = express();

// CORS 配置
app.use(cors({
  origin: '*',
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Accept', 'Authorization'],
}));

// JSON 解析中间件
app.use(express.json({ limit: '50mb' }));

// 请求日志中间件
app.use((req: any, _res: any, next: any) => {
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.path}`);
  next();
});

// ==================== 工具函数 ====================

/**
 * 代理请求到 Python API
 */
async function proxyToPython<T>(
  method: 'get' | 'post',
  path: string,
  data?: unknown
): Promise<T> {
  const url = `${PYTHON_API_URL}${path}`;
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const response: { data: T } = await axios.request({
      method,
      url,
      data,
      timeout: API_TIMEOUT,
      headers: { 'Content-Type': 'application/json' },
    });
    return response.data;
  } catch (error: any) {
    const axiosError = error;
    if (axiosError.response?.data?.detail) {
      throw new Error(`Python API 错误: ${axiosError.response.data.detail}`);
    } else if (axiosError.message) {
      throw new Error(`Python API 错误: ${axiosError.message}`);
    }
    throw error;
  }
}

/**
 * 验证优化请求体
 */
function validateOptimizeRequest(body: unknown): PythonOptimizeRequest {
  if (!body || typeof body !== 'object') {
    throw new Error('请求体格式错误');
  }
  const req = body as Record<string, unknown>;

  if (!Array.isArray(req.departments)) {
    throw new Error('departments 必须是数组');
  }
  if (!Array.isArray(req.nurses)) {
    throw new Error('nurses 必须是数组');
  }

  return {
    departments: req.departments as Department[],
    nurses: req.nurses as Nurse[],
    days: typeof req.days === 'number' ? req.days : 7,
    pop_size: typeof req.pop_size === 'number' ? req.pop_size : 100,
    n_generations: typeof req.n_generations === 'number' ? req.n_generations : 50,
    use_mock_data: Boolean(req.use_mock_data),
  };
}

// ==================== API 路由 ====================

/**
 * GET /api/health
 * 健康检查
 */
app.get('/api/health', async (_req: any, res: any) => {
  try {
    const pythonHealth = await proxyToPython<HealthResponse>('get', '/health');
    res.json({
      status: 'healthy',
      timestamp: new Date().toISOString(),
      version: '1.0.0',
      python_api: pythonHealth.status === 'healthy' ? 'connected' : 'error',
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    res.status(503).json({
      status: 'error',
      timestamp: new Date().toISOString(),
      version: '1.0.0',
      python_api: 'unavailable',
      error: message,
    });
  }
});

/**
 * POST /api/optimize
 * 运行排班优化
 */
app.post('/api/optimize', async (req: any, res: any) => {
  try {
    const optimizeRequest = validateOptimizeRequest(req.body);

    const pythonResponse = await proxyToPython<OptimizeResponse>(
      'post',
      '/optimize',
      {
        departments: optimizeRequest.departments,
        nurses: optimizeRequest.nurses,
        days: optimizeRequest.days,
        pop_size: optimizeRequest.pop_size,
        n_generations: optimizeRequest.n_generations,
        use_mock_data: optimizeRequest.use_mock_data,
      }
    );

    res.json(pythonResponse);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[/api/optimize] 错误: ${message}`);
    res.status(500).json({
      success: false,
      solutions: [],
      metadata: {},
      satisfaction_report: null,
      elapsed_seconds: 0,
      message,
    });
  }
});

/**
 * GET /api/solutions
 * 获取帕累托前沿解列表
 */
app.get('/api/solutions', async (_req: any, res: any) => {
  try {
    const solutionsResponse = await proxyToPython<SolutionsResponse>(
      'get',
      '/solutions'
    );
    res.json(solutionsResponse);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[/api/solutions] 错误: ${message}`);

    if (message.includes('没有可用的优化结果')) {
      res.status(404).json({
        solutions: [],
        total: 0,
        message,
      });
    } else {
      res.status(500).json({
        solutions: [],
        total: 0,
        message,
      });
    }
  }
});

/**
 * GET /api/solutions/:solutionId
 * 获取指定解的详细信息
 */
app.get('/api/solutions/:solutionId', async (req: any, res: any) => {
  try {
    const { solutionId } = req.params;
    const solution = await proxyToPython<ParetoSolution>(
      'get',
      `/solutions/${solutionId}`
    );
    res.json(solution);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[/api/solutions/:id] 错误: ${message}`);
    res.status(404).json({ message });
  }
});

/**
 * POST /api/satisfaction
 * 生成满意度报告
 */
app.post('/api/satisfaction', async (req: any, res: any) => {
  try {
    const body = req.body as {
      departments: Department[];
      nurses: Nurse[];
      solutions: ParetoSolution[];
      selected_solution_id?: string;
    };

    if (!body.departments || !body.nurses || !body.solutions) {
      throw new Error('请求体缺少必要字段: departments, nurses, solutions');
    }

    const report = await proxyToPython<SatisfactionReport>(
      'post',
      '/satisfaction',
      {
        departments: body.departments,
        nurses: body.nurses,
        solutions: body.solutions,
        selected_solution_id: body.selected_solution_id,
      }
    );

    res.json(report);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[/api/satisfaction] 错误: ${message}`);
    res.status(500).json({ message });
  }
});

/**
 * GET /api/departments
 * 获取科室列表
 */
app.get('/api/departments', async (_req: any, res: any) => {
  try {
    const response = await proxyToPython<{ departments: Department[]; total: number }>(
      'get',
      '/departments'
    );
    res.json(response);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[/api/departments] 错误: ${message}`);
    res.status(500).json({ departments: [], total: 0, message });
  }
});

/**
 * GET /api/nurses
 * 获取护士列表
 */
app.get('/api/nurses', async (_req: any, res: any) => {
  try {
    const response = await proxyToPython<{ nurses: Nurse[]; total: number }>(
      'get',
      '/nurses'
    );
    res.json(response);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[/api/nurses] 错误: ${message}`);
    res.status(500).json({ nurses: [], total: 0, message });
  }
});

// ==================== 静态文件服务 ====================

// 提供 public 目录下的静态文件
app.use(express.static('public'));

// ==================== 错误处理 ====================

// 404 处理
app.use((_req: any, res: any) => {
  res.status(404).json({ message: '接口不存在' });
});

// 全局错误处理
app.use((err: Error, _req: any, res: any, _next: any) => {
  console.error(`[Server Error] ${err.message}`);
  res.status(500).json({ message: err.message || '服务器内部错误' });
});

// ==================== 启动服务器 ====================

function startServer(port: number): void {
  app.listen(port, () => {
    console.log('========================================');
    console.log('  夜班排班优化 Web 服务已启动');
    console.log(`  本地地址: http://localhost:${port}`);
    console.log(`  Python API: ${PYTHON_API_URL}`);
    console.log('========================================');
    console.log('可用接口:');
    console.log(`  GET  /api/health        - 健康检查`);
    console.log(`  POST /api/optimize      - 运行优化`);
    console.log(`  GET  /api/solutions     - 获取帕累托解`);
    console.log(`  GET  /api/solutions/:id - 获取指定解`);
    console.log(`  POST /api/satisfaction  - 满意度报告`);
    console.log(`  GET  /api/departments   - 科室列表`);
    console.log(`  GET  /api/nurses        - 护士列表`);
    console.log('========================================');
  });
}

// 启动服务器
startServer(PORT);

// 导出 app 用于测试
export { app };
