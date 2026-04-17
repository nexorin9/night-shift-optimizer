"""
灵敏度分析工具
调整约束权重（科室需求优先级、公平性权重）重新运行优化，
分析各参数对结果的影响，输出参数敏感度报告
"""

import json
import logging
import uuid
from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path
from typing import List, Dict, Any, Optional, Tuple

import numpy as np

from models import Nurse, Department, ParetoSolution
from optimizer import run_optimization
from constraints import ConstraintEngine

logger = logging.getLogger(__name__)


@dataclass
class SensitivityConfig:
    """灵敏度分析配置"""
    # 权重网格范围
    dept_priority_range: Tuple[float, float, float] = (0.0, 1.0, 0.25)  # start, end, step
    fairness_weight_range: Tuple[float, float, float] = (0.0, 1.0, 0.25)
    preference_weight_range: Tuple[float, float, float] = (0.0, 1.0, 0.25)

    # 算法参数
    pop_size: int = 50
    n_generations: int = 20

    def get_grid_points(self) -> int:
        """计算网格点总数"""
        n1 = len(np.arange(*self.dept_priority_range))
        n2 = len(np.arange(*self.fairness_weight_range))
        n3 = len(np.arange(*self.preference_weight_range))
        return n1 * n2 * n3


@dataclass
class SensitivityResult:
    """单次灵敏度分析结果"""
    config_id: str
    weights: Dict[str, float]  # w_dept, w_fairness, w_preference
    objectives: Dict[str, float]  # avg_dept_deviation, avg_fairness, avg_preference
    fairness_score: float
    dept_satisfaction_spread: float  # 科室满意度标准差
    pareto_solution_count: int


@dataclass
class SensitivityReport:
    """完整灵敏度分析报告"""
    report_id: str = ""
    generated_at: str = ""
    config: Optional[Dict[str, Any]] = None
    results: List[Dict[str, Any]] = field(default_factory=list)
    summary: Dict[str, Any] = field(default_factory=dict)
    parameter_sensitivity: Dict[str, Any] = field(default_factory=dict)

    def to_dict(self) -> Dict[str, Any]:
        return {
            "report_id": self.report_id,
            "generated_at": self.generated_at,
            "config": self.config,
            "results": self.results,
            "summary": self.summary,
            "parameter_sensitivity": self.parameter_sensitivity,
        }


def run_weighted_optimization(
    nurses: List[Nurse],
    departments: List[Department],
    days: int,
    w_dept: float,
    w_fairness: float,
    w_preference: float,
    pop_size: int = 50,
    n_generations: int = 20,
) -> Tuple[List[ParetoSolution], Dict[str, float]]:
    """
    运行加权优化（支持自定义权重）

    目标函数变为加权组合：
    f_total = w_dept * f1 + w_fairness * f2 + w_preference * f3

    Args:
        nurses: 护士列表
        departments: 科室列表
        days: 排班天数
        w_dept: 科室需求权重
        w_fairness: 公平性权重
        w_preference: 偏好权重
        pop_size: 种群大小
        n_generations: 迭代代数

    Returns:
        (pareto_solutions, aggregated_objectives)
    """
    from pymoo.core.problem import Problem
    from pymoo.algorithms.moo.nsga2 import NSGA2
    from pymoo.config import Config
    from pymoo.operators.crossover.sbx import SBX
    from pymoo.operators.mutation.pm import PM
    from pymoo.operators.sampling.rnd import IntegerRandomSampling
    from pymoo.optimize import minimize

    Config.warnings = False

    n_nurses = len(nurses)
    n_depts = len(departments)

    # 计算约束边界
    nurse_max_nights = np.array([
        min(n.max_nights_per_week, 5) for n in nurses
    ])
    dept_min_staff = np.array([d.min_staff_per_night for d in departments])
    dept_required = np.array([d.night_shift_required for d in departments])

    class WeightedShiftProblem(Problem):
        def __init__(self):
            xl = np.zeros((n_nurses, n_depts))
            xu = np.full((n_nurses, n_depts), days)
            super().__init__(
                n_var=n_nurses * n_depts,
                n_obj=1,  # 单目标加权
                n_constr=0,
                xl=xl.flatten(),
                xu=xu.flatten(),
                vtype=int,
            )

        def _decode(self, X):
            return X.reshape(n_nurses, n_depts)

        def _evaluate(self, X, out, *args, **kwargs):
            n_samples = X.shape[0]
            f_total = np.zeros(n_samples)

            for i in range(n_samples):
                assignment = self._decode(X[i])

                # 原始目标
                dept_actual = assignment.sum(axis=0)
                f1 = np.abs(dept_actual - dept_required).sum()

                nurse_totals = assignment.sum(axis=1)
                if nurse_totals.sum() > 0:
                    sorted_totals = np.sort(nurse_totals)
                    n = len(sorted_totals)
                    cumsum = np.cumsum(sorted_totals)
                    gini = (2 * np.sum((np.arange(1, n + 1) * sorted_totals))) / (n * cumsum[-1]) - (n + 1) / n
                    f2 = max(0, gini)
                else:
                    f2 = 0.0

                pref_diff = np.abs(nurse_totals - nurse_max_nights)
                f3 = pref_diff.sum() / n_nurses if n_nurses > 0 else 0

                # 加权组合
                f_total[i] = w_dept * f1 + w_fairness * f2 + w_preference * f3

            out["F"] = f_total.reshape(-1, 1)

    problem = WeightedShiftProblem()

    algorithm = NSGA2(
        pop_size=pop_size,
        sampling=IntegerRandomSampling(),
        crossover=SBX(prob=0.9, eta=15, vtype=int),
        mutation=PM(eta=20, vtype=int),
        elimination=True,
    )

    result = minimize(
        problem,
        algorithm,
        ("n_gen", n_generations),
        seed=42,
        verbose=False,
        save_history=False,
    )

    # 提取结果
    solutions = []
    if result.X is not None and len(result.X) > 0:
        X = result.X if result.X.ndim > 1 else result.X.reshape(1, -1)

        for i in range(min(5, X.shape[0])):  # 取前5个解
            assignment = problem._decode(X[i])

            dept_assignments: Dict[str, List[str]] = {}
            for d_idx, dept in enumerate(departments):
                nurse_ids = []
                for n_idx in range(n_nurses):
                    count = int(assignment[n_idx, d_idx])
                    for _ in range(count):
                        nurse_ids.append(nurses[n_idx].employee_id)
                dept_assignments[dept.name] = nurse_ids

            # 计算科室满意度
            dept_satisfaction = {}
            for d_idx, dept in enumerate(departments):
                actual = assignment[:, d_idx].sum()
                required = dept.night_shift_required
                if required > 0:
                    satisfaction = min(1.0, actual / required)
                else:
                    satisfaction = 1.0
                dept_satisfaction[dept.name] = round(satisfaction, 3)

            # 计算公平性
            nurse_totals = assignment.sum(axis=1)
            n = len(nurse_totals)
            if nurse_totals.sum() > 0 and n > 0:
                sorted_totals = np.sort(nurse_totals)
                cumsum = np.cumsum(sorted_totals)
                gini = (2 * np.sum((np.arange(1, n + 1) * sorted_totals))) / (n * cumsum[-1]) - (n + 1) / n
                fairness = max(0, 1 - gini)
            else:
                fairness = 0.0

            solution = ParetoSolution(
                solution_id=f"S{i+1:03d}",
                objectives={
                    "dept_demand_deviation": float(np.abs(assignment.sum(axis=0) - dept_required).sum()),
                    "distribution_inequality": float(f2),
                    "preference_deviation": float(f3),
                },
                assignments=dept_assignments,
                department_satisfaction=dept_satisfaction,
                fairness_score=round(fairness, 3),
            )
            solutions.append(solution)

    # 计算聚合目标值
    if X is not None and len(X) > 0:
        all_assignments = [problem._decode(x) for x in (X if X.ndim > 1 else X.reshape(1, -1))]

        avg_f1 = np.mean([np.abs(a.sum(axis=0) - dept_required).sum() for a in all_assignments])
        avg_f2 = np.mean([_calc_gini(a.sum(axis=1)) for a in all_assignments])
        avg_f3 = np.mean([np.abs(a.sum(axis=1) - nurse_max_nights).sum() / n_nurses for a in all_assignments])
    else:
        avg_f1 = avg_f2 = avg_f3 = 0.0

    aggregated = {
        "avg_dept_deviation": float(avg_f1),
        "avg_fairness": float(avg_f2),
        "avg_preference": float(avg_f3),
    }

    return solutions, aggregated


def _calc_gini(nurse_totals: np.ndarray) -> float:
    """计算基尼系数"""
    if nurse_totals.sum() == 0:
        return 0.0
    sorted_totals = np.sort(nurse_totals)
    n = len(sorted_totals)
    cumsum = np.cumsum(sorted_totals)
    gini = (2 * np.sum((np.arange(1, n + 1) * sorted_totals))) / (n * cumsum[-1]) - (n + 1) / n
    return max(0.0, min(1.0, gini))


def run_sensitivity_analysis(
    nurses: List[Nurse],
    departments: List[Department],
    days: int = 7,
    config: Optional[SensitivityConfig] = None,
) -> SensitivityReport:
    """
    运行完整的灵敏度分析

    Args:
        nurses: 护士列表
        departments: 科室列表
        days: 排班天数
        config: 灵敏度配置

    Returns:
        SensitivityReport 报告
    """
    if config is None:
        config = SensitivityConfig()

    logger.info("=" * 60)
    logger.info("灵敏度分析 - 参数网格扫描")
    logger.info("=" * 60)
    logger.info(f"配置: pop_size={config.pop_size}, n_gen={config.n_generations}")
    logger.info(f"权重网格: 科室优先级={config.dept_priority_range}, "
               f"公平性={config.fairness_weight_range}, "
               f"偏好={config.preference_weight_range}")

    # 生成权重网格
    dept_weights = list(np.arange(*config.dept_priority_range))
    fairness_weights = list(np.arange(*config.fairness_weight_range))
    preference_weights = list(np.arange(*config.preference_weight_range))

    logger.info(f"网格点总数: {len(dept_weights)} x {len(fairness_weights)} x {len(preference_weights)} = "
               f"{len(dept_weights) * len(fairness_weights) * len(preference_weights)}")

    # 存储结果
    results: List[SensitivityResult] = []

    total_runs = len(dept_weights) * len(fairness_weights) * len(preference_weights)
    run_idx = 0

    for w_dept in dept_weights:
        for w_fairness in fairness_weights:
            for w_preference in preference_weights:
                run_idx += 1
                logger.info(f"[{run_idx}/{total_runs}] 运行优化: w_dept={w_dept:.2f}, "
                           f"w_fairness={w_fairness:.2f}, w_preference={w_preference:.2f}")

                # 归一化权重
                total_w = w_dept + w_fairness + w_preference
                if total_w > 0:
                    w_dept_norm = w_dept / total_w
                    w_fairness_norm = w_fairness / total_w
                    w_preference_norm = w_preference / total_w
                else:
                    w_dept_norm = w_fairness_norm = w_preference_norm = 0.0

                # 运行加权优化
                solutions, obj_values = run_weighted_optimization(
                    nurses=nurses,
                    departments=departments,
                    days=days,
                    w_dept=w_dept_norm,
                    w_fairness=w_fairness_norm,
                    w_preference=w_preference_norm,
                    pop_size=config.pop_size,
                    n_generations=config.n_generations,
                )

                # 计算科室满意度离散度
                if solutions:
                    all_sat = [s.department_satisfaction for s in solutions]
                    avg_sat_values = [np.mean(list(s.values())) for s in all_sat]
                    sat_spread = float(np.std(avg_sat_values)) if avg_sat_values else 0.0
                    fairness = float(np.mean([s.fairness_score for s in solutions]))
                else:
                    sat_spread = 0.0
                    fairness = 0.0

                result = SensitivityResult(
                    config_id=f"C{run_idx:03d}",
                    weights={
                        "w_dept": round(w_dept, 2),
                        "w_fairness": round(w_fairness, 2),
                        "w_preference": round(w_preference, 2),
                    },
                    objectives=obj_values,
                    fairness_score=fairness,
                    dept_satisfaction_spread=sat_spread,
                    pareto_solution_count=len(solutions),
                )
                results.append(result)

    logger.info(f"灵敏度分析完成: {len(results)} 个配置")

    # 生成报告
    report = generate_sensitivity_report(results, config)

    return report


def generate_sensitivity_report(
    results: List[SensitivityResult],
    config: SensitivityConfig,
) -> SensitivityReport:
    """
    生成灵敏度分析报告

    Args:
        results: 灵敏度分析结果列表
        config: 分析配置

    Returns:
        SensitivityReport 报告
    """
    report = SensitivityReport(
        report_id=str(uuid.uuid4())[:8],
        generated_at=datetime.now().isoformat(),
        config={
            "dept_priority_range": list(config.dept_priority_range),
            "fairness_weight_range": list(config.fairness_weight_range),
            "preference_weight_range": list(config.preference_weight_range),
            "pop_size": config.pop_size,
            "n_generations": config.n_generations,
        },
    )

    # 转换结果为字典
    for r in results:
        report.results.append({
            "config_id": r.config_id,
            "weights": r.weights,
            "objectives": r.objectives,
            "fairness_score": r.fairness_score,
            "dept_satisfaction_spread": r.dept_satisfaction_spread,
            "pareto_solution_count": r.pareto_solution_count,
        })

    # 计算汇总统计
    if results:
        all_fairness = [r.fairness_score for r in results]
        all_dept_dev = [r.objectives["avg_dept_deviation"] for r in results]
        all_pref_dev = [r.objectives["avg_preference"] for r in results]

        report.summary = {
            "total_configs": len(results),
            "fairness": {
                "min": round(min(all_fairness), 3),
                "max": round(max(all_fairness), 3),
                "mean": round(np.mean(all_fairness), 3),
                "std": round(np.std(all_fairness), 3),
            },
            "dept_deviation": {
                "min": round(min(all_dept_dev), 2),
                "max": round(max(all_dept_dev), 2),
                "mean": round(np.mean(all_dept_dev), 2),
            },
            "preference_deviation": {
                "min": round(min(all_pref_dev), 2),
                "max": round(max(all_pref_dev), 2),
                "mean": round(np.mean(all_pref_dev), 2),
            },
        }

    # 计算参数敏感度
    report.parameter_sensitivity = _calculate_parameter_sensitivity(results)

    return report


def _calculate_parameter_sensitivity(
    results: List[SensitivityResult],
) -> Dict[str, Any]:
    """
    计算各参数的敏感度

    敏感度 = 输出指标对参数变化的敏感程度（通过方差分析估算）

    Returns:
        参数敏感度字典
    """
    sensitivity = {}

    if not results:
        return sensitivity

    # 按权重分组计算敏感度
    dept_weights = sorted(set(r.weights["w_dept"] for r in results))
    fairness_weights = sorted(set(r.weights["w_fairness"] for r in results))
    preference_weights = sorted(set(r.weights["w_preference"] for r in results))

    # 科室权重对公平性的影响
    if len(dept_weights) > 1:
        fairness_by_dept = {}
        for w in dept_weights:
            fairness_vals = [r.fairness_score for r in results if r.weights["w_dept"] == w]
            if fairness_vals:
                fairness_by_dept[f"{w:.2f}"] = round(np.mean(fairness_vals), 3)
        sensitivity["dept_weight_to_fairness"] = fairness_by_dept

    # 公平性权重对公平性得分的影响
    if len(fairness_weights) > 1:
        fairness_by_fw = {}
        for w in fairness_weights:
            fairness_vals = [r.fairness_score for r in results if r.weights["w_fairness"] == w]
            if fairness_vals:
                fairness_by_fw[f"{w:.2f}"] = round(np.mean(fairness_vals), 3)
        sensitivity["fairness_weight_to_score"] = fairness_by_fw

    # 偏好权重对偏好偏差的影响
    if len(preference_weights) > 1:
        pref_by_pw = {}
        for w in preference_weights:
            pref_vals = [r.objectives["avg_preference"] for r in results if r.weights["w_preference"] == w]
            if pref_vals:
                pref_by_pw[f"{w:.2f}"] = round(np.mean(pref_vals), 2)
        sensitivity["preference_weight_to_deviation"] = pref_by_pw

    # 交叉敏感度：科室权重 + 公平性权重的交互影响
    if len(dept_weights) > 1 and len(fairness_weights) > 1:
        cross_sensitivity = {}
        for w_dept in dept_weights:
            for w_fair in fairness_weights:
                key = f"d{int(w_dept*100)}_f{int(w_fair*100)}"
                matching = [r for r in results
                           if r.weights["w_dept"] == w_dept and r.weights["w_fairness"] == w_fair]
                if matching:
                    cross_sensitivity[key] = {
                        "dept": w_dept,
                        "fairness": w_fair,
                        "avg_fairness_score": round(np.mean([r.fairness_score for r in matching]), 3),
                    }
        sensitivity["cross_dept_fairness"] = cross_sensitivity

    return sensitivity


def export_sensitivity_report(
    report: SensitivityReport,
    output_path: Path,
) -> None:
    """
    导出灵敏度分析报告到 JSON

    Args:
        report: 灵敏度报告
        output_path: 输出文件路径
    """
    output_path.parent.mkdir(parents=True, exist_ok=True)

    with open(output_path, "w", encoding="utf-8") as f:
        json.dump(report.to_dict(), f, ensure_ascii=False, indent=2)

    logger.info(f"灵敏度分析报告已保存: {output_path}")


def get_sensitivity_output_dir() -> Path:
    """获取灵敏度分析输出目录"""
    current_dir = Path(__file__).parent.parent.parent
    output_dir = current_dir / "data" / "output"
    output_dir.mkdir(parents=True, exist_ok=True)
    return output_dir


def print_sensitivity_summary(report: SensitivityReport) -> str:
    """
    生成灵敏度分析报告的文本摘要

    Args:
        report: 灵敏度报告对象

    Returns:
        格式化的文本摘要
    """
    lines = []
    lines.append("=" * 60)
    lines.append("灵敏度分析报告摘要")
    lines.append("=" * 60)
    lines.append(f"报告ID: {report.report_id}")
    lines.append(f"生成时间: {report.generated_at}")
    lines.append("")

    if report.summary:
        lines.append("【公平性得分统计】")
        f_stats = report.summary.get("fairness", {})
        lines.append(f"  最小值: {f_stats.get('min', 'N/A')}")
        lines.append(f"  最大值: {f_stats.get('max', 'N/A')}")
        lines.append(f"  平均值: {f_stats.get('mean', 'N/A')}")
        lines.append(f"  标准差: {f_stats.get('std', 'N/A')}")

        lines.append("")
        lines.append("【科室需求偏差统计】")
        d_stats = report.summary.get("dept_deviation", {})
        lines.append(f"  最小值: {d_stats.get('min', 'N/A')}")
        lines.append(f"  最大值: {d_stats.get('max', 'N/A')}")
        lines.append(f"  平均值: {d_stats.get('mean', 'N/A')}")

        lines.append("")
        lines.append("【偏好偏差统计】")
        p_stats = report.summary.get("preference_deviation", {})
        lines.append(f"  最小值: {p_stats.get('min', 'N/A')}")
        lines.append(f"  最大值: {p_stats.get('max', 'N/A')}")
        lines.append(f"  平均值: {p_stats.get('mean', 'N/A')}")

    if report.parameter_sensitivity:
        lines.append("")
        lines.append("【参数敏感度】")

        if "dept_weight_to_fairness" in report.parameter_sensitivity:
            lines.append("  科室权重 -> 公平性:")
            for w, score in report.parameter_sensitivity["dept_weight_to_fairness"].items():
                lines.append(f"    w={w}: 公平性={score}")

        if "fairness_weight_to_score" in report.parameter_sensitivity:
            lines.append("  公平性权重 -> 得分:")
            for w, score in report.parameter_sensitivity["fairness_weight_to_score"].items():
                lines.append(f"    w={w}: 得分={score}")

    lines.append("=" * 60)
    return "\n".join(lines)


# 用于直接运行测试
if __name__ == "__main__":
    import sys
    from pathlib import Path

    sys.path.insert(0, str(Path(__file__).parent))

    from data_loader import generate_mock_schedule_data, get_output_dir
    from logging_config import setup_logging

    setup_logging()
    logger.info("=" * 60)
    logger.info("灵敏度分析工具 - 测试")
    logger.info("=" * 60)

    # 生成模拟数据
    departments, nurses, _ = generate_mock_schedule_data(num_nurses=20, num_days=7)
    logger.info(f"数据: {len(departments)} 科室, {len(nurses)} 护士")

    # 创建灵敏度配置（小规模测试）
    config = SensitivityConfig(
        dept_priority_range=(0.0, 1.01, 0.5),
        fairness_weight_range=(0.0, 1.01, 0.5),
        preference_weight_range=(0.0, 1.01, 0.5),
        pop_size=30,
        n_generations=10,
    )

    logger.info(f"配置网格点: {config.get_grid_points()}")

    # 运行灵敏度分析
    report = run_sensitivity_analysis(
        nurses=nurses,
        departments=departments,
        days=7,
        config=config,
    )

    # 打印摘要
    summary = print_sensitivity_summary(report)
    print("\n" + summary)

    # 保存报告
    output_dir = get_sensitivity_output_dir()
    timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    output_file = output_dir / f"sensitivity_report_{timestamp}.json"
    export_sensitivity_report(report, output_file)

    logger.info(f"\n报告已保存: {output_file}")
    logger.info("\n" + "=" * 60)
    logger.info("测试完成!")
    logger.info("=" * 60)