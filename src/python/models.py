"""
排班系统核心数据模型
定义 Nurse、Department、Shift、Schedule 等核心数据类
"""

from dataclasses import dataclass, field
from datetime import date, datetime
from typing import List, Optional, Dict, Any


@dataclass
class Nurse:
    """护士数据模型"""
    employee_id: str           # 工号
    name: str                  # 姓名
    department: str            # 科室
    skills: List[str] = field(default_factory=list)  # 技能列表
    max_nights_per_week: int = 5  # 每周最多夜班数

    def to_dict(self) -> Dict[str, Any]:
        """序列化为字典"""
        return {
            "employee_id": self.employee_id,
            "name": self.name,
            "department": self.department,
            "skills": self.skills,
            "max_nights_per_week": self.max_nights_per_week,
        }

    @classmethod
    def from_dict(cls, data: Dict[str, Any]) -> "Nurse":
        """从字典反序列化"""
        return cls(
            employee_id=data["employee_id"],
            name=data["name"],
            department=data["department"],
            skills=data.get("skills", []),
            max_nights_per_week=data.get("max_nights_per_week", 5),
        )


@dataclass
class Department:
    """科室数据模型"""
    name: str                  # 科室名
    night_shift_required: int   # 夜班需求数
    min_staff_per_night: int = 2  # 每夜最低人数

    def to_dict(self) -> Dict[str, Any]:
        """序列化为字典"""
        return {
            "name": self.name,
            "night_shift_required": self.night_shift_required,
            "min_staff_per_night": self.min_staff_per_night,
        }

    @classmethod
    def from_dict(cls, data: Dict[str, Any]) -> "Department":
        """从字典反序列化"""
        return cls(
            name=data["name"],
            night_shift_required=data["night_shift_required"],
            min_staff_per_night=data.get("min_staff_per_night", 2),
        )


@dataclass
class Shift:
    """夜班班次数据模型"""
    shift_date: str            # 日期 (YYYY-MM-DD)
    department: str            # 科室
    assigned_nurses: List[str] = field(default_factory=list)  # 已分配护士工号列表

    def to_dict(self) -> Dict[str, Any]:
        """序列化为字典"""
        return {
            "shift_date": self.shift_date,
            "department": self.department,
            "assigned_nurses": self.assigned_nurses,
        }

    @classmethod
    def from_dict(cls, data: Dict[str, Any]) -> "Shift":
        """从字典反序列化"""
        return cls(
            shift_date=data["shift_date"],
            department=data["department"],
            assigned_nurses=data.get("assigned_nurses", []),
        )


@dataclass
class Schedule:
    """
    排程结果数据模型
    包含完整分配矩阵和元数据
    """
    schedule_id: str = ""                    # 排程唯一标识
    start_date: str = ""                     # 开始日期
    end_date: str = ""                       # 结束日期
    shifts: List[Shift] = field(default_factory=list)  # 班次列表
    nurse_assignments: Dict[str, List[str]] = field(default_factory=dict)  # 护士->班次映射
    department_assignments: Dict[str, List[str]] = field(default_factory=dict)  # 科室->护士映射
    created_at: str = ""                     # 创建时间

    def to_dict(self) -> Dict[str, Any]:
        """序列化为字典"""
        return {
            "schedule_id": self.schedule_id,
            "start_date": self.start_date,
            "end_date": self.end_date,
            "shifts": [s.to_dict() for s in self.shifts],
            "nurse_assignments": self.nurse_assignments,
            "department_assignments": self.department_assignments,
            "created_at": self.created_at,
        }

    @classmethod
    def from_dict(cls, data: Dict[str, Any]) -> "Schedule":
        """从字典反序列化"""
        shifts = [Shift.from_dict(s) for s in data.get("shifts", [])]
        return cls(
            schedule_id=data.get("schedule_id", ""),
            start_date=data.get("start_date", ""),
            end_date=data.get("end_date", ""),
            shifts=shifts,
            nurse_assignments=data.get("nurse_assignments", {}),
            department_assignments=data.get("department_assignments", {}),
            created_at=data.get("created_at", ""),
        )

    def get_assignment_matrix(self) -> List[List[int]]:
        """
        获取分配矩阵
        返回二维列表: matrix[nurse_idx][dept_idx] = 1 if assigned, else 0
        用于优化算法
        """
        # 构建护士和科室索引映射
        nurse_list = list(self.nurse_assignments.keys())
        dept_list = list(self.department_assignments.keys())

        matrix = []
        for nurse_id in nurse_list:
            row = []
            for dept_name in dept_list:
                # 检查该护士是否被分配到该科室的夜班
                assigned_depts = self.nurse_assignments.get(nurse_id, [])
                row.append(1 if dept_name in assigned_depts else 0)
            matrix.append(row)

        return matrix

    def add_shift_assignment(self, nurse_id: str, dept_name: str, shift_date: str):
        """添加护士到班次分配"""
        # 添加到 nurse_assignments
        if nurse_id not in self.nurse_assignments:
            self.nurse_assignments[nurse_id] = []
        if dept_name not in self.nurse_assignments[nurse_id]:
            self.nurse_assignments[nurse_id].append(dept_name)

        # 添加到 department_assignments
        if dept_name not in self.department_assignments:
            self.department_assignments[dept_name] = []
        if nurse_id not in self.department_assignments[dept_name]:
            self.department_assignments[dept_name].append(nurse_id)

        # 添加到 shifts
        shift = Shift(shift_date=shift_date, department=dept_name)
        if shift not in self.shifts:
            self.shifts.append(shift)
        if nurse_id not in shift.assigned_nurses:
            shift.assigned_nurses.append(nurse_id)


@dataclass
class ParetoSolution:
    """
    帕累托最优解
    用于 NSGA-II 优化结果
    """
    solution_id: str = ""
    objectives: Dict[str, float] = field(default_factory=dict)  # 目标函数值
    assignments: Dict[str, List[str]] = field(default_factory=dict)  # 分配方案
    department_satisfaction: Dict[str, float] = field(default_factory=dict)  # 科室满意度
    fairness_score: float = 0.0  # 公平性得分

    def to_dict(self) -> Dict[str, Any]:
        """序列化为字典"""
        return {
            "solution_id": self.solution_id,
            "objectives": self.objectives,
            "assignments": self.assignments,
            "department_satisfaction": self.department_satisfaction,
            "fairness_score": self.fairness_score,
        }

    @classmethod
    def from_dict(cls, data: Dict[str, Any]) -> "ParetoSolution":
        """从字典反序列化"""
        return cls(
            solution_id=data.get("solution_id", ""),
            objectives=data.get("objectives", {}),
            assignments=data.get("assignments", {}),
            department_satisfaction=data.get("department_satisfaction", {}),
            fairness_score=data.get("fairness_score", 0.0),
        )


@dataclass
class SatisfactionReport:
    """
    满意度报告
    包含所有科室和护士的满意度评分
    """
    report_id: str = ""
    generated_at: str = ""
    department_scores: Dict[str, float] = field(default_factory=dict)
    nurse_scores: Dict[str, float] = field(default_factory=dict)
    fairness_index: float = 0.0
    overall_score: float = 0.0

    def to_dict(self) -> Dict[str, Any]:
        """序列化为字典"""
        return {
            "report_id": self.report_id,
            "generated_at": self.generated_at,
            "department_scores": self.department_scores,
            "nurse_scores": self.nurse_scores,
            "fairness_index": self.fairness_index,
            "overall_score": self.overall_score,
        }

    @classmethod
    def from_dict(cls, data: Dict[str, Any]) -> "SatisfactionReport":
        """从字典反序列化"""
        return cls(
            report_id=data.get("report_id", ""),
            generated_at=data.get("generated_at", ""),
            department_scores=data.get("department_scores", {}),
            nurse_scores=data.get("nurse_scores", {}),
            fairness_index=data.get("fairness_index", 0.0),
            overall_score=data.get("overall_score", 0.0),
        )
