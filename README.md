# 护士夜班多目标博弈排程优化系统

## 项目简介

本系统将医院各科室夜班排班需求建模为多方博弈问题，使用 **NSGA-II（多目标遗传算法）** 求解帕累托最优分配方案，在满足约束条件下最大化整体满意度。

系统核心价值：
- **多科室公平协调**：将各科室夜班需求建模为多方博弈，避免手工排班的偏向性
- **多目标优化**：同时考虑科室满意度、分配公平性、需求满足度
- **帕累托前沿**：输出多个非支配解，供人事科权衡选择
- **可视化决策**：CLI 彩色报告 + Web 可视化看板 + 大屏展示

适用场景：
- 护士长月度排班决策
- 人事科跨科室夜班协调
- 护理部排班规则演练

## 核心功能

### 1. NSGA-II 多目标优化
- 决策变量：`X[i][d]` = 护士 i 是否分配到科室 d 的夜班
- 目标函数：
  - **科室满意度**：实际分配与需求匹配度
  - **分配公平性**：基于 Gini 系数的夜班均衡度
  - **需求满足度**：各科室夜班需求完成比例
- 输出：帕累托前沿解集（非支配解）

### 2. 约束引擎
- 最多连续 N 晚夜班
- 两班之间最少休息时间
- 夜班所需技能匹配
- 各科室最低人数要求

### 3. CLI 彩色报告
- 帕累托前沿表格
- 科室满意度卡片
- 护士排名表
- 公平性指数可视化
- 冲突警告提示

### 4. Web 可视化看板
- 帕累托前沿散点图（D3.js）
- 科室满意度雷达图
- 满意度排名表格
- 方案详情面板
- 支持搜索、排序、CSV 导出

### 5. 大屏展示
- 大字体满意度排名（TOP5）
- 公平性仪表盘
- 帕累托前沿简图
- 自动轮播（30秒切换）
- Fullscreen API 全屏

### 6. 灵敏度分析
- 参数网格扫描
- 权重敏感性分析
- 影响因子报告

## 技术栈

| 层级 | 技术 | 说明 |
|------|------|------|
| 优化引擎 | Python 3.10+ / pymoo | NSGA-II 多目标遗传算法 |
| API 服务 | FastAPI / uvicorn | 高性能 Python Web 框架 |
| CLI 工具 | TypeScript / Node.js | commander.js 命令行 |
| API 代理 | Express.js | 跨域支持和负载均衡 |
| 可视化 | D3.js | 数据驱动文档 |
| 图表 | Chart.js / Plotly | Python 图表生成 |

## 快速开始

### 环境要求

- Python 3.10+
- Node.js 18+
- npm 或 yarn

### 安装步骤

```bash
# 1. 克隆项目
git clone <repository-url>
cd night-shift-optimizer

# 2. 安装 Python 依赖
cd src/python
pip install -r requirements.txt

# 3. 安装 Node.js 依赖
cd src/typescript
npm install

# 4. 编译 TypeScript
npm run build
```

### 下载独立可执行文件（Windows）

如果不想配置 Node.js 环境，可以下载预编译的独立可执行文件：

| 平台 | 文件 | 说明 |
|------|------|------|
| Windows | `dist/night-shift.exe` | Windows x64 可执行文件，双击即可运行 |

下载后直接运行 `./dist/night-shift.exe --help` 即可使用。

### 三步完成优化

```bash
# 步骤 1：启动 Python API 服务
cd src/python
uvicorn api_server:app --host 0.0.0.0 --port 8000 &
# 或使用 Python CLI
python main.py --input ../../data/sample_input.yaml --output ../../data/output

# 步骤 2：使用 CLI 优化
cd src/typescript
npx ts-node src/cli.ts optimize --input ../../data/sample_input.yaml

# 步骤 3：查看满意度报告
npx ts-node src/cli.ts satisfaction --format table
```

### 启动 Web 服务

```bash
# 终端 1：启动 Python API
cd src/python
uvicorn api_server:app --host 0.0.0.0 --port 8000

# 终端 2：启动 Express 代理
cd src/typescript
npx ts-node src/server.ts

# 浏览器访问
open http://localhost:3000
```

### 访问大屏展示

```
http://localhost:3000/bigscreen.html
```

## 项目结构

```
night-shift-optimizer/
├── buymeacoffee.png              # 打赏图片
├── LICENSE                       # MIT 许可证
├── README.md                     # 本文件
├── .gitignore                    # Git 忽略配置
├── data/                         # 数据目录
│   ├── constraints.yaml          # 约束配置
│   ├── mock_departments.yaml     # 科室模拟数据
│   ├── sample_input.yaml         # 完整输入示例
│   └── output/                   # 输出结果目录
│       ├── schedule_*.json       # 排班结果
│       ├── pareto_front.json     # 帕累托前沿
│       └── satisfaction_*.json   # 满意度报告
├── docs/                         # 文档目录
│   ├── ARCHITECTURE.md           # 系统架构
│   ├── API.md                    # API 文档
│   └── CONFIG.md                # 配置说明
├── src/
│   ├── python/                   # Python 后端
│   │   ├── __init__.py
│   │   ├── api_server.py         # FastAPI 服务
│   │   ├── cli_config_example.yaml
│   │   ├── constraints.py        # 约束引擎
│   │   ├── data_loader.py        # 数据加载
│   │   ├── export.py             # 导出功能
│   │   ├── logs/.gitkeep
│   │   ├── logging_config.py     # 日志配置
│   │   ├── main.py               # Python CLI 入口
│   │   ├── models.py             # 数据模型
│   │   ├── optimizer.py          # NSGA-II 优化器
│   │   ├── pyproject.toml
│   │   ├── requirements.txt
│   │   ├── satisfaction.py       # 满意度引擎
│   │   └── sensitivity.py       # 灵敏度分析
│   └── typescript/              # TypeScript 前端/CLI
│       ├── package.json
│       ├── tsconfig.json
│       ├── .eslintrc.json
│       ├── .prettierrc
│       ├── public/              # Web 静态资源
│       │   ├── index.html
│       │   ├── styles.css
│       │   ├── app.js
│       │   ├── bigscreen.html
│       │   ├── bigscreen.css
│       │   ├── bigscreen_app.js
│       │   ├── pareto_chart.js
│       │   ├── radar_chart.js
│       │   └── ranking_table.js
│       ├── completion/          # Shell 补全
│       │   └── install.sh
│       └── src/
│           ├── cli.ts            # CLI 主程序
│           ├── cli.ts            # CLI 主程序（合并版）
│           ├── api_client.ts     # API 客户端
│           ├── commands/
│           │   ├── config.ts     # 配置管理
│           │   └── satisfaction.ts # 满意度命令
│           ├── completion.ts     # 补全生成
│           ├── reporters.ts       # 彩色报告
│           ├── server.ts         # Express 服务器
│           ├── logger.ts         # 日志模块
│           └── types.ts          # 类型定义
└── tests/                       # 测试目录
    ├── test_optimizer.py         # Python 测试
    └── output/                  # 测试输出
```

## CLI 命令参考

```bash
# 优化排班
night-shift optimize --input data/sample_input.yaml
night-shift optimize --input data/sample_input.yaml --pop-size 200 --generations 100

# 查看帕累托解
night-shift solutions
night-shift solutions --format json
night-shift solutions --sort-by department_satisfaction

# 查看满意度报告
night-shift satisfaction
night-shift satisfaction --dept 内科
night-shift satisfaction --format json

# 启动 API 服务器
night-shift serve
night-shift serve --port 3000

# 健康检查
night-shift health

# 配置管理
night-shift config set api-url http://localhost:8000
night-shift config show
night-shift config reset

# 灵敏度分析
night-shift optimize --sensitivity --weight-step 0.1

# 干运行（验证配置）
night-shift optimize --input data/sample_input.yaml --dry-run

# 详细输出
night-shift optimize --input data/sample_input.yaml --verbose

# 安装 Shell 补全
night-shift completion --install bash
night-shift completion --install zsh
```

## 算法说明

### NSGA-II 多目标优化

NSGA-II（Non-dominated Sorting Genetic Algorithm II）是一种多目标遗传算法，核心思想：

1. **非支配排序**：将种群分为多个前沿层（Pareto 前沿）
2. **拥挤度距离**：保持解的多样性
3. **精英保留**：保留优秀解进入下一代

### 决策变量编码

```
X[i][d] = 1  如果护士 i 被分配到科室 d 的夜班
X[i][d] = 0  否则
```

其中 i ∈ [0, n_nurses)，d ∈ [0, n_departments)

### 目标函数

| 目标 | 优化方向 | 计算方式 |
|------|----------|----------|
| 科室满意度 | 最大化 | 1 - Σ|实际分配 - 需求|/总需求 |
| 公平性 | 最大化 | 1 - Gini系数(每位护士夜班次数) |
| 需求满足度 | 最大化 | Σ实际分配/Σ需求 |

### 帕累托最优

一个解被称为「帕累托最优」当且仅当：不存在另一个解在所有目标上都不差，且至少在一个目标上更优。

帕累托前沿上的解互不支配，用户可根据偏好选择。

## 配置说明

详见 [docs/CONFIG.md](docs/CONFIG.md)

### 科室配置示例

```yaml
departments:
  - name: 内科
    night_shift_required: 7
    min_staff_per_night: 3
    required_skills:
      - 内科基础
```

### 约束配置示例

```yaml
constraints:
  max_consecutive_nights: 3
  min_rest_hours: 11
  max_nights_per_week: 5
```

## API 文档

详见 [docs/API.md](docs/API.md)

### 主要端点

| 端点 | 方法 | 说明 |
|------|------|------|
| `/api/health` | GET | 健康检查 |
| `/api/metrics` | GET | 运行指标 |
| `/api/optimize` | POST | 执行优化 |
| `/api/solutions` | GET | 获取帕累托解 |
| `/api/satisfaction` | GET | 获取满意度报告 |

## 系统架构

详见 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)

## 常见问题

### Q: 优化结果为空怎么办？
检查输入数据，确保：
- 护士总数足够满足所有科室需求
- 约束配置合理（如 max_nights_per_week 不要过小）

### Q: 如何提高优化质量？
- 增加种群大小 `--pop-size 200`
- 增加迭代次数 `--generations 100`
- 调整目标权重

### Q: 如何处理特殊排班需求？
在 `constraints.yaml` 中添加自定义约束，或使用 `sample_input.yaml` 中的 `preferred_nights` 字段指定护士偏好。

### Q: 支持多语言吗？
当前版本仅支持中文。英文文档由系统在 Phase 6 自动生成。

## License

MIT License - 详见 [LICENSE](LICENSE) 文件

---

## 支持作者

如果您觉得这个项目对您有帮助，欢迎打赏支持！
Wechat:gdgdmp
![Buy Me a Coffee](buymeacoffee.png)

**Buy me a coffee (crypto)**

| 币种 | 地址 |
|------|------|
| BTC | `bc1qc0f5tv577z7yt59tw8sqaq3tey98xehy32frzd` |
| ETH / USDT | `0x3b7b6c47491e4778157f0756102f134d05070704` |
| SOL | `6Xuk373zc6x6XWcAAuqvbWW92zabJdCmN3CSwpsVM6sd` |