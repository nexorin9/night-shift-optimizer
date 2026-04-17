"""
夜班排班优化系统 - Python CLI 入口
支持直接运行优化和导出结果
"""

import argparse
import logging
import sys
from datetime import datetime
from pathlib import Path
from typing import Optional, Dict, Any

from models import ParetoSolution, SatisfactionReport
from optimizer import run_optimization
from satisfaction import generate_satisfaction_report, print_satisfaction_summary
from data_loader import (
    load_departments,
    load_nurses,
    generate_mock_schedule_data,
    save_schedule_result,
    get_output_dir,
)
from constraints import ConstraintEngine, ConstraintConfig
from export import (
    export_solutions_json,
    export_satisfaction_report_json,
    load_solutions_from_json,
)
from sensitivity import (
    run_sensitivity_analysis,
    export_sensitivity_report,
    print_sensitivity_summary,
    SensitivityConfig,
)
import yaml

logger = logging.getLogger(__name__)


def load_cli_config(config_path: Optional[Path]) -> Optional[Dict[str, Any]]:
    """
    从 YAML 配置文件加载 CLI 全局配置

    Args:
        config_path: 配置文件路径

    Returns:
        配置字典，如果文件不存在或加载失败返回 None
    """
    if config_path is None:
        return None
    if not config_path.exists():
        logger.warning(f"配置文件不存在: {config_path}")
        return None
    try:
        with open(config_path, "r", encoding="utf-8") as f:
            config = yaml.safe_load(f) or {}
        logger.info(f"已加载配置文件: {config_path}")
        return config
    except Exception as e:
        logger.warning(f"配置文件加载失败: {e}")
        return None


def run_cli_optimization(
    departments_yaml: Optional[Path] = None,
    nurses_yaml: Optional[Path] = None,
    days: int = 7,
    pop_size: int = 100,
    n_generations: int = 50,
    use_mock_data: bool = False,
    output_dir: Optional[Path] = None,
    verbose: bool = False,
    constraint_config: Optional[ConstraintConfig] = None,
) -> tuple:
    """
    运行 CLI 版本的优化

    Args:
        constraint_config: 约束配置（从 --config 文件加载）

    Returns:
        (solutions, satisfaction_report) 元组
    """
    # 加载数据
    if use_mock_data:
        logger.info("使用模拟数据...")
        departments, nurses, _ = generate_mock_schedule_data(num_nurses=20, num_days=days)
    else:
        logger.info(f"加载科室数据: {departments_yaml}")
        departments = load_departments(departments_yaml)

        logger.info(f"加载护士数据: {nurses_yaml}")
        nurses = load_nurses(nurses_yaml)

    logger.info(f"优化参数: {len(departments)} 科室, {len(nurses)} 护士, {days} 天")
    logger.info(f"算法参数: pop_size={pop_size}, n_generations={n_generations}")

    # 初始化约束引擎（优先使用 --config 加载的配置）
    constraint_engine = ConstraintEngine(config=constraint_config)

    # 运行优化
    start_time = datetime.now()
    solutions = run_optimization(
        nurses=nurses,
        departments=departments,
        days=days,
        pop_size=pop_size,
        n_generations=n_generations,
        constraint_engine=constraint_engine,
    )
    elapsed = (datetime.now() - start_time).total_seconds()

    logger.info(f"优化完成: {len(solutions)} 个 Pareto 解, 耗时 {elapsed:.2f}s")

    # 生成满意度报告
    satisfaction_report = generate_satisfaction_report(
        departments=departments,
        nurses=nurses,
        solutions=solutions,
    )

    # 打印摘要
    summary = print_satisfaction_summary(satisfaction_report)
    print("\n" + summary)

    # 保存结果
    if output_dir is None:
        output_dir = get_output_dir()

    timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")

    # 保存 Pareto 解
    solutions_file = output_dir / f"pareto_front_{timestamp}.json"
    export_solutions_json(solutions, solutions_file, include_metadata=True)
    logger.info(f"Pareto 解已保存: {solutions_file}")

    # 保存满意度报告
    report_file = output_dir / f"satisfaction_report_{timestamp}.json"
    export_satisfaction_report_json(satisfaction_report, report_file)
    logger.info(f"满意度报告已保存: {report_file}")

    return solutions, satisfaction_report


def validate_schedule(
    schedule_json: Path,
    departments_yaml: Optional[Path] = None,
    nurses_yaml: Optional[Path] = None,
) -> bool:
    """
    验证排班方案

    Args:
        schedule_json: 排班结果 JSON 文件路径
        departments_yaml: 科室数据 YAML 文件路径
        nurses_yaml: 护士数据 YAML 文件路径

    Returns:
        验证是否通过
    """
    from data_loader import load_schedule_from_json
    from models import Schedule

    logger.info(f"加载排班结果: {schedule_json}")
    schedule = load_schedule_from_json(schedule_json)

    departments = load_departments(departments_yaml) if departments_yaml else None
    nurses = load_nurses(nurses_yaml) if nurses_yaml else None

    if not departments or not nurses:
        logger.warning("缺少科室或护士数据，跳过完整验证")
        return True

    engine = ConstraintEngine()
    is_valid, violations = engine.validate_schedule(schedule, nurses, departments)

    if is_valid:
        logger.info("排班方案验证通过!")
    else:
        logger.warning(f"排班方案存在 {len(violations)} 项违反:")
        summary = engine.get_violations_summary(violations)
        for constraint, count in summary.items():
            logger.warning(f"  - {constraint}: {count}")

    return is_valid


def main():
    """CLI 主函数"""
    parser = argparse.ArgumentParser(
        description="夜班排班多目标博弈优化系统",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="""
示例:
  # 使用模拟数据运行优化
  python main.py optimize --mock

  # 使用真实数据运行优化
  python main.py optimize -d data/departments.yaml -n data/nurses.yaml

  # 自定义算法参数
  python main.py optimize --pop-size 200 --n-generations 100

  # 使用配置文件自定义约束参数
  python main.py optimize --mock --config data/cli_config_example.yaml

  # 指定全局输出目录
  python main.py optimize --mock -o /tmp/output

  # Dry-run 模式（只验证数据和约束）
  python main.py optimize --mock --dry-run

  # 验证排班方案
  python main.py validate data/output/schedule_xxx.json -d data/departments.yaml -n data/nurses.yaml

  # 启动 API 服务
  python main.py serve --port 8000

  # 运行灵敏度分析
  python main.py sensitivity --mock --weight-step 0.25
        """
    )

    # 全局参数
    parser.add_argument(
        "--verbose", "-v",
        action="store_true",
        help="显示详细日志"
    )
    parser.add_argument(
        "--config",
        type=str,
        help="配置文件路径（YAML 格式，包含约束参数、算法参数等）"
    )
    parser.add_argument(
        "--output", "-o",
        type=str,
        help="输出目录路径（所有子命令有效）"
    )

    subparsers = parser.add_subparsers(dest="command", help="子命令")

    # optimize 子命令
    optimize_parser = subparsers.add_parser("optimize", help="运行排班优化")
    optimize_parser.add_argument(
        "--departments", "-d",
        type=str,
        help="科室数据 YAML 文件路径"
    )
    optimize_parser.add_argument(
        "--nurses", "-n",
        type=str,
        help="护士数据 YAML 文件路径"
    )
    optimize_parser.add_argument(
        "--days",
        type=int,
        default=7,
        help="排班天数（默认 7）"
    )
    optimize_parser.add_argument(
        "--pop-size",
        type=int,
        default=100,
        help="种群大小（默认 100）"
    )
    optimize_parser.add_argument(
        "--n-generations",
        type=int,
        default=50,
        help="迭代代数（默认 50）"
    )
    optimize_parser.add_argument(
        "--mock",
        action="store_true",
        help="使用模拟数据"
    )
    optimize_parser.add_argument(
        "--dry-run",
        action="store_true",
        help="只验证数据和约束，不运行优化"
    )

    # validate 子命令
    validate_parser = subparsers.add_parser("validate", help="验证排班方案")
    validate_parser.add_argument(
        "schedule",
        type=str,
        help="排班结果 JSON 文件路径"
    )
    validate_parser.add_argument(
        "--departments", "-d",
        type=str,
        help="科室数据 YAML 文件路径"
    )
    validate_parser.add_argument(
        "--nurses", "-n",
        type=str,
        help="护士数据 YAML 文件路径"
    )

    # serve 子命令
    serve_parser = subparsers.add_parser("serve", help="启动 API 服务")
    serve_parser.add_argument(
        "--host",
        type=str,
        default="0.0.0.0",
        help="服务地址（默认 0.0.0.0）"
    )
    serve_parser.add_argument(
        "--port",
        type=int,
        default=8000,
        help="服务端口（默认 8000）"
    )

    # sensitivity 子命令
    sensitivity_parser = subparsers.add_parser("sensitivity", help="运行灵敏度分析")
    sensitivity_parser.add_argument(
        "--departments", "-d",
        type=str,
        help="科室数据 YAML 文件路径"
    )
    sensitivity_parser.add_argument(
        "--nurses", "-n",
        type=str,
        help="护士数据 YAML 文件路径"
    )
    sensitivity_parser.add_argument(
        "--days",
        type=int,
        default=7,
        help="排班天数（默认 7）"
    )
    sensitivity_parser.add_argument(
        "--pop-size",
        type=int,
        default=50,
        help="种群大小（默认 50）"
    )
    sensitivity_parser.add_argument(
        "--n-generations",
        type=int,
        default=20,
        help="迭代代数（默认 20）"
    )
    sensitivity_parser.add_argument(
        "--mock",
        action="store_true",
        help="使用模拟数据"
    )
    sensitivity_parser.add_argument(
        "--weight-step",
        type=float,
        default=0.25,
        help="权重网格步长（默认 0.25）"
    )

    args = parser.parse_args()

    # 配置日志
    log_level = logging.DEBUG if args.verbose else logging.INFO
    logging.basicConfig(
        level=log_level,
        format="%(asctime)s | %(levelname)-8s | %(message)s",
        datefmt="%H:%M:%S",
    )

    # 加载 --config 配置文件
    cli_config = None
    constraint_config = None
    if args.config:
        cli_config = load_cli_config(Path(args.config))
        if cli_config and "constraints" in cli_config:
            constraint_config = ConstraintConfig.from_dict(cli_config["constraints"])
            logger.info(f"已从配置文件加载约束参数: "
                       f"max_consecutive={constraint_config.max_consecutive_nights}, "
                       f"min_rest={constraint_config.min_rest_hours}h, "
                       f"max_nights/week={constraint_config.max_nights_per_week}")

    # 如果没有子命令，默认运行 optimize --mock
    if not args.command:
        args.command = "optimize"
        args.mock = True
        args.days = 7
        args.pop_size = 100
        args.n_generations = 50
        args.departments = None
        args.nurses = None
        args.output = None
        args.dry_run = False

    # 执行子命令
    if args.command == "optimize":
        from logging_config import setup_logging
        setup_logging()

        if args.dry_run:
            logger.info("Dry-run 模式：验证数据和约束")
            # 加载数据但不运行优化
            if args.mock:
                departments, nurses, _ = generate_mock_schedule_data(num_nurses=20, num_days=args.days)
            else:
                departments = load_departments(Path(args.departments) if args.departments else None)
                nurses = load_nurses(Path(args.nurses) if args.nurses else None)

            logger.info(f"数据验证完成: {len(departments)} 科室, {len(nurses)} 护士")

            engine = ConstraintEngine(config=constraint_config)
            logger.info(f"约束引擎配置: max_consecutive={engine.config.max_consecutive_nights}, "
                       f"min_rest={engine.config.min_rest_hours}h, max_nights/week={engine.config.max_nights_per_week}")

            logger.info("Dry-run 完成，未执行实际优化")
        else:
            output_dir = Path(args.output) if args.output else None
            run_cli_optimization(
                departments_yaml=Path(args.departments) if args.departments else None,
                nurses_yaml=Path(args.nurses) if args.nurses else None,
                days=args.days,
                pop_size=args.pop_size,
                n_generations=args.n_generations,
                use_mock_data=args.mock,
                output_dir=output_dir,
                verbose=args.verbose,
                constraint_config=constraint_config,
            )

    elif args.command == "validate":
        from logging_config import setup_logging
        setup_logging()

        schedule_path = Path(args.schedule)
        dept_yaml = Path(args.departments) if args.departments else None
        nurse_yaml = Path(args.nurses) if args.nurses else None

        is_valid = validate_schedule(schedule_path, dept_yaml, nurse_yaml)
        sys.exit(0 if is_valid else 1)

    elif args.command == "serve":
        from logging_config import setup_logging
        setup_logging()
        logger.info(f"启动 API 服务: {args.host}:{args.port}")

        from api_server import run_server
        run_server(host=args.host, port=args.port)

    elif args.command == "sensitivity":
        from logging_config import setup_logging
        setup_logging()
        from sensitivity import get_sensitivity_output_dir

        # 加载数据
        if args.mock:
            logger.info("使用模拟数据...")
            departments, nurses, _ = generate_mock_schedule_data(num_nurses=20, num_days=args.days)
        else:
            logger.info(f"加载科室数据: {args.departments}")
            departments = load_departments(Path(args.departments) if args.departments else None)
            logger.info(f"加载护士数据: {args.nurses}")
            nurses = load_nurses(Path(args.nurses) if args.nurses else None)

        logger.info(f"灵敏度分析: {len(departments)} 科室, {len(nurses)} 护士, {args.days} 天")

        # 创建灵敏度配置
        config = SensitivityConfig(
            dept_priority_range=(0.0, 1.01, args.weight_step),
            fairness_weight_range=(0.0, 1.01, args.weight_step),
            preference_weight_range=(0.0, 1.01, args.weight_step),
            pop_size=args.pop_size,
            n_generations=args.n_generations,
        )

        logger.info(f"权重网格步长: {args.weight_step}")
        logger.info(f"网格点总数: {config.get_grid_points()}")

        # 运行灵敏度分析
        report = run_sensitivity_analysis(
            nurses=nurses,
            departments=departments,
            days=args.days,
            config=config,
        )

        # 打印摘要
        summary = print_sensitivity_summary(report)
        print("\n" + summary)

        # 保存报告
        output_dir = Path(args.output) if args.output else get_sensitivity_output_dir()
        timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
        output_file = output_dir / f"sensitivity_report_{timestamp}.json"
        export_sensitivity_report(report, output_file)
        logger.info(f"灵敏度分析报告已保存: {output_file}")

    else:
        parser.print_help()
        sys.exit(1)


if __name__ == "__main__":
    main()