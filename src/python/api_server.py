"""
FastAPI API Server
提供排班优化服务的 HTTP API 接口
"""

import logging
import time
from datetime import datetime
from typing import List, Optional, Dict, Any

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from models import Nurse, Department, ParetoSolution, SatisfactionReport
from optimizer import run_optimization
from satisfaction import generate_satisfaction_report
from data_loader import (
    load_departments,
    load_nurses,
    generate_mock_schedule_data,
    save_schedule_result,
)
from constraints import ConstraintEngine

logger = logging.getLogger(__name__)

# ==================== 指标追踪 ====================

class MetricsTracker:
    """追踪 API 使用指标"""

    def __init__(self):
        self.optimization_count: int = 0
        self.total_solve_time: float = 0.0
        self.start_time: datetime = datetime.now()

    def record_optimization(self, elapsed_seconds: float):
        """记录一次优化"""
        self.optimization_count += 1
        self.total_solve_time += elapsed_seconds

    @property
    def average_solve_time(self) -> float:
        """平均求解时间"""
        if self.optimization_count == 0:
            return 0.0
        return self.total_solve_time / self.optimization_count

    @property
    def uptime_seconds(self) -> float:
        """服务运行时间（秒）"""
        return (datetime.now() - self.start_time).total_seconds()

    def to_dict(self) -> Dict[str, Any]:
        """转换为字典"""
        return {
            "optimization_count": self.optimization_count,
            "total_solve_time_seconds": round(self.total_solve_time, 3),
            "average_solve_time_seconds": round(self.average_solve_time, 3),
            "uptime_seconds": round(self.uptime_seconds, 1),
        }


# 全局指标追踪器
metrics_tracker = MetricsTracker()

# ==================== Pydantic 请求/响应模型 ====================

class OptimizeRequest(BaseModel):
    """优化请求模型"""
    departments: List[Department]
    nurses: List[Nurse]
    days: int = Field(default=7, ge=1, le=31, description="排班天数")
    pop_size: int = Field(default=100, ge=10, le=500, description="种群大小")
    n_generations: int = Field(default=50, ge=10, le=200, description="迭代代数")
    use_mock_data: bool = Field(default=False, description="是否使用模拟数据")

    class Config:
        arbitrary_types_allowed = True


class OptimizeResponse(BaseModel):
    """优化响应模型"""
    success: bool
    solutions: List[ParetoSolution]
    metadata: Dict[str, Any]
    satisfaction_report: Optional[SatisfactionReport] = None
    elapsed_seconds: float


class SolutionsResponse(BaseModel):
    """获取解列表响应"""
    solutions: List[ParetoSolution]
    total: int


class HealthResponse(BaseModel):
    """健康检查响应"""
    status: str
    timestamp: str
    version: str = "1.0.0"


class SatisfactionRequest(BaseModel):
    """满意度报告请求"""
    departments: List[Department]
    nurses: List[Nurse]
    solutions: List[ParetoSolution]
    selected_solution_id: Optional[str] = None

    class Config:
        arbitrary_types_allowed = True


class MetricsResponse(BaseModel):
    """指标响应"""
    optimization_count: int
    total_solve_time_seconds: float
    average_solve_time_seconds: float
    uptime_seconds: float


# ==================== FastAPI 应用 ====================

app = FastAPI(
    title="夜班排班优化 API",
    description="护士夜班多目标博弈排程优化系统的 HTTP API",
    version="1.0.0",
)

# 配置 CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ==================== 请求日志中间件 ====================

@app.middleware("http")
async def log_requests(request: Request, call_next):
    """
    请求日志中间件：记录所有请求的方法、路径、状态码和耗时
    对于耗时超过5秒的请求输出警告
    """
    start_time = time.time()

    # 处理请求
    response = await call_next(request)

    # 计算耗时
    elapsed = time.time() - start_time
    elapsed_ms = elapsed * 1000

    # 获取响应状态码
    status_code = response.status_code

    # 构建日志消息
    log_data = {
        "method": request.method,
        "path": request.url.path,
        "status": status_code,
        "elapsed_ms": round(elapsed_ms, 2),
    }

    # 慢查询警告（超过5秒）
    if elapsed > 5.0:
        logger.warning(f"慢查询警告: {request.method} {request.url.path} 耗时 {elapsed_ms:.0f}ms", extra=log_data)
    else:
        logger.info(f"{request.method} {request.url.path} {status_code} {elapsed_ms:.0f}ms", extra=log_data)

    return response

# 存储最近一次优化结果（内存缓存）
_optimization_cache: Dict[str, Any] = {}


@app.get("/health", response_model=HealthResponse)
async def health_check():
    """健康检查接口"""
    return HealthResponse(
        status="healthy",
        timestamp=datetime.now().isoformat(),
    )


@app.get("/metrics", response_model=MetricsResponse)
async def get_metrics():
    """
    获取 API 使用指标

    返回优化次数、总求解时间、平均求解时间和服务运行时间
    """
    return MetricsResponse(**metrics_tracker.to_dict())


@app.post("/optimize", response_model=OptimizeResponse)
async def optimize(request: OptimizeRequest):
    """
    运行排班优化

    使用 NSGA-II 多目标优化算法求解帕累托最优解
    """
    start_time = datetime.now()

    try:
        # 准备数据
        if request.use_mock_data:
            departments, nurses, _ = generate_mock_schedule_data(
                num_nurses=20,
                num_days=request.days,
            )
        else:
            departments = request.departments
            nurses = request.nurses

        # 初始化约束引擎
        constraint_engine = ConstraintEngine()

        # 运行优化
        logger.info(
            f"开始优化: {len(departments)} 科室, {len(nurses)} 护士, "
            f"{request.days} 天, pop={request.pop_size}, gen={request.n_generations}"
        )

        solutions = run_optimization(
            nurses=nurses,
            departments=departments,
            days=request.days,
            pop_size=request.pop_size,
            n_generations=request.n_generations,
            constraint_engine=constraint_engine,
        )

        # 生成满意度报告
        satisfaction_report = generate_satisfaction_report(
            departments=departments,
            nurses=nurses,
            solutions=solutions,
        )

        elapsed = (datetime.now() - start_time).total_seconds()

        # 记录指标
        metrics_tracker.record_optimization(elapsed)

        # 缓存结果
        _optimization_cache["solutions"] = solutions
        _optimization_cache["departments"] = departments
        _optimization_cache["nurses"] = nurses
        _optimization_cache["satisfaction_report"] = satisfaction_report

        logger.info(f"优化完成: {len(solutions)} 个解, 耗时 {elapsed:.2f}s")

        return OptimizeResponse(
            success=True,
            solutions=solutions,
            metadata={
                "n_departments": len(departments),
                "n_nurses": len(nurses),
                "days": request.days,
                "pop_size": request.pop_size,
                "n_generations": request.n_generations,
                "n_solutions": len(solutions),
            },
            satisfaction_report=satisfaction_report,
            elapsed_seconds=elapsed,
        )

    except Exception as e:
        logger.error(f"优化失败: {str(e)}", exc_info=True)
        raise HTTPException(status_code=500, detail=f"优化失败: {str(e)}")


@app.get("/solutions", response_model=SolutionsResponse)
async def get_solutions():
    """
    获取帕累托前沿解列表

    返回最近一次优化的所有帕累托最优解
    """
    solutions = _optimization_cache.get("solutions", [])

    if not solutions:
        raise HTTPException(
            status_code=404,
            detail="没有可用的优化结果，请先调用 /optimize 接口"
        )

    return SolutionsResponse(
        solutions=solutions,
        total=len(solutions),
    )


@app.get("/solutions/{solution_id}")
async def get_solution(solution_id: str):
    """
    获取指定解的详细信息
    """
    solutions = _optimization_cache.get("solutions", [])

    for sol in solutions:
        if sol.solution_id == solution_id:
            return sol

    raise HTTPException(status_code=404, detail=f"解 {solution_id} 不存在")


@app.post("/satisfaction", response_model=SatisfactionReport)
async def get_satisfaction_report(request: SatisfactionRequest):
    """
    生成满意度报告

    根据优化结果计算各科室和护士的满意度评分
    """
    try:
        selected_solution = None
        if request.selected_solution_id:
            for sol in request.solutions:
                if sol.solution_id == request.selected_solution_id:
                    selected_solution = sol
                    break

        report = generate_satisfaction_report(
            departments=request.departments,
            nurses=request.nurses,
            solutions=request.solutions,
            selected_solution=selected_solution,
        )

        return report

    except Exception as e:
        logger.error(f"生成满意度报告失败: {str(e)}", exc_info=True)
        raise HTTPException(status_code=500, detail=f"生成满意度报告失败: {str(e)}")


@app.get("/departments")
async def list_departments():
    """获取科室列表"""
    departments = load_departments()
    return {"departments": [d.to_dict() for d in departments], "total": len(departments)}


@app.get("/nurses")
async def list_nurses():
    """获取护士列表"""
    nurses = load_nurses()
    return {"nurses": [n.to_dict() for n in nurses], "total": len(nurses)}


# ==================== 启动服务器 ====================

def run_server(host: str = "0.0.0.0", port: int = 8000):
    """启动 API 服务器"""
    import uvicorn
    uvicorn.run(app, host=host, port=port, log_level="info")


if __name__ == "__main__":
    from logging_config import setup_logging
    setup_logging()
    logger.info("启动夜班排班优化 API 服务器...")
    run_server()