"""
命令行导出工具
将优化结果导出为多种格式（JSON, CSV, YAML, TXT）
"""

import argparse
import csv
import json
import logging
import sys
from datetime import datetime
from pathlib import Path
from typing import List, Optional

from models import ParetoSolution, SatisfactionReport

logger = logging.getLogger(__name__)


def export_solutions_json(
    solutions: List[ParetoSolution],
    output_path: Path,
    include_metadata: bool = True
) -> None:
    """
    导出解到 JSON 格式

    Args:
        solutions: Pareto 解列表
        output_path: 输出文件路径
        include_metadata: 是否包含元数据
    """
    data = {
        "exported_at": datetime.now().isoformat(),
        "total_solutions": len(solutions),
        "solutions": [s.to_dict() for s in solutions],
    }

    output_path.parent.mkdir(parents=True, exist_ok=True)
    with open(output_path, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)

    logger.info(f"已导出 {len(solutions)} 个解到 {output_path}")


def export_solutions_csv(
    solutions: List[ParetoSolution],
    output_path: Path
) -> None:
    """
    导出解到 CSV 格式（简明摘要）

    Args:
        solutions: Pareto 解列表
        output_path: 输出文件路径
    """
    output_path.parent.mkdir(parents=True, exist_ok=True)

    with open(output_path, "w", encoding="utf-8", newline="") as f:
        writer = csv.writer(f)

        # 表头
        writer.writerow([
            "解ID",
            "科室需求偏差",
            "分配不均衡度",
            "偏好偏差",
            "公平性得分",
            "科室数",
            "护士分配详情",
        ])

        # 数据行
        for sol in solutions:
            # 统计各科室护士数
            dept_counts = {dept: len(nurses) for dept, nurses in sol.assignments.items()}
            dept_str = "; ".join(f"{d}:{c}人" for d, c in dept_counts.items())

            writer.writerow([
                sol.solution_id,
                f"{sol.objectives.get('dept_demand_deviation', 0):.2f}",
                f"{sol.objectives.get('distribution_inequality', 0):.3f}",
                f"{sol.objectives.get('preference_deviation', 0):.2f}",
                f"{sol.fairness_score:.3f}",
                len(sol.assignments),
                dept_str,
            ])

    logger.info(f"已导出 {len(solutions)} 个解到 CSV: {output_path}")


def export_satisfaction_report_json(
    report: SatisfactionReport,
    output_path: Path
) -> None:
    """
    导出满意度报告到 JSON

    Args:
        report: 满意度报告
        output_path: 输出文件路径
    """
    output_path.parent.mkdir(parents=True, exist_ok=True)

    with open(output_path, "w", encoding="utf-8") as f:
        json.dump(report.to_dict(), f, ensure_ascii=False, indent=2)

    logger.info(f"已导出满意度报告到 {output_path}")


def export_satisfaction_report_csv(
    report: SatisfactionReport,
    output_path: Path
) -> None:
    """
    导出满意度报告到 CSV（科室和护士分别导出）

    Args:
        report: 满意度报告
        output_path: 输出文件路径（不含扩展名，会生成 _departments.csv 和 _nurses.csv）
    """
    output_path = Path(output_path)

    # 科室满意度
    dept_file = output_path.parent / f"{output_path.stem}_departments.csv"
    with open(dept_file, "w", encoding="utf-8", newline="") as f:
        writer = csv.writer(f)
        writer.writerow(["科室", "满意度"])
        for dept, score in sorted(
            report.department_scores.items(),
            key=lambda x: x[1],
            reverse=True
        ):
            writer.writerow([dept, f"{score:.3f}"])

    # 护士满意度
    nurse_file = output_path.parent / f"{output_path.stem}_nurses.csv"
    with open(nurse_file, "w", encoding="utf-8", newline="") as f:
        writer = csv.writer(f)
        writer.writerow(["工号", "满意度"])
        for nurse_id, score in sorted(
            report.nurse_scores.items(),
            key=lambda x: x[1],
            reverse=True
        ):
            writer.writerow([nurse_id, f"{score:.3f}"])

    logger.info(f"已导出满意度报告到 {dept_file} 和 {nurse_file}")


def export_satisfaction_report_text(
    report: SatisfactionReport,
    output_path: Path
) -> None:
    """
    导出满意度报告到文本格式（可读性强的摘要）

    Args:
        report: 满意度报告
        output_path: 输出文件路径
    """
    from satisfaction import print_satisfaction_summary

    output_path.parent.mkdir(parents=True, exist_ok=True)

    # 使用 satisfaction 模块的打印函数生成摘要
    summary = print_satisfaction_summary(report)

    with open(output_path, "w", encoding="utf-8") as f:
        f.write(summary)

    logger.info(f"已导出满意度报告到 {output_path}")


def load_solutions_from_json(json_path: Path) -> List[ParetoSolution]:
    """
    从 JSON 文件加载 Pareto 解

    Args:
        json_path: JSON 文件路径

    Returns:
        Pareto 解列表
    """
    from models import ParetoSolution

    with open(json_path, "r", encoding="utf-8") as f:
        data = json.load(f)

    solutions = []
    for sol_data in data.get("solutions", []):
        solutions.append(ParetoSolution.from_dict(sol_data))

    logger.info(f"从 {json_path} 加载了 {len(solutions)} 个解")
    return solutions


def load_satisfaction_from_json(json_path: Path) -> SatisfactionReport:
    """
    从 JSON 文件加载满意度报告

    Args:
        json_path: JSON 文件路径

    Returns:
        满意度报告
    """
    from models import SatisfactionReport

    with open(json_path, "r", encoding="utf-8") as f:
        data = json.load(f)

    return SatisfactionReport.from_dict(data)


# ==================== CLI 主函数 ====================

def main():
    """命令行导出工具主函数"""
    parser = argparse.ArgumentParser(
        description="夜班排班优化结果导出工具",
        formatter_class=argparse.RawDescriptionHelpFormatter,
    )

    parser.add_argument(
        "--input", "-i",
        type=str,
        required=True,
        help="输入文件路径（JSON格式）"
    )
    parser.add_argument(
        "--output", "-o",
        type=str,
        help="输出文件路径（默认自动命名）"
    )
    parser.add_argument(
        "--format", "-f",
        type=str,
        choices=["json", "csv", "yaml", "txt"],
        default="json",
        help="输出格式（默认 json）"
    )
    parser.add_argument(
        "--type", "-t",
        type=str,
        choices=["solutions", "satisfaction"],
        default="solutions",
        help="导出类型（默认 solutions）"
    )
    parser.add_argument(
        "--verbose", "-v",
        action="store_true",
        help="显示详细日志"
    )

    args = parser.parse_args()

    # 配置日志
    log_level = logging.DEBUG if args.verbose else logging.INFO
    logging.basicConfig(
        level=log_level,
        format="%(asctime)s | %(levelname)-8s | %(message)s",
        datefmt="%H:%M:%S",
    )

    try:
        input_path = Path(args.input)
        if not input_path.exists():
            logger.error(f"输入文件不存在: {input_path}")
            sys.exit(1)

        # 确定输出路径
        if args.output:
            output_path = Path(args.output)
        else:
            # 自动命名
            timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
            suffix = {
                "json": ".json",
                "csv": "_summary.csv",
                "txt": "_report.txt",
            }.get(args.format, ".json")
            output_path = input_path.parent / f"export_{timestamp}{suffix}"

        # 根据类型导出
        if args.type == "solutions":
            solutions = load_solutions_from_json(input_path)

            if args.format == "json":
                export_solutions_json(solutions, output_path)
            elif args.format == "csv":
                export_solutions_csv(solutions, output_path)
            else:
                logger.error(f"不支持的格式: {args.format}")
                sys.exit(1)

        elif args.type == "satisfaction":
            report = load_satisfaction_from_json(input_path)

            if args.format == "json":
                export_satisfaction_report_json(report, output_path)
            elif args.format == "csv":
                export_satisfaction_report_csv(report, output_path)
            elif args.format == "txt":
                export_satisfaction_report_text(report, output_path)
            else:
                logger.error(f"不支持的格式: {args.format}")
                sys.exit(1)

        logger.info(f"导出完成: {output_path}")

    except Exception as e:
        logger.error(f"导出失败: {str(e)}", exc_info=True)
        sys.exit(1)


if __name__ == "__main__":
    main()