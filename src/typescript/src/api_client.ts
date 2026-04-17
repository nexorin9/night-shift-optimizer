/**
 * Python FastAPI HTTP 客户端
 * 封装对排班优化 API 的调用
 */

import axios, { AxiosInstance, AxiosError } from 'axios';
import axiosRetry from 'axios-retry';
import type {
  Nurse,
  Department,
  ParetoSolution,
  OptimizeResponse,
  SolutionsResponse,
  HealthResponse,
  MetricsResponse,
  SatisfactionReport,
} from './types';

// ==================== 配置 ====================

const DEFAULT_API_BASE_URL = process.env.NIGHT_SHIFT_API_URL || 'http://localhost:8000';
const DEFAULT_TIMEOUT_MS = 60000; // 60 秒超时（优化可能较慢）
const MAX_RETRIES = 3;
const RETRY_DELAY_MS = 1000;

// ==================== API 客户端类 ====================

export class ApiClient {
  private client: AxiosInstance;
  private baseUrl: string;

  constructor(baseUrl: string = DEFAULT_API_BASE_URL) {
    this.baseUrl = baseUrl;
    this.client = axios.create({
      baseURL: baseUrl,
      timeout: DEFAULT_TIMEOUT_MS,
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      },
    });

    // 配置 axios-retry 自动重试
    axiosRetry(this.client, {
      retries: MAX_RETRIES,
      retryDelay: (retryCount) => retryCount * RETRY_DELAY_MS,
      retryCondition: (error) => {
        // 网络错误、超时、5xx 错误可重试
        if (!error.response || error.code === 'ECONNABORTED' || error.code === 'ERR_NETWORK') {
          return true;
        }
        const status = error.response?.status;
        return status !== undefined && status >= 500;
      },
      onRetry: (retryCount, error) => {
        // 可以在此处添加日志
        console.log(`[API] 请求失败，${retryCount}/${MAX_RETRIES} 次重试...`);
      },
    });

    // 请求拦截器：添加错误处理
    this.client.interceptors.response.use(
      (response) => response,
      this.handleError.bind(this)
    );
  }

  /**
   * 错误处理拦截器
   */
  private async handleError(error: AxiosError): Promise<never> {
    if (axios.isAxiosError(error)) {
      const message = error.response?.data
        ? JSON.stringify(error.response.data)
        : error.message;
      throw new Error(`API 请求失败: ${message}`);
    }
    throw error;
  }

  /**
   * 带重试的请求
   */
  private async withRetry<T>(
    fn: () => Promise<T>,
    retries: number = MAX_RETRIES
  ): Promise<T> {
    let lastError: Error | null = null;

    for (let i = 0; i <= retries; i++) {
      try {
        return await fn();
      } catch (error) {
        lastError = error instanceof Error ? error : new Error(String(error));

        // 如果还有重试次数，等待后重试
        if (i < retries && this.isRetryableError(error)) {
          await this.delay(RETRY_DELAY_MS * (i + 1));
          continue;
        }
      }
    }

    throw lastError || new Error('请求失败');
  }

  /**
   * 判断错误是否可重试
   */
  private isRetryableError(error: unknown): boolean {
    if (axios.isAxiosError(error)) {
      // 网络错误、超时、5xx 错误可重试
      if (!error.response || error.code === 'ECONNABORTED' || error.code === 'ERR_NETWORK') {
        return true;
      }
      const status = error.response?.status;
      return status !== undefined && status >= 500;
    }
    return false;
  }

  /**
   * 延迟函数
   */
  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  /**
   * 健康检查
   */
  async healthCheck(): Promise<boolean> {
    try {
      const response = await this.withRetry(() =>
        this.client.get<HealthResponse>('/health')
      );
      return response.data.status === 'healthy';
    } catch {
      return false;
    }
  }

  /**
   * 获取 API 版本信息
   */
  async getVersion(): Promise<string> {
    const response = await this.client.get<HealthResponse>('/health');
    return response.data.version;
  }

  /**
   * 获取 API 使用指标
   */
  async getMetrics(): Promise<MetricsResponse> {
    const response = await this.withRetry(() =>
      this.client.get<MetricsResponse>('/metrics')
    );
    return response.data;
  }

  /**
   * 监控 API 健康状态
   * 返回包含状态和指标的完整信息
   */
  async monitorHealth(): Promise<{
    healthy: boolean;
    metrics: MetricsResponse | null;
    error?: string;
  }> {
    try {
      const [healthResponse, metrics] = await Promise.all([
        this.withRetry(() => this.client.get<HealthResponse>('/health')),
        this.getMetrics(),
      ]);
      return {
        healthy: healthResponse.data.status === 'healthy',
        metrics,
      };
    } catch (error) {
      return {
        healthy: false,
        metrics: null,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  /**
   * 运行排班优化
   */
  async optimize(
    departments: Department[],
    nurses: Nurse[],
    options: {
      days?: number;
      popSize?: number;
      nGenerations?: number;
      useMockData?: boolean;
    } = {}
  ): Promise<{
    solutions: ParetoSolution[];
    satisfactionReport: SatisfactionReport | null;
    elapsedSeconds: number;
  }> {
    const {
      days = 7,
      popSize = 100,
      nGenerations = 50,
      useMockData = false,
    } = options;

    const response = await this.withRetry(() =>
      this.client.post<OptimizeResponse>('/optimize', {
        departments,
        nurses,
        days,
        pop_size: popSize,
        n_generations: nGenerations,
        use_mock_data: useMockData,
      })
    );

    return {
      solutions: response.data.solutions,
      satisfactionReport: response.data.satisfaction_report || null,
      elapsedSeconds: response.data.elapsed_seconds,
    };
  }

  /**
   * 获取帕累托前沿解列表
   */
  async getSolutions(): Promise<ParetoSolution[]> {
    const response = await this.withRetry(() =>
      this.client.get<SolutionsResponse>('/solutions')
    );
    return response.data.solutions;
  }

  /**
   * 获取指定解的详细信息
   */
  async getSolution(solutionId: string): Promise<ParetoSolution> {
    const response = await this.client.get<ParetoSolution>(
      `/solutions/${solutionId}`
    );
    return response.data;
  }

  /**
   * 获取科室列表
   */
  async getDepartments(): Promise<Department[]> {
    const response = await this.client.get<{
      departments: Department[];
      total: number;
    }>('/departments');
    return response.data.departments;
  }

  /**
   * 获取护士列表
   */
  async getNurses(): Promise<Nurse[]> {
    const response = await this.client.get<{
      nurses: Nurse[];
      total: number;
    }>('/nurses');
    return response.data.nurses;
  }

  /**
   * 获取 API 基础 URL
   */
  getBaseUrl(): string {
    return this.baseUrl;
  }

  /**
   * 更新 API 基础 URL
   */
  setBaseUrl(url: string): void {
    this.baseUrl = url;
    this.client.defaults.baseURL = url;
  }
}

// ==================== 工厂函数 ====================

let defaultClient: ApiClient | null = null;

/**
 * 获取默认 API 客户端（单例）
 */
export function getDefaultClient(): ApiClient {
  if (!defaultClient) {
    defaultClient = new ApiClient();
  }
  return defaultClient;
}

/**
 * 创建新的 API 客户端
 */
export function createApiClient(baseUrl?: string): ApiClient {
  return new ApiClient(baseUrl);
}

// ==================== 便捷函数 ====================

/**
 * 健康检查（便捷函数）
 */
export async function healthCheck(
  baseUrl?: string
): Promise<boolean> {
  const client = baseUrl ? createApiClient(baseUrl) : getDefaultClient();
  return client.healthCheck();
}

/**
 * 运行优化（便捷函数）
 */
export async function optimize(
  departments: Department[],
  nurses: Nurse[],
  options?: {
    days?: number;
    popSize?: number;
    nGenerations?: number;
    useMockData?: boolean;
  }
): Promise<{
  solutions: ParetoSolution[];
  satisfactionReport: SatisfactionReport | null;
  elapsedSeconds: number;
}> {
  const client = getDefaultClient();
  return client.optimize(departments, nurses, options);
}

/**
 * 获取解列表（便捷函数）
 */
export async function getSolutions(): Promise<ParetoSolution[]> {
  const client = getDefaultClient();
  return client.getSolutions();
}

/**
 * 获取 API 指标（便捷函数）
 */
export async function getMetrics(): Promise<MetricsResponse> {
  const client = getDefaultClient();
  return client.getMetrics();
}

/**
 * 监控 API 健康状态（便捷函数）
 */
export async function monitorHealth(): Promise<{
  healthy: boolean;
  metrics: MetricsResponse | null;
  error?: string;
}> {
  const client = getDefaultClient();
  return client.monitorHealth();
}
