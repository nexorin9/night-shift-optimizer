/**
 * 排班系统核心数据类型定义
 * 与 Python 端 models.py 对应
 */

// ==================== 核心数据模型 ====================

/**
 * 护士数据模型
 */
export interface Nurse {
  employee_id: string;       // 工号
  name: string;              // 姓名
  department: string;        // 科室
  skills: string[];          // 技能列表
  max_nights_per_week: number; // 每周最多夜班数
}

/**
 * 科室数据模型
 */
export interface Department {
  name: string;                    // 科室名
  night_shift_required: number;     // 夜班需求数
  min_staff_per_night: number;     // 每夜最低人数
}

/**
 * 夜班班次数据模型
 */
export interface Shift {
  shift_date: string;       // 日期 (YYYY-MM-DD)
  department: string;        // 科室
  assigned_nurses: string[]; // 已分配护士工号列表
}

/**
 * 排程结果数据模型
 * 包含完整分配矩阵和元数据
 */
export interface Schedule {
  schedule_id: string;                      // 排程唯一标识
  start_date: string;                        // 开始日期
  end_date: string;                          // 结束日期
  shifts: Shift[];                           // 班次列表
  nurse_assignments: Record<string, string[]>;  // 护士 -> 班次映射
  department_assignments: Record<string, string[]>;  // 科室 -> 护士映射
  created_at: string;                        // 创建时间
}

// ==================== 优化结果模型 ====================

/**
 * 帕累托最优解
 * 用于 NSGA-II 优化结果
 */
export interface ParetoSolution {
  solution_id: string;                                    // 解ID
  objectives: Record<string, number>;                       // 目标函数值
  assignments: Record<string, string[]>;                   // 分配方案 (科室 -> 护士列表)
  department_satisfaction: Record<string, number>;         // 科室满意度
  fairness_score: number;                                  // 公平性得分
}

/**
 * 满意度报告
 * 包含所有科室和护士的满意度评分
 */
export interface SatisfactionReport {
  report_id: string;                            // 报告ID
  generated_at: string;                          // 生成时间
  department_scores: Record<string, number>;     // 科室满意度评分
  nurse_scores: Record<string, number>;          // 护士满意度评分
  fairness_index: number;                        // 公平性指数
  overall_score: number;                         // 综合评分
}

// ==================== API 请求/响应模型 ====================

/**
 * 优化请求参数
 */
export interface OptimizeRequest {
  departments: Department[];
  nurses: Nurse[];
  start_date: string;
  end_date: string;
  config?: OptimizeConfig;
}

/**
 * 优化配置参数
 */
export interface OptimizeConfig {
  population_size?: number;   // 种群大小 (默认 100)
  generations?: number;        // 迭代代数 (默认 50)
  constraints?: ConstraintConfig;
}

/**
 * 约束配置
 */
export interface ConstraintConfig {
  max_consecutive_nights?: number;  // 最多连续夜班数
  min_rest_hours?: number;          // 班次间最少休息时间
  required_skills?: string[];       // 夜班所需技能
  department_min_staff?: number;    // 科室最低人数
}

/**
 * 优化响应
 */
export interface OptimizeResponse {
  success: boolean;
  solutions: ParetoSolution[];
  metadata?: Record<string, unknown>;
  satisfaction_report?: SatisfactionReport | null;
  elapsed_seconds: number;
  message?: string;
}

/**
 * 解列表响应
 */
export interface SolutionsResponse {
  solutions: ParetoSolution[];
  total: number;
}

/**
 * 健康检查响应
 */
export interface HealthResponse {
  status: 'healthy' | 'error';
  timestamp?: string;
  version: string;
  uptime_seconds?: number;
}

/**
 * 指标响应
 */
export interface MetricsResponse {
  optimization_count: number;
  total_solve_time_seconds: number;
  average_solve_time_seconds: number;
  uptime_seconds: number;
}

// ==================== 工具函数 ====================

/**
 * 从 JSON 反序列化 Nurse
 */
export function nurseFromJson(data: unknown): Nurse {
  const d = data as Record<string, unknown>;
  return {
    employee_id: String(d.employee_id ?? ''),
    name: String(d.name ?? ''),
    department: String(d.department ?? ''),
    skills: Array.isArray(d.skills) ? d.skills.map(String) : [],
    max_nights_per_week: typeof d.max_nights_per_week === 'number' ? d.max_nights_per_week : 5,
  };
}

/**
 * 序列化为 JSON
 */
export function nurseToJson(nurse: Nurse): unknown {
  return { ...nurse };
}

/**
 * 从 JSON 反序列化 Department
 */
export function departmentFromJson(data: unknown): Department {
  const d = data as Record<string, unknown>;
  return {
    name: String(d.name ?? ''),
    night_shift_required: typeof d.night_shift_required === 'number' ? d.night_shift_required : 0,
    min_staff_per_night: typeof d.min_staff_per_night === 'number' ? d.min_staff_per_night : 2,
  };
}

/**
 * 从 JSON 反序列化 Shift
 */
export function shiftFromJson(data: unknown): Shift {
  const d = data as Record<string, unknown>;
  return {
    shift_date: String(d.shift_date ?? ''),
    department: String(d.department ?? ''),
    assigned_nurses: Array.isArray(d.assigned_nurses)
      ? d.assigned_nurses.map(String)
      : [],
  };
}

/**
 * 从 JSON 反序列化 Schedule
 */
export function scheduleFromJson(data: unknown): Schedule {
  const d = data as Record<string, unknown>;
  const nurseAssignments = (d.nurse_assignments as Record<string, unknown>) ?? {};
  const deptAssignments = (d.department_assignments as Record<string, unknown>) ?? {};

  // Helper to convert unknown[] to string[]
  const toStringArray = (arr: unknown): string[] => {
    if (Array.isArray(arr)) return arr.map(String);
    return [];
  };

  return {
    schedule_id: String(d.schedule_id ?? ''),
    start_date: String(d.start_date ?? ''),
    end_date: String(d.end_date ?? ''),
    shifts: Array.isArray(d.shifts) ? d.shifts.map(shiftFromJson) : [],
    nurse_assignments: Object.fromEntries(
      Object.entries(nurseAssignments).map(([k, v]) => [k, toStringArray(v)])
    ),
    department_assignments: Object.fromEntries(
      Object.entries(deptAssignments).map(([k, v]) => [k, toStringArray(v)])
    ),
    created_at: String(d.created_at ?? ''),
  };
}

/**
 * 从 JSON 反序列化 ParetoSolution
 */
export function paretoSolutionFromJson(data: unknown): ParetoSolution {
  const d = data as Record<string, unknown>;
  const assignments = (d.assignments as Record<string, unknown>) ?? {};

  // Helper to convert unknown[] to string[]
  const toStringArray = (arr: unknown): string[] => {
    if (Array.isArray(arr)) return arr.map(String);
    return [];
  };

  return {
    solution_id: String(d.solution_id ?? ''),
    objectives: (d.objectives as Record<string, number>) ?? {},
    assignments: Object.fromEntries(
      Object.entries(assignments).map(([k, v]) => [k, toStringArray(v)])
    ),
    department_satisfaction: (d.department_satisfaction as Record<string, number>) ?? {},
    fairness_score: typeof d.fairness_score === 'number' ? d.fairness_score : 0,
  };
}

/**
 * 从 JSON 反序列化 SatisfactionReport
 */
export function satisfactionReportFromJson(data: unknown): SatisfactionReport {
  const d = data as Record<string, unknown>;
  return {
    report_id: String(d.report_id ?? ''),
    generated_at: String(d.generated_at ?? ''),
    department_scores: (d.department_scores as Record<string, number>) ?? {},
    nurse_scores: (d.nurse_scores as Record<string, number>) ?? {},
    fairness_index: typeof d.fairness_index === 'number' ? d.fairness_index : 0,
    overall_score: typeof d.overall_score === 'number' ? d.overall_score : 0,
  };
}

/**
 * 通用 JSON 解析（带类型安全）
 */
export function parseJson<T>(json: string, fallback: T): T {
  try {
    return JSON.parse(json) as T;
  } catch {
    return fallback;
  }
}
