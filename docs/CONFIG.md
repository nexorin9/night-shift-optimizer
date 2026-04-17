# 配置说明

## 配置文件概览

| 文件 | 路径 | 说明 |
|------|------|------|
| 科室配置 | `data/mock_departments.yaml` | 科室夜班需求 |
| 约束配置 | `data/constraints.yaml` | 排班约束规则 |
| 示例输入 | `data/sample_input.yaml` | 完整输入格式 |
| CLI 配置 | `~/.night-shift-config.json` | 用户级 CLI 配置 |
| Python 日志 | `src/python/logging_config.py` | 日志配置 |

## 科室配置 (YAML)

```yaml
departments:
  - name: 内科                    # 科室名称（唯一标识）
    night_shift_required: 7       # 每周夜班需求数
    min_staff_per_night: 3       # 每夜最低人数
    priority: 1                   # 优先级（1 最高，可选）
    required_skills:              # 夜班所需技能（可选）
      - 内科基础
      - 心电监护
```

### 字段说明

| 字段 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `name` | string | 是 | 科室名称，唯一标识 |
| `night_shift_required` | int | 是 | 每周夜班总需求数 |
| `min_staff_per_night` | int | 是 | 每夜最低值班人数 |
| `priority` | int | 否 | 优先级，1 最高，数字越大优先级越低 |
| `required_skills` | string[] | 否 | 夜班所需技能列表 |

## 护士配置 (YAML)

护士配置通常与科室配置在同一个文件中（见 `sample_input.yaml`）：

```yaml
nurses:
  - id: N001                      # 护士工号（唯一标识）
    name: 张三                    # 护士姓名
    department: 内科              # 所属科室
    skills:                       # 拥有的技能
      - 内科基础
      - 静脉穿刺
      - 心电监护
    max_nights_per_week: 5       # 每周最多夜班数
    preferred_nights:             # 偏好夜班（1=周一，可选）
      - 1
      - 2
      - 3
```

### 字段说明

| 字段 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `id` | string | 是 | 护士工号，唯一标识 |
| `name` | string | 是 | 护士姓名 |
| `department` | string | 是 | 所属科室 |
| `skills` | string[] | 否 | 拥有的技能列表 |
| `max_nights_per_week` | int | 否 | 每周最多夜班数，默认 5 |
| `preferred_nights` | int[] | 否 | 偏好夜班（1-7 代表周一到周日） |

## 约束配置 (YAML)

```yaml
# 排班约束规则
max_consecutive_nights: 3        # 单护士最多连续夜班数
max_nights_per_week: 5          # 单护士每周最多夜班数
min_rest_hours: 11               # 两班之间最少休息小时数
required_nurses_per_shift: 2     # 每班次最少护士数（全局）

# 科室技能要求（可选）
skill_required_for_dept:
  ICU:
    - 重症护理
    - 呼吸机操作
  儿科:
    - 新生儿护理
    - 儿童急救
```

### 约束类型

| 约束 | 类型 | 说明 |
|------|------|------|
| `max_consecutive_nights` | 硬约束 | 单护士最多连续 N 晚夜班 |
| `max_nights_per_week` | 硬约束 | 单护士每周最多 N 晚夜班 |
| `min_rest_hours` | 硬约束 | 两班之间至少休息 N 小时 |
| `required_nurses_per_shift` | 硬约束 | 每班次最少护士数 |
| `skill_required_for_dept` | 硬约束 | 各科室夜班所需技能 |

### 硬约束 vs 软约束

- **硬约束**：优化过程中必须满足，违反会导致解无效
- **软约束**：优化过程中尽量满足，违反会降低满意度分数

当前版本所有约束均为硬约束，未来版本可能引入软约束用于满意度计算。

## 优化参数配置

### 通过 CLI 参数

```bash
# 指定种群大小和迭代次数
night-shift optimize --input data/sample_input.yaml --pop-size 200 --generations 100

# 指定输出目录
night-shift optimize --input data/sample_input.yaml --output ./output

# 干运行（验证配置不执行优化）
night-shift optimize --input data/sample_input.yaml --dry-run

# 详细输出
night-shift optimize --input data/sample_input.yaml --verbose
```

### 通过 Python API

```python
from optimizer import ShiftSchedulingProblem
from pymoo.optimize import minimize

problem = ShiftSchedulingProblem(
    departments=departments,
    nurses=nurses,
    constraints=constraints,
    weights={
        'department_satisfaction': 0.4,
        'fairness': 0.3,
        'requirement_met': 0.3
    }
)

result = minimize(
    problem,
    algorithm=NSGA2(
        pop_size=200,
        n_gen=100
    ),
    seed=42,
    verbose=True
)
```

### 参数说明

| 参数 | 默认值 | 说明 |
|------|--------|------|
| `population_size` | 100 | 遗传算法种群大小 |
| `generations` | 50 | 迭代次数 |
| `seed` | 随机 | 随机种子，用于结果复现 |
| `weight.department_satisfaction` | 0.4 | 科室满意度权重 |
| `weight.fairness` | 0.3 | 公平性权重 |
| `weight.requirement_met` | 0.3 | 需求满足度权重 |

## CLI 用户配置 (~/.night-shift-config.json)

```json
{
  "api-url": "http://localhost:8000",
  "default-dept": "内科",
  "output-format": "table",
  "theme": "dark",
  "refresh-interval": 30
}
```

### 配置项说明

| 配置项 | 类型 | 默认值 | 说明 |
|--------|------|--------|------|
| `api-url` | string | `http://localhost:8000` | FastAPI 服务地址 |
| `default-dept` | string | - | 默认科室筛选 |
| `output-format` | string | `table` | 默认输出格式 (table/json) |
| `theme` | string | `dark` | CLI 主题 (dark/light) |
| `refresh-interval` | int | 30 | Web 自动刷新间隔（秒） |

### CLI 配置命令

```bash
# 设置 API 地址
night-shift config set api-url http://localhost:8000

# 查看当前配置
night-shift config show

# 重置为默认配置
night-shift config reset
```

## 环境变量

| 变量名 | 默认值 | 说明 |
|--------|--------|------|
| `NIGHTSHIFT_API_URL` | `http://localhost:8000` | API 服务地址 |
| `NIGHTSHIFT_LOG_LEVEL` | `INFO` | 日志级别 |
| `NIGHTSHIFT_PORT` | `8000` | FastAPI 服务端口 |
| `NIGHTSHIFT_NODE_PORT` | `3000` | Express 服务端口 |

## 配置文件优先级

配置按以下优先级生效（后者覆盖前者）：

1. 系统默认值（代码中硬编码）
2. `data/constraints.yaml`
3. 环境变量
4. CLI 参数 `--config` 指定文件
5. `~/.night-shift-config.json`（仅 CLI）

## 配置验证

系统启动时会验证配置：

- 科室数量 > 0
- 护士数量 > 0
- 每科室 `min_staff_per_night` >= 1
- 每科室 `night_shift_required` >= `min_staff_per_night`
- 护士 `max_nights_per_week` >= `min_staff_per_night`
- 约束值 > 0

验证失败会输出错误信息并退出。

## 配置示例

### 最小配置

```yaml
departments:
  - name: 内科
    night_shift_required: 3
    min_staff_per_night: 1
```

### 完整配置

见 `data/sample_input.yaml`