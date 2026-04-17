# Nurse Night Shift Multi-Objective Game-Theoretic Scheduling Optimizer

## Project Overview

This system models night shift scheduling requirements across hospital departments as a multi-player game problem, using **NSGA-II (Multi-Objective Genetic Algorithm)** to find Pareto-optimal allocation solutions that maximize overall satisfaction under constraints.

Core Value:
- **Multi-Department Fair Coordination**: Models night shift requirements as a multi-player game, avoiding biases in manual scheduling
- **Multi-Objective Optimization**: Simultaneously considers department satisfaction, allocation fairness, and requirement fulfillment
- **Pareto Frontier**: Outputs multiple non-dominated solutions for HR department to evaluate and choose
- **Visual Decision Support**: CLI color reports + Web visualization dashboard + Big screen display

Applicable Scenarios:
- Monthly shift scheduling decisions by head nurses
- Cross-department night shift coordination by HR
- Scheduling rule simulation by Nursing Department

## Core Features

### 1. NSGA-II Multi-Objective Optimization
- Decision variable: `X[i][d]` = whether nurse i is assigned to night shift at department d
- Objective functions:
  - **Department Satisfaction**: Match between actual allocation and requirements
  - **Allocation Fairness**: Night shift balance based on Gini coefficient
  - **Requirement Fulfillment**: Proportion of night shift requirements met for each department
- Output: Pareto frontier solution set (non-dominated solutions)

### 2. Constraint Engine
- Maximum N consecutive nights
- Minimum rest time between shifts
- Required skill matching for night shifts
- Minimum staffing requirements per department

### 3. CLI Color Reports
- Pareto frontier table
- Department satisfaction cards
- Nurse ranking table
- Fairness index visualization
- Conflict warning alerts

### 4. Web Visualization Dashboard
- Pareto frontier scatter plot (D3.js)
- Department satisfaction radar chart
- Satisfaction ranking table
- Solution detail panel
- Support for search, sorting, CSV export

### 5. Big Screen Display
- Large-font satisfaction ranking (TOP5)
- Fairness dashboard
- Pareto frontier mini chart
- Auto-rotation (30 second切换)
- Fullscreen API support

### 6. Sensitivity Analysis
- Parameter grid scan
- Weight sensitivity analysis
- Impact factor report

## Tech Stack

| Layer | Technology | Description |
|-------|------------|-------------|
| Optimization Engine | Python 3.10+ / pymoo | NSGA-II Multi-Objective Genetic Algorithm |
| API Service | FastAPI / uvicorn | High-performance Python Web framework |
| CLI Tool | TypeScript / Node.js | commander.js CLI |
| API Proxy | Express.js | CORS support and load balancing |
| Visualization | D3.js | Data-driven documents |
| Charts | Chart.js / Plotly | Python chart generation |

## Quick Start

### Requirements

- Python 3.10+
- Node.js 18+
- npm or yarn

### Installation

```bash
# 1. Clone the project
git clone <repository-url>
cd night-shift-optimizer

# 2. Install Python dependencies
cd src/python
pip install -r requirements.txt

# 3. Install Node.js dependencies
cd src/typescript
npm install

# 4. Build TypeScript
npm run build
```

### Download Standalone Executable (Windows)

If you don't want to configure Node.js environment, you can download pre-built standalone executable:

| Platform | File | Description |
|----------|------|-------------|
| Windows | `dist/night-shift.exe` | Windows x64 executable, double-click to run |

After downloading, run `./dist/night-shift.exe --help` to use.

### Three Steps to Optimize

```bash
# Step 1: Start Python API service
cd src/python
uvicorn api_server:app --host 0.0.0.0 --port 8000 &
# Or use Python CLI
python main.py --input ../../data/sample_input.yaml --output ../../data/output

# Step 2: Use CLI to optimize
cd src/typescript
npx ts-node src/cli.ts optimize --input ../../data/sample_input.yaml

# Step 3: View satisfaction report
npx ts-node src/cli.ts satisfaction --format table
```

### Start Web Service

```bash
# Terminal 1: Start Python API
cd src/python
uvicorn api_server:app --host 0.0.0.0 --port 8000

# Terminal 2: Start Express proxy
cd src/typescript
npx ts-node src/server.ts

# Browser access
open http://localhost:3000
```

### Access Big Screen Display

```
http://localhost:3000/bigscreen.html
```

## Project Structure

```
night-shift-optimizer/
├── buymeacoffee.png              # Donation image
├── LICENSE                       # MIT License
├── README.md                     # This file
├── README_EN.md                  # English version
├── .gitignore                    # Git ignore config
├── data/                         # Data directory
│   ├── constraints.yaml          # Constraint config
│   ├── mock_departments.yaml     # Department mock data
│   ├── sample_input.yaml         # Complete input example
│   └── output/                   # Output directory
│       ├── schedule_*.json       # Scheduling results
│       ├── pareto_front.json     # Pareto frontier
│       └── satisfaction_*.json   # Satisfaction reports
├── docs/                         # Documentation
│   ├── ARCHITECTURE.md           # System architecture
│   ├── API.md                    # API documentation
│   └── CONFIG.md                # Configuration guide
├── src/
│   ├── python/                   # Python backend
│   │   ├── __init__.py
│   │   ├── api_server.py         # FastAPI service
│   │   ├── cli_config_example.yaml
│   │   ├── constraints.py        # Constraint engine
│   │   ├── data_loader.py        # Data loader
│   │   ├── export.py             # Export functionality
│   │   ├── logs/.gitkeep
│   │   ├── logging_config.py     # Logging config
│   │   ├── main.py               # Python CLI entry
│   │   ├── models.py             # Data models
│   │   ├── optimizer.py          # NSGA-II optimizer
│   │   ├── pyproject.toml
│   │   ├── requirements.txt
│   │   ├── satisfaction.py       # Satisfaction engine
│   │   └── sensitivity.py       # Sensitivity analysis
│   └── typescript/              # TypeScript frontend/CLI
│       ├── package.json
│       ├── tsconfig.json
│       ├── .eslintrc.json
│       ├── .prettierrc
│       ├── public/              # Web static resources
│       │   ├── index.html
│       │   ├── styles.css
│       │   ├── app.js
│       │   ├── bigscreen.html
│       │   ├── bigscreen.css
│       │   ├── bigscreen_app.js
│       │   ├── pareto_chart.js
│       │   ├── radar_chart.js
│       │   └── ranking_table.js
│       ├── completion/          # Shell completion
│       │   └── install.sh
│       └── src/
│           ├── cli.ts            # CLI main program
│           ├── cli.ts            # CLI main program (merged version)
│           ├── api_client.ts     # API client
│           ├── commands/
│           │   ├── config.ts     # Config management
│           │   └── satisfaction.ts # Satisfaction command
│           ├── completion.ts     # Completion generation
│           ├── reporters.ts       # Color reports
│           ├── server.ts         # Express server
│           ├── logger.ts         # Logger module
│           └── types.ts          # Type definitions
└── tests/                       # Test directory
    ├── test_optimizer.py         # Python tests
    └── output/                  # Test output
```

## CLI Command Reference

```bash
# Optimize scheduling
night-shift optimize --input data/sample_input.yaml
night-shift optimize --input data/sample_input.yaml --pop-size 200 --generations 100

# View Pareto solutions
night-shift solutions
night-shift solutions --format json
night-shift solutions --sort-by department_satisfaction

# View satisfaction report
night-shift satisfaction
night-shift satisfaction --dept 内科
night-shift satisfaction --format json

# Start API server
night-shift serve
night-shift serve --port 3000

# Health check
night-shift health

# Config management
night-shift config set api-url http://localhost:8000
night-shift config show
night-shift config reset

# Sensitivity analysis
night-shift optimize --sensitivity --weight-step 0.1

# Dry run (validate config)
night-shift optimize --input data/sample_input.yaml --dry-run

# Verbose output
night-shift optimize --input data/sample_input.yaml --verbose

# Install Shell completion
night-shift completion --install bash
night-shift completion --install zsh
```

## Algorithm Description

### NSGA-II Multi-Objective Optimization

NSGA-II (Non-dominated Sorting Genetic Algorithm II) is a multi-objective genetic algorithm with core concepts:

1. **Non-dominated Sorting**: Divides population into multiple frontier layers (Pareto frontier)
2. **Crowding Distance**: Maintains solution diversity
3. **Elitism Preservation**: Retains excellent solutions into next generation

### Decision Variable Encoding

```
X[i][d] = 1  if nurse i is assigned to night shift at department d
X[i][d] = 0  otherwise
```

Where i ∈ [0, n_nurses), d ∈ [0, n_departments)

### Objective Functions

| Objective | Optimization Direction | Calculation |
|-----------|------------------------|-------------|
| Department Satisfaction | Maximize | 1 - Σ|actual - required|/total_requirements |
| Fairness | Maximize | 1 - Gini_coefficient(nurse_night_shifts) |
| Requirement Fulfillment | Maximize | Σactual / Σrequired |

### Pareto Optimality

A solution is called "Pareto optimal" if and only if: there is no other solution that is no worse in all objectives and strictly better in at least one objective.

Solutions on the Pareto frontier do not dominate each other; users can choose based on their preferences.

## Configuration Guide

See [docs/CONFIG.md](docs/CONFIG.md)

### Department Configuration Example

```yaml
departments:
  - name: Internal Medicine
    night_shift_required: 7
    min_staff_per_night: 3
    required_skills:
      - Internal Medicine Basics
```

### Constraint Configuration Example

```yaml
constraints:
  max_consecutive_nights: 3
  min_rest_hours: 11
  max_nights_per_week: 5
```

## API Documentation

See [docs/API.md](docs/API.md)

### Main Endpoints

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/health` | GET | Health check |
| `/api/metrics` | GET | Runtime metrics |
| `/api/optimize` | POST | Execute optimization |
| `/api/solutions` | GET | Get Pareto solutions |
| `/api/satisfaction` | GET | Get satisfaction report |

## System Architecture

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)

## FAQ

### Q: What to do if optimization returns empty results?
Check input data, ensure:
- Total number of nurses is sufficient to meet all department requirements
- Constraint configuration is reasonable (e.g., max_nights_per_week is not too small)

### Q: How to improve optimization quality?
- Increase population size `--pop-size 200`
- Increase iteration count `--generations 100`
- Adjust objective weights

### Q: How to handle special scheduling requirements?
Add custom constraints in `constraints.yaml`, or use the `preferred_nights` field in `sample_input.yaml` to specify nurse preferences.

### Q: Is multilingual support available?
Current version supports Chinese only. English documentation is automatically generated by the system in Phase 6.

## License

MIT License - See [LICENSE](LICENSE) file
