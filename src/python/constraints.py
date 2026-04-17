"""
夜班排班约束引擎
将护士夜班排班约束建模为可执行验证函数
"""

import yaml
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from typing import List, Dict, Any, Optional, Tuple
from pathlib import Path

from models import Nurse, Department, Shift, Schedule


@dataclass
class ConstraintConfig:
    """约束配置"""
    max_consecutive_nights: int = 3          # 最多连续夜班天数
    min_rest_hours: int = 11                 # 班次间最少休息小时数
    max_nights_per_week: int = 5            # 每周最多夜班数（默认值，可被护士个性化覆盖）
    required_nurses_per_shift: int = 2      # 每个夜班最少护士数
    skill_required_for_dept: Dict[str, List[str]] = field(default_factory=dict)  # 科室必需技能

    @classmethod
    def from_dict(cls, data: Dict[str, Any]) -> "ConstraintConfig":
        """从字典反序列化"""
        return cls(
            max_consecutive_nights=data.get("max_consecutive_nights", 3),
            min_rest_hours=data.get("min_rest_hours", 11),
            max_nights_per_week=data.get("max_nights_per_week", 5),
            required_nurses_per_shift=data.get("required_nurses_per_shift", 2),
            skill_required_for_dept=data.get("skill_required_for_dept", {}),
        )

    def to_dict(self) -> Dict[str, Any]:
        """序列化为字典"""
        return {
            "max_consecutive_nights": self.max_consecutive_nights,
            "min_rest_hours": self.min_rest_hours,
            "max_nights_per_week": self.max_nights_per_week,
            "required_nurses_per_shift": self.required_nurses_per_shift,
            "skill_required_for_dept": self.skill_required_for_dept,
        }


class ConstraintViolation:
    """约束违反记录"""
    def __init__(self, constraint_name: str, message: str, details: Optional[Dict[str, Any]] = None):
        self.constraint_name = constraint_name
        self.message = message
        self.details = details or {}

    def to_dict(self) -> Dict[str, Any]:
        return {
            "constraint": self.constraint_name,
            "message": self.message,
            "details": self.details,
        }

    def __repr__(self) -> str:
        return f"[{self.constraint_name}] {self.message}"


class ConstraintEngine:
    """约束引擎"""

    def __init__(self, config: Optional[ConstraintConfig] = None):
        """
        初始化约束引擎

        Args:
            config: 约束配置，默认使用配置文件或默认值
        """
        self.config = config or self._load_default_config()

    def _load_default_config(self) -> ConstraintConfig:
        """从配置文件加载默认约束配置"""
        config_path = self._get_config_path()
        if config_path and config_path.exists():
            with open(config_path, "r", encoding="utf-8") as f:
                data = yaml.safe_load(f) or {}
            return ConstraintConfig.from_dict(data)
        return ConstraintConfig()

    def _get_config_path(self) -> Optional[Path]:
        """获取约束配置文件路径"""
        current_dir = Path(__file__).parent.parent.parent
        return current_dir / "data" / "constraints.yaml"

    def save_config(self, config_path: Optional[Path] = None) -> Path:
        """保存约束配置到文件"""
        if config_path is None:
            config_path = self._get_config_path()
        config_path.parent.mkdir(parents=True, exist_ok=True)
        with open(config_path, "w", encoding="utf-8") as f:
            yaml.dump(self.config.to_dict(), f, allow_unicode=True, default_flow_style=False)
        return config_path

    # ==================== 约束检查函数 ====================

    def check_max_consecutive_nights(
        self,
        nurse: Nurse,
        schedule: Schedule,
        max_consecutive: Optional[int] = None
    ) -> List[ConstraintViolation]:
        """
        检查护士夜班连续天数约束

        Args:
            nurse: 护士对象
            schedule: 排程结果
            max_consecutive: 最大连续夜班天数，默认使用配置值

        Returns:
            违反列表
        """
        violations = []
        if max_consecutive is None:
            max_consecutive = self.config.max_consecutive_nights

        # 获取该护士的分配记录
        assignments = schedule.nurse_assignments.get(nurse.employee_id, [])
        if not assignments:
            return violations

        # 按日期排序班次
        shift_dates = sorted([s.shift_date for s in schedule.shifts
                             if nurse.employee_id in s.assigned_nurses])

        if not shift_dates:
            return violations

        # 检查连续夜班
        consecutive_count = 1
        for i in range(1, len(shift_dates)):
            current = datetime.strptime(shift_dates[i], "%Y-%m-%d")
            previous = datetime.strptime(shift_dates[i - 1], "%Y-%m-%d")

            if (current - previous).days == 1:
                consecutive_count += 1
                if consecutive_count > max_consecutive:
                    violations.append(ConstraintViolation(
                        constraint_name="max_consecutive_nights",
                        message=f"护士 {nurse.name}({nurse.employee_id}) 连续 {consecutive_count} 天夜班，超过上限 {max_consecutive}",
                        details={
                            "nurse_id": nurse.employee_id,
                            "nurse_name": nurse.name,
                            "consecutive_days": consecutive_count,
                            "max_allowed": max_consecutive,
                            "shift_dates": shift_dates[max(0, i-max_consecutive):i+1],
                        }
                    ))
            else:
                consecutive_count = 1

        return violations

    def check_min_rest_hours(
        self,
        nurse: Nurse,
        schedule: Schedule,
        min_rest: Optional[int] = None
    ) -> List[ConstraintViolation]:
        """
        检查班次间最少休息时间约束

        Args:
            nurse: 护士对象
            schedule: 排程结果
            min_rest: 最少休息小时数，默认使用配置值

        Returns:
            违反列表
        """
        violations = []
        if min_rest is None:
            min_rest = self.config.min_rest_hours

        # 获取该护士的所有班次
        nurse_shifts = [s for s in schedule.shifts if nurse.employee_id in s.assigned_nurses]
        if len(nurse_shifts) < 2:
            return violations

        # 按日期时间排序
        sorted_shifts = sorted(nurse_shifts, key=lambda s: s.shift_date)

        for i in range(1, len(sorted_shifts)):
            # 假设夜班从 22:00 到次日 06:00
            prev_end = datetime.strptime(sorted_shifts[i-1].shift_date + " 06:00", "%Y-%m-%d %H:%M")
            curr_start = datetime.strptime(sorted_shifts[i].shift_date + " 22:00", "%Y-%m-%d %H:%M")

            rest_hours = (curr_start - prev_end).total_seconds() / 3600

            if rest_hours < min_rest:
                violations.append(ConstraintViolation(
                    constraint_name="min_rest_hours",
                    message=f"护士 {nurse.name}({nurse.employee_id}) 休息时间 {rest_hours:.1f} 小时，少于最低要求 {min_rest} 小时",
                    details={
                        "nurse_id": nurse.employee_id,
                        "nurse_name": nurse.name,
                        "rest_hours": rest_hours,
                        "min_required": min_rest,
                        "prev_shift_date": sorted_shifts[i-1].shift_date,
                        "curr_shift_date": sorted_shifts[i].shift_date,
                    }
                ))

        return violations

    def check_required_skill(
        self,
        nurse: Nurse,
        department: str,
    ) -> List[ConstraintViolation]:
        """
        检查护士是否具备夜班所需技能

        Args:
            nurse: 护士对象
            department: 科室名

        Returns:
            违反列表
        """
        violations = []

        required_skills = self.config.skill_required_for_dept.get(department, [])
        if not required_skills:
            return violations

        missing_skills = [skill for skill in required_skills if skill not in nurse.skills]
        if missing_skills:
            violations.append(ConstraintViolation(
                constraint_name="required_skill",
                message=f"护士 {nurse.name}({nurse.employee_id}) 缺少必需技能: {', '.join(missing_skills)}",
                details={
                    "nurse_id": nurse.employee_id,
                    "nurse_name": nurse.name,
                    "department": department,
                    "required_skills": required_skills,
                    "nurse_skills": nurse.skills,
                    "missing_skills": missing_skills,
                }
            ))

        return violations

    def check_department_coverage(
        self,
        department: Department,
        schedule: Schedule,
        min_staff: Optional[int] = None
    ) -> List[ConstraintViolation]:
        """
        检查科室最低人数约束

        Args:
            department: 科室对象
            schedule: 排程结果
            min_staff: 每夜最低人数，默认使用配置值

        Returns:
            违反列表
        """
        violations = []
        if min_staff is None:
            min_staff = department.min_staff_per_night

        # 获取该科室的所有班次
        dept_shifts = [s for s in schedule.shifts if s.department == department.name]

        for shift in dept_shifts:
            staff_count = len(shift.assigned_nurses)
            if staff_count < min_staff:
                violations.append(ConstraintViolation(
                    constraint_name="department_coverage",
                    message=f"科室 {department.name} 在 {shift.shift_date} 夜班只有 {staff_count} 人，少于最低要求 {min_staff} 人",
                    details={
                        "department": department.name,
                        "shift_date": shift.shift_date,
                        "current_staff": staff_count,
                        "min_required": min_staff,
                        "assigned_nurses": shift.assigned_nurses,
                    }
                ))

        return violations

    def check_nurse_max_nights_per_week(
        self,
        nurse: Nurse,
        schedule: Schedule,
        max_nights: Optional[int] = None
    ) -> List[ConstraintViolation]:
        """
        检查护士每周最多夜班数

        Args:
            nurse: 护士对象
            schedule: 排程结果
            max_nights: 每周最多夜班数，默认使用护士个性化值和配置值的较小者

        Returns:
            违反列表
        """
        violations = []
        if max_nights is None:
            max_nights = min(nurse.max_nights_per_week, self.config.max_nights_per_week)

        # 获取该护士的夜班次数
        night_shift_count = len([
            s for s in schedule.shifts
            if nurse.employee_id in s.assigned_nurses
        ])

        if night_shift_count > max_nights:
            violations.append(ConstraintViolation(
                constraint_name="max_nights_per_week",
                message=f"护士 {nurse.name}({nurse.employee_id}) 本周期夜班 {night_shift_count} 次，超过上限 {max_nights}",
                details={
                    "nurse_id": nurse.employee_id,
                    "nurse_name": nurse.name,
                    "night_shift_count": night_shift_count,
                    "max_allowed": max_nights,
                }
            ))

        return violations

    # ==================== 批量验证接口 ====================

    def validate_schedule(
        self,
        schedule: Schedule,
        nurses: List[Nurse],
        departments: List[Department],
        skip_skill_check: bool = False
    ) -> Tuple[bool, List[ConstraintViolation]]:
        """
        验证完整排程方案

        Args:
            schedule: 排程结果
            nurses: 护士列表
            departments: 科室列表
            skip_skill_check: 是否跳过技能检查（当分配未完成时）

        Returns:
            (是否通过, 违反列表)
        """
        all_violations = []

        # 构建护士和科室映射
        nurse_map = {n.employee_id: n for n in nurses}
        dept_map = {d.name: d for d in departments}

        # 1. 检查所有护士的连续夜班约束
        for nurse in nurses:
            all_violations.extend(self.check_max_consecutive_nights(nurse, schedule))

        # 2. 检查所有护士的最少休息时间约束
        for nurse in nurses:
            all_violations.extend(self.check_min_rest_hours(nurse, schedule))

        # 3. 检查护士每周最多夜班数
        for nurse in nurses:
            all_violations.extend(self.check_nurse_max_nights_per_week(nurse, schedule))

        # 4. 检查科室最低人数约束
        for department in departments:
            all_violations.extend(self.check_department_coverage(department, schedule))

        # 5. 检查技能匹配（如果分配已完成）
        if not skip_skill_check:
            for dept_name, nurse_ids in schedule.department_assignments.items():
                if dept_name not in dept_map:
                    continue
                for nurse_id in nurse_ids:
                    if nurse_id not in nurse_map:
                        continue
                    nurse = nurse_map[nurse_id]
                    all_violations.extend(self.check_required_skill(nurse, dept_name))

        return len(all_violations) == 0, all_violations

    def get_violations_summary(self, violations: List[ConstraintViolation]) -> Dict[str, int]:
        """获取违反统计摘要"""
        summary = {}
        for v in violations:
            summary[v.constraint_name] = summary.get(v.constraint_name, 0) + 1
        return summary


def create_default_constraints_yaml(output_path: Optional[Path] = None) -> Path:
    """
    创建默认约束配置文件

    Args:
        output_path: 输出路径

    Returns:
        实际保存的文件路径
    """
    if output_path is None:
        current_dir = Path(__file__).parent.parent.parent
        output_path = current_dir / "data" / "constraints.yaml"

    output_path.parent.mkdir(parents=True, exist_ok=True)

    default_config = {
        "max_consecutive_nights": 3,
        "min_rest_hours": 11,
        "max_nights_per_week": 5,
        "required_nurses_per_shift": 2,
        "skill_required_for_dept": {
            "急诊科": ["急救", "心肺复苏"],
            "ICU": ["重症护理", "呼吸机操作"],
            "手术室": ["手术配合", "麻醉护理"],
            "儿科": ["新生儿护理", "儿童急救"],
            "妇产科": ["围产期护理", "新生儿护理"],
        }
    }

    with open(output_path, "w", encoding="utf-8") as f:
        yaml.dump(default_config, f, allow_unicode=True, default_flow_style=False)

    return output_path


# 用于直接运行测试
if __name__ == "__main__":
    print("=" * 60)
    print("约束引擎 - 测试")
    print("=" * 60)

    # 创建默认约束配置
    config_path = create_default_constraints_yaml()
    print(f"\n已创建默认约束配置: {config_path}")

    # 加载约束引擎
    engine = ConstraintEngine()
    print(f"\n约束配置:")
    print(f"  - 最大连续夜班: {engine.config.max_consecutive_nights} 天")
    print(f"  - 最少休息时间: {engine.config.min_rest_hours} 小时")
    print(f"  - 每周最多夜班: {engine.config.max_nights_per_week} 次")
    print(f"  - 每班最少护士: {engine.config.required_nurses_per_shift} 人")

    print("\n科室技能要求:")
    for dept, skills in engine.config.skill_required_for_dept.items():
        print(f"  - {dept}: {', '.join(skills)}")

    # 测试约束检查（使用模拟数据）
    from data_loader import generate_mock_schedule_data

    departments, nurses, schedule = generate_mock_schedule_data(num_nurses=5, num_days=7)

    print("\n" + "-" * 40)
    print("验证测试:")
    print("-" * 40)

    # 添加一些测试分配
    schedule.add_shift_assignment("N001", "内科", "2026-04-17")
    schedule.add_shift_assignment("N001", "内科", "2026-04-18")
    schedule.add_shift_assignment("N001", "内科", "2026-04-19")
    schedule.add_shift_assignment("N001", "内科", "2026-04-20")  # 超过连续限制

    # 验证
    is_valid, violations = engine.validate_schedule(schedule, nurses, departments)

    print(f"\n验证结果: {'通过' if is_valid else '未通过'}")
    if violations:
        print(f"违反数量: {len(violations)}")
        summary = engine.get_violations_summary(violations)
        print("违反统计:")
        for constraint, count in summary.items():
            print(f"  - {constraint}: {count}")
        print("\n详细违反:")
        for v in violations:
            print(f"  {v}")

    print("\n" + "=" * 60)
    print("测试完成!")
    print("=" * 60)