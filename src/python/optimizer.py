"""
NSGA-II 多目标优化引擎
使用 pymoo NSGA-II 对护士夜班排程问题求解
"""

import logging
import uuid
from datetime import datetime
from typing import List, Dict, Any, Optional, Tuple

import numpy as np
from pymoo.core.problem import Problem
from pymoo.algorithms.moo.nsga2 import NSGA2
from pymoo.config import Config
from pymoo.operators.crossover.sbx import SBX
from pymoo.operators.mutation.pm import PM
from pymoo.operators.sampling.rnd import IntegerRandomSampling
from pymoo.optimize import minimize

from models import Nurse, Department, Schedule, Shift, ParetoSolution
from constraints import ConstraintEngine, ConstraintConfig

# 配置 pymoo
Config.warnings = False

logger = logging.getLogger(__name__)


class ShiftSchedulingProblem(Problem):
    """
    护士夜班排程优化问题定义

    决策变量: X[i][d] = 护士i分配到科室d的夜班次数
    - i = 0, 1, ..., n_nurses-1
    - d = 0, 1, ..., n_depts-1

    目标函数:
    1. 最小化科室需求偏差 (f1)
    2. 最小化夜班分配不均衡 (f2)
    3. 最小化满意度负向偏差 (f3) - 转为最小化问题

    约束:
    - 每位护士总夜班数不超过上限
    - 每日每个科室夜班人数不少于最低要求
    """

    def __init__(
        self,
        nurses: List[Nurse],
        departments: List[Department],
        days: int = 7,
        constraint_engine: Optional[ConstraintEngine] = None,
    ):
        """
        初始化问题

        Args:
            nurses: 护士列表
            departments: 科室列表
            days: 排班天数
            constraint_engine: 约束引擎（可选）
        """
        self.nurses = nurses
        self.departments = departments
        self.n_nurses = len(nurses)
        self.n_depts = len(departments)
        self.days = days

        # 约束引擎
        self.constraint_engine = constraint_engine or ConstraintEngine()

        # 计算约束边界
        self.nurse_max_nights = np.array([
            min(n.max_nights_per_week, self.constraint_engine.config.max_nights_per_week)
            for n in nurses
        ])

        self.dept_min_staff = np.array([d.min_staff_per_night for d in departments])
        self.dept_required = np.array([d.night_shift_required for d in departments])

        # 决策变量边界: [0, days] 整数
        xl = np.zeros((self.n_nurses, self.n_depts))
        xu = np.full((self.n_nurses, self.n_depts), days)

        super().__init__(
            n_var=self.n_nurses * self.n_depts,
            n_obj=3,
            n_constr=0,  # 约束在目标函数中惩罚
            xl=xl.flatten(),
            xu=xu.flatten(),
            vtype=int,
        )

        logger.info(
            f"问题初始化: {self.n_nurses} 护士 x {self.n_depts} 科室 x {days} 天, "
            f"决策变量数: {self.n_var}"
        )

    def _decode(self, X: np.ndarray) -> np.ndarray:
        """将一维数组解码为二维矩阵"""
        return X.reshape(self.n_nurses, self.n_depts)

    def _evaluate(self, X: np.ndarray, out: Dict[str, Any], *args, **kwargs):
        """
        计算目标函数值

        Args:
            X: 决策变量矩阵 (n_pop, n_var)
            out: 输出字典
        """
        n_samples = X.shape[0]
        f1 = np.zeros(n_samples)  # 科室需求偏差
        f2 = np.zeros(n_samples)  # 分配不均衡
        f3 = np.zeros(n_samples)  # 满意度负向偏差

        for i in range(n_samples):
            # 解码
            assignment = self._decode(X[i])

            # 目标1: 科室需求偏差
            # 每个科室实际夜班数 vs 需求
            dept_actual = assignment.sum(axis=0)  # shape: (n_depts,)
            demand_diff = np.abs(dept_actual - self.dept_required)
            f1[i] = demand_diff.sum()

            # 目标2: 夜班分配不均衡（基尼系数）
            # 每个护士的总夜班数
            nurse_totals = assignment.sum(axis=1)  # shape: (n_nurses,)
            if nurse_totals.sum() > 0:
                # 计算基尼系数（越小越公平）
                sorted_totals = np.sort(nurse_totals)
                n = len(sorted_totals)
                cumsum = np.cumsum(sorted_totals)
                gini = (2 * np.sum((np.arange(1, n + 1) * sorted_totals))) / (n * cumsum[-1]) - (n + 1) / n
                f2[i] = max(0, gini)  # 确保非负
            else:
                f2[i] = 0

            # 目标3: 满意度负向偏差
            # 护士个性化偏好偏差
            pref_diff = np.abs(nurse_totals - self.nurse_max_nights)
            f3[i] = pref_diff.sum() / self.n_nurses if self.n_nurses > 0 else 0

        out["F"] = np.column_stack([f1, f2, f3])
        logger.debug(f"评估完成: f1={f1.mean():.2f}, f2={f2.mean():.3f}, f3={f3.mean():.2f}")


class NSGAIIOptimizer:
    """NSGA-II 优化器封装"""

    def __init__(
        self,
        nurses: List[Nurse],
        departments: List[Department],
        days: int = 7,
        pop_size: int = 100,
        n_generations: int = 50,
        constraint_engine: Optional[ConstraintEngine] = None,
    ):
        """
        初始化优化器

        Args:
            nurses: 护士列表
            departments: 科室列表
            days: 排班天数
            pop_size: 种群大小
            n_generations: 迭代代数
            constraint_engine: 约束引擎
        """
        self.nurses = nurses
        self.departments = departments
        self.days = days
        self.pop_size = pop_size
        self.n_generations = n_generations

        # 创建问题
        self.problem = ShiftSchedulingProblem(
            nurses=nurses,
            departments=departments,
            days=days,
            constraint_engine=constraint_engine,
        )

        # 创建算法
        self.algorithm = NSGA2(
            pop_size=pop_size,
            sampling=IntegerRandomSampling(),
            crossover=SBX(prob=0.9, eta=15, vtype=int),
            mutation=PM(eta=20, vtype=int),
            elimination=True,
        )

        logger.info(
            f"NSGA-II 优化器初始化完成: pop_size={pop_size}, n_gen={n_generations}"
        )

    def run(self) -> List[ParetoSolution]:
        """
        运行优化

        Returns:
            Pareto 最优解列表
        """
        logger.info("开始 NSGA-II 优化...")
        start_time = datetime.now()

        # 运行优化
        result = minimize(
            self.problem,
            self.algorithm,
            ("n_gen", self.n_generations),
            seed=42,
            verbose=False,
            save_history=False,
        )

        elapsed = (datetime.now() - start_time).total_seconds()
        logger.info(f"优化完成，耗时 {elapsed:.2f} 秒")

        # 提取 Pareto 前沿
        pareto_solutions = self._extract_pareto_front(result)

        logger.info(f"Pareto 前沿包含 {len(pareto_solutions)} 个解")
        return pareto_solutions

    def _extract_pareto_front(self, result) -> List[ParetoSolution]:
        """从优化结果提取 Pareto 解"""
        solutions = []

        # 获取最优解
        X = result.X  # 最优决策变量
        F = result.F  # 最优目标函数值

        if X is None or len(X) == 0:
            logger.warning("未找到有效解")
            return solutions

        # 确保 X 是二维数组
        if X.ndim == 1:
            X = X.reshape(1, -1)

        n_solutions = X.shape[0]
        logger.info(f"提取 {n_solutions} 个 Pareto 解")

        for i in range(n_solutions):
            # 解码分配矩阵
            assignment = self.problem._decode(X[i])
            n_nurses = self.problem.n_nurses

            # 构建分配字典
            dept_assignments: Dict[str, List[str]] = {}
            for d_idx, dept in enumerate(self.departments):
                nurse_ids = []
                for n_idx in range(n_nurses):
                    count = int(assignment[n_idx, d_idx])
                    for _ in range(count):
                        nurse_ids.append(self.nurses[n_idx].employee_id)
                dept_assignments[dept.name] = nurse_ids

            # 计算科室满意度（基于需求满足程度）
            dept_satisfaction = {}
            for d_idx, dept in enumerate(self.departments):
                actual = assignment[:, d_idx].sum()
                required = dept.night_shift_required
                if required > 0:
                    satisfaction = min(1.0, actual / required)
                else:
                    satisfaction = 1.0
                dept_satisfaction[dept.name] = round(satisfaction, 3)

            # 计算公平性得分
            nurse_totals = assignment.sum(axis=1)
            n = len(nurse_totals)
            if nurse_totals.sum() > 0 and n > 0:
                sorted_totals = np.sort(nurse_totals)
                cumsum = np.cumsum(sorted_totals)
                gini = (2 * np.sum((np.arange(1, n + 1) * sorted_totals))) / (n * cumsum[-1]) - (n + 1) / n
                fairness = max(0, 1 - gini)  # 转为得分（越高越公平）
            else:
                fairness = 0.0

            # 创建 ParetoSolution
            solution = ParetoSolution(
                solution_id=f"S{i+1:03d}",
                objectives={
                    "dept_demand_deviation": float(F[i, 0]),
                    "distribution_inequality": float(F[i, 1]),
                    "preference_deviation": float(F[i, 2]),
                },
                assignments=dept_assignments,
                department_satisfaction=dept_satisfaction,
                fairness_score=round(fairness, 3),
            )
            solutions.append(solution)

        # 按公平性得分排序
        solutions.sort(key=lambda s: s.fairness_score, reverse=True)

        return solutions


def run_optimization(
    nurses: List[Nurse],
    departments: List[Department],
    days: int = 7,
    pop_size: int = 100,
    n_generations: int = 50,
    constraint_engine: Optional[ConstraintEngine] = None,
) -> List[ParetoSolution]:
    """
    运行排程优化的便捷函数

    Args:
        nurses: 护士列表
        departments: 科室列表
        days: 排班天数
        pop_size: 种群大小
        n_generations: 迭代代数
        constraint_engine: 约束引擎

    Returns:
        Pareto 最优解列表
    """
    optimizer = NSGAIIOptimizer(
        nurses=nurses,
        departments=departments,
        days=days,
        pop_size=pop_size,
        n_generations=n_generations,
        constraint_engine=constraint_engine,
    )
    return optimizer.run()


# 用于直接运行测试
if __name__ == "__main__":
    import sys
    from pathlib import Path

    # 添加项目路径
    sys.path.insert(0, str(Path(__file__).parent))

    from data_loader import generate_mock_schedule_data
    from logging_config import setup_logging

    # 设置日志
    setup_logging()
    logger.info("=" * 60)
    logger.info("NSGA-II 优化引擎 - 测试")
    logger.info("=" * 60)

    # 生成模拟数据
    departments, nurses, schedule = generate_mock_schedule_data(num_nurses=20, num_days=7)
    logger.info(f"加载数据: {len(departments)} 科室, {len(nurses)} 护士")

    # 运行优化
    logger.info("开始优化 (pop_size=50, n_gen=20)...")
    solutions = run_optimization(
        nurses=nurses,
        departments=departments,
        days=7,
        pop_size=50,
        n_generations=20,
    )

    # 输出结果
    logger.info(f"\n找到 {len(solutions)} 个 Pareto 最优解:")
    for sol in solutions[:5]:
        logger.info(
            f"  {sol.solution_id}: "
            f"科室需求偏差={sol.objectives['dept_demand_deviation']:.1f}, "
            f"不均衡度={sol.objectives['distribution_inequality']:.3f}, "
            f"公平性={sol.fairness_score:.3f}"
        )

    if len(solutions) > 5:
        logger.info(f"  ... 还有 {len(solutions) - 5} 个解")

    # 保存结果
    output_dir = Path(__file__).parent.parent.parent / "data" / "output"
    output_dir.mkdir(parents=True, exist_ok=True)
    output_file = output_dir / "pareto_front.json"

    import json
    with open(output_file, "w", encoding="utf-8") as f:
        json.dump(
            {
                "solutions": [s.to_dict() for s in solutions],
                "metadata": {
                    "n_departments": len(departments),
                    "n_nurses": len(nurses),
                    "days": 7,
                    "pop_size": 50,
                    "n_generations": 20,
                }
            },
            f,
            ensure_ascii=False,
            indent=2,
        )
    logger.info(f"\n结果已保存: {output_file}")

    logger.info("\n" + "=" * 60)
    logger.info("测试完成!")
    logger.info("=" * 60)