"""
数据加载器
从 YAML/JSON 读取真实排班数据，或在无数据时生成模拟数据
"""

import json
import os
import random
import uuid
from datetime import date, timedelta
from pathlib import Path
from typing import List, Dict, Any, Optional, Tuple

import yaml

from models import Nurse, Department, Schedule, Shift


def get_data_dir() -> Path:
    """获取数据目录路径"""
    current_dir = Path(__file__).parent.parent.parent
    data_dir = current_dir / "data"
    data_dir.mkdir(exist_ok=True)
    return data_dir


def get_output_dir() -> Path:
    """获取输出目录路径"""
    current_dir = Path(__file__).parent.parent.parent
    output_dir = current_dir / "data" / "output"
    output_dir.mkdir(parents=True, exist_ok=True)
    return output_dir


def load_yaml(file_path: Path) -> Dict[str, Any]:
    """加载 YAML 文件"""
    if not file_path.exists():
        return {}
    with open(file_path, "r", encoding="utf-8") as f:
        return yaml.safe_load(f) or {}


def save_yaml(data: Dict[str, Any], file_path: Path) -> None:
    """保存 YAML 文件"""
    with open(file_path, "w", encoding="utf-8") as f:
        yaml.dump(data, f, allow_unicode=True, default_flow_style=False)


def load_departments(yaml_path: Optional[Path] = None) -> List[Department]:
    """
    从 YAML 加载科室数据

    Args:
        yaml_path: YAML 文件路径，默认使用 data/departments.yaml

    Returns:
        Department 对象列表
    """
    if yaml_path is None:
        yaml_path = get_data_dir() / "departments.yaml"

    data = load_yaml(yaml_path)

    if not data:
        # 如果文件不存在或为空，生成默认科室
        return _get_default_departments()

    departments = []
    for dept_data in data.get("departments", []):
        departments.append(Department.from_dict(dept_data))

    return departments


def _get_default_departments() -> List[Department]:
    """获取默认科室列表"""
    return [
        Department(name="内科", night_shift_required=7, min_staff_per_night=3),
        Department(name="外科", night_shift_required=7, min_staff_per_night=3),
        Department(name="儿科", night_shift_required=5, min_staff_per_night=2),
        Department(name="妇产科", night_shift_required=5, min_staff_per_night=2),
        Department(name="急诊科", night_shift_required=7, min_staff_per_night=4),
        Department(name="ICU", night_shift_required=7, min_staff_per_night=2),
        Department(name="手术室", night_shift_required=3, min_staff_per_night=2),
        Department(name="康复科", night_shift_required=3, min_staff_per_night=1),
    ]


def load_nurses(yaml_path: Optional[Path] = None) -> List[Nurse]:
    """
    从 YAML 加载护士数据

    Args:
        yaml_path: YAML 文件路径，默认使用 data/nurses.yaml

    Returns:
        Nurse 对象列表
    """
    if yaml_path is None:
        yaml_path = get_data_dir() / "nurses.yaml"

    data = load_yaml(yaml_path)

    if not data:
        # 如果文件不存在或为空，生成模拟护士数据
        return _generate_mock_nurses()

    nurses = []
    for nurse_data in data.get("nurses", []):
        nurses.append(Nurse.from_dict(nurse_data))

    return nurses


def _generate_mock_nurses() -> List[Nurse]:
    """生成模拟护士数据（20名护士）"""
    departments = ["内科", "外科", "儿科", "妇产科", "急诊科", "ICU", "手术室", "康复科"]
    skills_pool = ["静脉穿刺", "导尿", "心肺复苏", "气管插管", "新生儿护理", "透析护理", "伤口护理", "急救"]

    nurses = []
    for i in range(1, 21):
        dept = random.choice(departments)
        # 随机分配2-4个技能
        num_skills = random.randint(2, 4)
        skills = random.sample(skills_pool, num_skills)

        nurse = Nurse(
            employee_id=f"N{i:03d}",
            name=f"护士{chr(64+i)}",
            department=dept,
            skills=skills,
            max_nights_per_week=random.randint(4, 6)
        )
        nurses.append(nurse)

    return nurses


def generate_mock_schedule_data(
    num_nurses: int = 20,
    num_days: int = 7,
    start_date_str: Optional[str] = None
) -> Tuple[List[Department], List[Nurse], Schedule]:
    """
    生成模拟排班数据

    Args:
        num_nurses: 护士数量，默认20
        num_days: 天数，默认7（一周）
        start_date_str: 开始日期字符串，默认今天

    Returns:
        (departments, nurses, schedule) 元组
    """
    # 生成或加载科室数据
    departments = _get_default_departments()

    # 生成护士数据
    nurses = _generate_mock_nurses()[:num_nurses]

    # 设置开始日期
    if start_date_str is None:
        start_date = date.today()
    else:
        start_date = date.fromisoformat(start_date_str)

    # 创建空排班
    schedule = Schedule(
        schedule_id=str(uuid.uuid4())[:8],
        start_date=start_date.isoformat(),
        end_date=(start_date + timedelta(days=num_days - 1)).isoformat(),
    )

    return departments, nurses, schedule


def save_schedule_result(schedule: Schedule, output_path: Optional[Path] = None) -> Path:
    """
    保存排班结果到 JSON 文件

    Args:
        schedule: Schedule 对象
        output_path: 输出路径，默认 data/output/schedule_{date}.json

    Returns:
        实际保存的文件路径
    """
    if output_path is None:
        output_dir = get_output_dir()
        filename = f"schedule_{schedule.schedule_id}.json"
        output_path = output_dir / filename

    # 确保目录存在
    output_path.parent.mkdir(parents=True, exist_ok=True)

    # 序列化为字典并保存
    with open(output_path, "w", encoding="utf-8") as f:
        json.dump(schedule.to_dict(), f, ensure_ascii=False, indent=2)

    return output_path


def save_departments_yaml(departments: List[Department], output_path: Optional[Path] = None) -> Path:
    """
    保存科室数据到 YAML 文件

    Args:
        departments: Department 对象列表
        output_path: 输出路径

    Returns:
        实际保存的文件路径
    """
    if output_path is None:
        output_path = get_data_dir() / "mock_departments.yaml"

    data = {
        "departments": [dept.to_dict() for dept in departments]
    }

    save_yaml(data, output_path)
    return output_path


def save_nurses_yaml(nurses: List[Nurse], output_path: Optional[Path] = None) -> Path:
    """
    保存护士数据到 YAML 文件

    Args:
        nurses: Nurse 对象列表
        output_path: 输出路径

    Returns:
        实际保存的文件路径
    """
    if output_path is None:
        output_path = get_data_dir() / "mock_nurses.yaml"

    data = {
        "nurses": [nurse.to_dict() for nurse in nurses]
    }

    save_yaml(data, output_path)
    return output_path


def load_schedule_from_json(json_path: Path) -> Schedule:
    """
    从 JSON 文件加载排班结果

    Args:
        json_path: JSON 文件路径

    Returns:
        Schedule 对象
    """
    with open(json_path, "r", encoding="utf-8") as f:
        data = json.load(f)

    return Schedule.from_dict(data)


# 用于直接运行测试
if __name__ == "__main__":
    print("=" * 60)
    print("模拟数据生成器 - 测试")
    print("=" * 60)

    # 生成模拟数据
    departments, nurses, schedule = generate_mock_schedule_data(num_nurses=20, num_days=7)

    print(f"\n生成科室数: {len(departments)}")
    for dept in departments:
        print(f"  - {dept.name}: 需求{dept.night_shift_required}夜班/周, 最少{dept.min_staff_per_night}人/夜")

    print(f"\n生成护士数: {len(nurses)}")
    for nurse in nurses[:5]:
        print(f"  - {nurse.employee_id} {nurse.name} ({nurse.department}): 技能{','.join(nurse.skills[:2])}...")
    if len(nurses) > 5:
        print(f"  ... 还有 {len(nurses) - 5} 名护士")

    print(f"\n排程周期: {schedule.start_date} ~ {schedule.end_date}")
    print(f"排程ID: {schedule.schedule_id}")

    # 保存测试数据
    dept_path = save_departments_yaml(departments)
    nurse_path = save_nurses_yaml(nurses)
    schedule_path = save_schedule_result(schedule)

    print(f"\n已保存:")
    print(f"  - 科室数据: {dept_path}")
    print(f"  - 护士数据: {nurse_path}")
    print(f"  - 排班结果: {schedule_path}")

    print("\n" + "=" * 60)
    print("测试完成!")
    print("=" * 60)