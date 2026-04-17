"""
满意度评分引擎
根据优化结果计算各科室和护士的满意度评分
"""

import logging
import uuid
from datetime import datetime
from typing import List, Dict, Any, Optional

import numpy as np

from models import Nurse, Department, ParetoSolution, SatisfactionReport

logger = logging.getLogger(__name__)


def department_satisfaction(
    dept: Department,
    solution: ParetoSolution,
    all_departments: List[Department]
) -> float:
    """
    计算单个科室的满意度

    满意度基于以下因素：
    1. 需求满足程度（实际分配人数 vs 需求人数）
    2. 最低人数保障（是否满足最低人数要求）

    Args:
        dept: 科室对象
        solution: Pareto 最优解
        all_departments: 所有科室列表（用于计算相对排名）

    Returns:
        满意度得分 [0.0, 1.0]
    """
    assigned_nurses = solution.assignments.get(dept.name, [])
    actual_count = len(assigned_nurses)

    # 因素1: 需求满足程度
    if dept.night_shift_required > 0:
        demand_ratio = min(1.0, actual_count / dept.night_shift_required)
    else:
        demand_ratio = 1.0

    # 因素2: 最低人数保障
    min_staff_met = 1.0 if actual_count >= dept.min_staff_per_night else 0.0

    # 综合满意度（加权平均）
    satisfaction = 0.6 * demand_ratio + 0.4 * min_staff_met

    logger.debug(
        f"科室 {dept.name}: 需求={dept.night_shift_required}, "
        f"实际={actual_count}, 满意度={satisfaction:.3f}"
    )

    return round(satisfaction, 3)


def nurse_satisfaction(
    nurse: Nurse,
    solution: ParetoSolution,
    all_nurses: List[Nurse]
) -> float:
    """
    计算单个护士的满意度

    满意度基于以下因素：
    1. 夜班数量是否在偏好范围内
    2. 是否被分配到自己科室的夜班
    3. 与其他护士相比的相对公平性

    Args:
        nurse: 护士对象
        solution: Pareto 最优解
        all_nurses: 所有护士列表

    Returns:
        满意度得分 [0.0, 1.0]
    """
    # 统计该护士被分配的夜班次数
    total_nights = 0
    own_dept_nights = 0

    for dept_name, nurse_ids in solution.assignments.items():
        night_count = nurse_ids.count(nurse.employee_id)
        total_nights += night_count
        if dept_name == nurse.department:
            own_dept_nights += night_count

    # 因素1: 夜班数量满意度
    # 理想情况：接近但不超过最大偏好
    if nurse.max_nights_per_week > 0:
        if total_nights <= nurse.max_nights_per_week:
            night_ratio = total_nights / nurse.max_nights_per_week
        else:
            # 超过偏好，满意度下降
            night_ratio = max(0.0, 1.0 - 0.2 * (total_nights - nurse.max_nights_per_week))
    else:
        night_ratio = 1.0

    # 因素2: 本科室夜班比例（越高越好）
    if total_nights > 0:
        own_dept_ratio = own_dept_nights / total_nights
    else:
        own_dept_ratio = 0.5  # 未分配夜班时给中等分数

    # 因素3: 与其他护士的相对公平性
    # 计算所有护士的夜班数标准差
    all_night_counts = []
    for n in all_nurses:
        count = sum(1 for dept_nurses in solution.assignments.values() for _ in range(dept_nurses.count(n.employee_id)))
        all_night_counts.append(count)

    if len(all_night_counts) > 1:
        std_dev = np.std(all_night_counts)
        mean_nights = np.mean(all_night_counts)
        if mean_nights > 0:
            # 标准差越小，公平性越高
            cv = std_dev / mean_nights  # 变异系数
            fairness = max(0.0, 1.0 - cv)
        else:
            fairness = 1.0
    else:
        fairness = 1.0

    # 综合满意度（加权平均）
    satisfaction = 0.4 * night_ratio + 0.3 * own_dept_ratio + 0.3 * fairness

    logger.debug(
        f"护士 {nurse.employee_id} {nurse.name}: "
        f"夜班数={total_nights}, 本科={own_dept_nights}, 满意度={satisfaction:.3f}"
    )

    return round(satisfaction, 3)


def fairness_index(solutions: List[ParetoSolution]) -> float:
    """
    计算帕累托前沿解集的公平性指数

    使用基尼系数的互补值（1 - Gini），越高表示解的分布越公平

    Args:
        solutions: Pareto 最优解列表

    Returns:
        公平性指数 [0.0, 1.0]，越高越公平
    """
    if not solutions:
        return 0.0

    # 计算每个解的平均满意度
    satisfaction_scores = []
    for sol in solutions:
        if sol.department_satisfaction:
            avg_sat = np.mean(list(sol.department_satisfaction.values()))
            satisfaction_scores.append(avg_sat)
        else:
            satisfaction_scores.append(0.0)

    if not satisfaction_scores:
        return 0.0

    scores = np.array(satisfaction_scores)

    # 计算基尼系数
    n = len(scores)
    if n < 2:
        return 1.0

    sorted_scores = np.sort(scores)
    cumsum = np.cumsum(sorted_scores)

    # 基尼系数公式
    gini = (2 * np.sum((np.arange(1, n + 1) * sorted_scores))) / (n * cumsum[-1]) - (n + 1) / n
    gini = max(0.0, min(1.0, gini))

    # 公平性 = 1 - 基尼系数
    fairness = 1.0 - gini

    logger.info(f"公平性指数计算: {len(solutions)} 个解, Gini={gini:.3f}, 公平性={fairness:.3f}")

    return round(fairness, 3)


def calculate_gini(nurse_totals: List[int]) -> float:
    """
    计算护士夜班分配的基尼系数

    Args:
        nurse_totals: 每个护士的夜班总数列表

    Returns:
        基尼系数 [0.0, 1.0]，越小越公平
    """
    if not nurse_totals or len(nurse_totals) < 2:
        return 0.0

    totals = np.array(nurse_totals, dtype=float)
    sorted_totals = np.sort(totals)
    n = len(sorted_totals)

    if totals.sum() == 0:
        return 0.0

    cumsum = np.cumsum(sorted_totals)
    gini = (2 * np.sum((np.arange(1, n + 1) * sorted_totals))) / (n * cumsum[-1]) - (n + 1) / n

    return round(max(0.0, min(1.0, gini)), 3)


def generate_satisfaction_report(
    departments: List[Department],
    nurses: List[Nurse],
    solutions: List[ParetoSolution],
    selected_solution: Optional[ParetoSolution] = None
) -> SatisfactionReport:
    """
    生成完整的满意度报告

    Args:
        departments: 科室列表
        nurses: 护士列表
        solutions: Pareto 最优解列表
        selected_solution: 选中的最优解（若不指定则使用公平性最高的解）

    Returns:
        SatisfactionReport 满意度报告对象
    """
    logger.info("生成满意度报告...")

    # 如果没有指定解，选择公平性最高的解
    if selected_solution is None:
        if solutions:
            selected_solution = max(solutions, key=lambda s: s.fairness_score)
        else:
            logger.warning("没有可用的 Pareto 解")
            return SatisfactionReport(
                report_id=str(uuid.uuid4())[:8],
                generated_at=datetime.now().isoformat(),
            )

    # 计算各科室满意度
    dept_scores: Dict[str, float] = {}
    for dept in departments:
        score = department_satisfaction(dept, selected_solution, departments)
        dept_scores[dept.name] = score

    # 计算各护士满意度
    nurse_scores: Dict[str, float] = {}
    for nurse in nurses:
        score = nurse_satisfaction(nurse, selected_solution, nurses)
        nurse_scores[nurse.employee_id] = score

    # 计算公平性指数
    fairness = fairness_index(solutions)

    # 计算整体满意度
    all_scores = list(dept_scores.values()) + list(nurse_scores.values())
    overall = np.mean(all_scores) if all_scores else 0.0

    # 创建报告
    report = SatisfactionReport(
        report_id=str(uuid.uuid4())[:8],
        generated_at=datetime.now().isoformat(),
        department_scores=dept_scores,
        nurse_scores=nurse_scores,
        fairness_index=fairness,
        overall_score=round(overall, 3),
    )

    logger.info(
        f"满意度报告生成完成: {len(departments)} 科室, {len(nurses)} 护士, "
        f"整体满意度={overall:.3f}, 公平性={fairness:.3f}"
    )

    return report


def print_satisfaction_summary(report: SatisfactionReport) -> str:
    """
    生成满意度报告的文本摘要

    Args:
        report: 满意度报告对象

    Returns:
        格式化的文本摘要
    """
    lines = []
    lines.append("=" * 60)
    lines.append("满意度报告摘要")
    lines.append("=" * 60)
    lines.append(f"报告ID: {report.report_id}")
    lines.append(f"生成时间: {report.generated_at}")
    lines.append("")
    lines.append("【科室满意度排名】")
    sorted_depts = sorted(report.department_scores.items(), key=lambda x: x[1], reverse=True)
    for i, (dept, score) in enumerate(sorted_depts, 1):
        bar = "█" * int(score * 20)
        lines.append(f"  {i}. {dept}: {score:.3f} {bar}")

    lines.append("")
    lines.append("【护士满意度排名 TOP10】")
    sorted_nurses = sorted(report.nurse_scores.items(), key=lambda x: x[1], reverse=True)
    for i, (nurse_id, score) in enumerate(sorted_nurses[:10], 1):
        bar = "█" * int(score * 20)
        lines.append(f"  {i}. {nurse_id}: {score:.3f} {bar}")

    lines.append("")
    lines.append("【综合指标】")
    lines.append(f"  整体满意度: {report.overall_score:.3f}")
    lines.append(f"  公平性指数: {report.fairness_index:.3f}")
    lines.append("=" * 60)

    return "\n".join(lines)


# 用于直接运行测试
if __name__ == "__main__":
    import sys
    from pathlib import Path

    # 添加项目路径
    sys.path.insert(0, str(Path(__file__).parent))

    from data_loader import generate_mock_schedule_data
    from optimizer import run_optimization
    from logging_config import setup_logging

    # 设置日志
    setup_logging()
    logger.info("=" * 60)
    logger.info("满意度评分引擎 - 测试")
    logger.info("=" * 60)

    # 生成模拟数据
    departments, nurses, schedule = generate_mock_schedule_data(num_nurses=20, num_days=7)
    logger.info(f"加载数据: {len(departments)} 科室, {len(nurses)} 护士")

    # 运行优化
    logger.info("开始优化...")
    solutions = run_optimization(
        nurses=nurses,
        departments=departments,
        days=7,
        pop_size=50,
        n_generations=20,
    )
    logger.info(f"找到 {len(solutions)} 个 Pareto 最优解")

    # 生成满意度报告
    report = generate_satisfaction_report(departments, nurses, solutions)

    # 打印摘要
    summary = print_satisfaction_summary(report)
    print("\n" + summary)

    # 保存报告
    from data_loader import get_output_dir
    import json

    output_dir = get_output_dir()
    output_file = output_dir / f"satisfaction_report_{report.report_id}.json"

    with open(output_file, "w", encoding="utf-8") as f:
        json.dump(report.to_dict(), f, ensure_ascii=False, indent=2)

    logger.info(f"\n报告已保存: {output_file}")

    logger.info("\n" + "=" * 60)
    logger.info("测试完成!")
    logger.info("=" * 60)