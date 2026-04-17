/**
 * CLI 彩色报告输出模块
 * 生成格式化的 CLI 输出：帕累托表格、满意度卡片、公平性条形图、冲突警告
 */

import chalk from 'chalk';
import { ParetoSolution, SatisfactionReport } from './types';

// ==================== 类型定义 ====================

/**
 * 科室满意度数据
 */
export interface DeptSatisfactionData {
  name: string;
  score: number;
  rank: number;
}

/**
 * 护士满意度数据
 */
export interface NurseSatisfactionData {
  name: string;
  employeeId: string;
  department: string;
  score: number;
  rank: number;
}

/**
 * 公平性条形图数据
 */
export interface FairnessBarData {
  label: string;
  value: number;
  maxValue: number;
}

// ==================== 辅助函数 ====================

/**
 * 进度条字符生成
 */
function generateBar(value: number, maxValue: number, width: number = 20): string {
  const filled = Math.round((value / maxValue) * width);
  const empty = width - filled;
  const filledChar = '█';
  const emptyChar = '░';
  return filledChar.repeat(filled) + emptyChar.repeat(empty);
}

/**
 * 百分比格式化
 */
function formatPercent(value: number): string {
  return (value * 100).toFixed(1) + '%';
}

/**
 * 满意度颜色映射（基于分数）
 */
function getScoreColor(score: number): chalk.Chalk {
  if (score >= 0.8) return chalk.green;
  if (score >= 0.6) return chalk.cyan;
  if (score >= 0.4) return chalk.yellow;
  return chalk.red;
}

/**
 * 满意度等级标签
 */
function getScoreLabel(score: number): string {
  if (score >= 0.8) return '优秀';
  if (score >= 0.6) return '良好';
  if (score >= 0.4) return '一般';
  return '较差';
}

// ==================== 主要报告函数 ====================

/**
 * 打印帕累托前沿 ASCII 表格
 */
export function printParetoTable(solutions: ParetoSolution[]): void {
  if (solutions.length === 0) {
    console.log(chalk.yellow('\n暂无帕累托解\n'));
    return;
  }

  console.log(chalk.cyan('\n╔══════════════════════════════════════════════════════════════════════════╗'));
  console.log(chalk.cyan('║                        帕累托最优解列表                                  ║'));
  console.log(chalk.cyan('╠══════════════════════════════════════════════════════════════════════════╣'));

  // 表头
  console.log(chalk.cyan('║ ') +
    chalk.white('ID').padEnd(12) +
    chalk.cyan(' │ ') +
    chalk.white('科室满意度').padEnd(10) +
    chalk.cyan(' │ ') +
    chalk.white('公平性得分').padEnd(10) +
    chalk.cyan(' │ ') +
    chalk.white('分配科室数').padEnd(8) +
    chalk.cyan(' │ ') +
    chalk.white('状态').padEnd(8) +
    chalk.cyan('║')
  );
  console.log(chalk.cyan('╠══════════════════════════════════════════════════════════════════════════╣'));

  // 数据行
  for (let i = 0; i < solutions.length; i++) {
    const sol = solutions[i];
    const deptCount = Object.keys(sol.assignments).length;
    const avgSatisfaction = Object.values(sol.department_satisfaction).reduce((a, b) => a + b, 0) /
      Math.max(Object.keys(sol.department_satisfaction).length, 1);
    const scoreColor = getScoreColor(avgSatisfaction);

    const row =
      chalk.white(sol.solution_id.substring(0, 12)).padEnd(12) +
      chalk.cyan(' │ ') +
      scoreColor(formatPercent(avgSatisfaction)).padEnd(10) +
      chalk.cyan(' │ ') +
      chalk.white(sol.fairness_score.toFixed(4)).padEnd(10) +
      chalk.cyan(' │ ') +
      chalk.white(String(deptCount)).padEnd(8) +
      chalk.cyan(' │ ') +
      (i === 0 ? chalk.green('★ 推荐').padEnd(8) : chalk.gray('○ 备选'.padEnd(8))) +
      chalk.cyan('║');

    console.log(row);
  }

  console.log(chalk.cyan('╚══════════════════════════════════════════════════════════════════════════╝'));

  // 图例说明
  console.log(chalk.gray('\n  ★ 推荐: 基于综合评分最优的第一个解'));
  console.log(chalk.gray('  ○ 备选: 其他非劣解，可根据偏好选择\n'));
}

/**
 * 打印科室满意度彩色卡片
 */
export function printDeptSatisfactionCard(
  deptScores: Record<string, number>,
  report?: SatisfactionReport
): void {
  const entries = Object.entries(deptScores);
  if (entries.length === 0) {
    console.log(chalk.yellow('\n暂无科室满意度数据\n'));
    return;
  }

  // 按满意度排序
  const sorted = entries
    .map(([name, score]) => ({ name, score }))
    .sort((a, b) => b.score - a.score);

  console.log(chalk.cyan('\n┌─────────────────────────────────────────────────────────────┐'));
  console.log(chalk.cyan('│              科室满意度评分卡片                                │'));
  console.log(chalk.cyan('├─────────────────────────────────────────────────────────────┤'));

  sorted.forEach((dept, index) => {
    const scoreColor = getScoreColor(dept.score);
    const label = getScoreLabel(dept.score);
    const bar = generateBar(dept.score, 1, 30);
    const rank = index + 1;
    const rankStr = rank <= 3 ? [chalk.yellow('🥇'), chalk.gray('🥈'), chalk.gray('🥉')][rank - 1] : `  ${rank}`;
    const padding = ' '.repeat(Math.max(0, 20 - dept.name.length));

    console.log(
      chalk.cyan('│ ') +
      rankStr + ' ' +
      chalk.white(dept.name).padEnd(20) +
      chalk.cyan(' │ ') +
      scoreColor(bar) + ' ' +
      scoreColor(formatPercent(dept.score)).padEnd(8) +
      scoreColor(`[${label}]`).padEnd(6) +
      chalk.cyan('│')
    );

    if (index < sorted.length - 1) {
      console.log(chalk.cyan('├─────────────────────────────────────────────────────────────┤'));
    }
  });

  console.log(chalk.cyan('└─────────────────────────────────────────────────────────────┘'));

  // 综合评分（如果有）
  if (report) {
    console.log(chalk.gray('\n  综合评分: ') + chalk.white(formatPercent(report.overall_score)));
    console.log(chalk.gray('  公平性指数: ') + chalk.white(formatPercent(report.fairness_index)));
  }
  console.log();
}

/**
 * 打印公平性条形图（ASCII Art）
 */
export function printFairnessBarChart(
  deptScores: Record<string, number>,
  threshold: number = 0.7
): void {
  const entries = Object.entries(deptScores);
  if (entries.length === 0) {
    console.log(chalk.yellow('\n暂无公平性数据\n'));
    return;
  }

  // 排序
  const sorted = entries
    .map(([name, score]) => ({ name, score }))
    .sort((a, b) => a.score - b.score);

  console.log(chalk.cyan('\n┌─────────────────────────────────────────────────────────────┐'));
  console.log(chalk.cyan('│                    公平性指数条形图                            │'));
  console.log(chalk.cyan('├─────────────────────────────────────────────────────────────┤'));

  sorted.forEach((dept) => {
    const bar = generateBar(dept.score, 1, 35);
    const scoreColor = dept.score < threshold ? chalk.red : chalk.green;
    const status = dept.score < threshold ? '⚠️' : '✓';
    const padding = ' '.repeat(Math.max(0, 16 - dept.name.length));

    console.log(
      chalk.cyan('│ ') +
      chalk.white(dept.name).padEnd(16) +
      chalk.cyan(' │ ') +
      scoreColor(bar) + ' ' +
      scoreColor(formatPercent(dept.score)).padEnd(8) +
      ' ' + scoreColor(status).padEnd(2) +
      chalk.cyan('│')
    );
  });

  console.log(chalk.cyan('├─────────────────────────────────────────────────────────────┤'));
  console.log(chalk.cyan('│ 说明: ⚠️ 表示低于公平性阈值 ') + chalk.yellow(`(${formatPercent(threshold)})`) + chalk.cyan('                    │'));
  console.log(chalk.cyan('└─────────────────────────────────────────────────────────────┘\n'));
}

/**
 * 打印冲突警告信息
 */
export function printConflictAlert(
  conflicts: Array<{
    type: 'constraint' | 'coverage' | 'balance' | 'skill';
    department?: string;
    description: string;
    severity: 'high' | 'medium' | 'low';
  }>
): void {
  if (conflicts.length === 0) {
    console.log(chalk.green('\n✓ 未检测到排班冲突\n'));
    return;
  }

  console.log(chalk.red('\n╔══════════════════════════════════════════════════════════════════════════╗'));
  console.log(chalk.red('║                           ⚠️  排班冲突警告                              ║'));
  console.log(chalk.red('╠══════════════════════════════════════════════════════════════════════════╣'));

  conflicts.forEach((conflict, index) => {
    const severityIcon = {
      high: chalk.bgRed.white(' 高 '),
      medium: chalk.bgYellow.black(' 中 '),
      low: chalk.bgBlue.white(' 低 '),
    }[conflict.severity];

    const typeLabel = {
      constraint: chalk.yellow('[约束违规]'),
      coverage: chalk.cyan('[覆盖不足]'),
      balance: chalk.magenta('[分配失衡]'),
      skill: chalk.blue('[技能缺失]'),
    }[conflict.type];

    const deptLabel = conflict.department
      ? chalk.white(` @ ${conflict.department}`).padEnd(15)
      : '';

    console.log(
      chalk.red('║ ') +
      severityIcon + ' ' +
      typeLabel +
      deptLabel +
      chalk.gray(conflict.description.substring(0, 40)).padEnd(42) +
      chalk.red('║')
    );

    if (index < conflicts.length - 1) {
      console.log(chalk.red('╟──────────────────────────────────────────────────────────────────────────╢'));
    }
  });

  console.log(chalk.red('╚══════════════════════════════════════════════════════════════════════════╝'));

  // 汇总
  const highCount = conflicts.filter(c => c.severity === 'high').length;
  const mediumCount = conflicts.filter(c => c.severity === 'medium').length;
  const lowCount = conflicts.filter(c => c.severity === 'low').length;

  console.log(chalk.gray('\n  冲突汇总: ') +
    (highCount > 0 ? chalk.red(`${highCount} 个高风险`) + chalk.gray(' / ') : '') +
    (mediumCount > 0 ? chalk.yellow(`${mediumCount} 个中风险`) + chalk.gray(' / ') : '') +
    (lowCount > 0 ? chalk.blue(`${lowCount} 个低风险`) : '')
  );
  console.log();
}

/**
 * 打印护士满意度排名
 */
export function printNurseRanking(
  nurseScores: Record<string, number>,
  nurses: Array<{ employee_id: string; name: string; department: string }>
): void {
  if (Object.keys(nurseScores).length === 0) {
    console.log(chalk.yellow('\n暂无护士满意度数据\n'));
    return;
  }

  // 合并护士信息和满意度
  const merged = Object.entries(nurseScores)
    .map(([empId, score]) => {
      const nurse = nurses.find(n => n.employee_id === empId);
      return {
        employeeId: empId,
        name: nurse?.name || empId,
        department: nurse?.department || '未知',
        score,
      };
    })
    .sort((a, b) => b.score - a.score);

  console.log(chalk.cyan('\n┌───────────────────────────────────────────────────────────────────────┐'));
  console.log(chalk.cyan('│                        护士满意度排名                                  │'));
  console.log(chalk.cyan('├─────┬────────────────┬────────────────┬───────────────┬───────────────┤'));
  console.log(
    chalk.cyan('│ ') + chalk.white('排名').padEnd(3) + chalk.cyan(' │ ') +
    chalk.white('工号').padEnd(14) + chalk.cyan(' │ ') +
    chalk.white('姓名').padEnd(14) + chalk.cyan(' │ ') +
    chalk.white('科室').padEnd(13) + chalk.cyan(' │ ') +
    chalk.white('满意度').padEnd(11) + chalk.cyan('│')
  );
  console.log(chalk.cyan('├─────┼────────────────┼────────────────┼───────────────┼───────────────┤'));

  merged.forEach((nurse, index) => {
    const rank = index + 1;
    const rankStr = rank <= 3 ? [chalk.yellow('1'), chalk.gray('2'), chalk.gray('3')][rank - 1] : String(rank);
    const scoreColor = getScoreColor(nurse.score);

    console.log(
      chalk.cyan('│ ') +
      rankStr.padEnd(3) + chalk.cyan(' │ ') +
      chalk.gray(nurse.employeeId).padEnd(14) + chalk.cyan(' │ ') +
      chalk.white(nurse.name).padEnd(14) + chalk.cyan(' │ ') +
      chalk.cyan(nurse.department).padEnd(13) + chalk.cyan(' │ ') +
      scoreColor(formatPercent(nurse.score)).padEnd(11) + chalk.cyan('│')
    );
  });

  console.log(chalk.cyan('└─────┴────────────────┴────────────────┴───────────────┴───────────────┘\n'));
}

/**
 * 打印完整的满意度报告摘要
 */
export function printSatisfactionSummary(report: SatisfactionReport): void {
  console.log(chalk.cyan('\n╔══════════════════════════════════════════════════════════════════════════╗'));
  console.log(chalk.cyan('║                      满意度评估报告摘要                                ║'));
  console.log(chalk.cyan('╠══════════════════════════════════════════════════════════════════════════╣'));

  const avgDeptScore = Object.values(report.department_scores).reduce((a, b) => a + b, 0) /
    Math.max(Object.keys(report.department_scores).length, 1);
  const avgNurseScore = Object.values(report.nurse_scores).reduce((a, b) => a + b, 0) /
    Math.max(Object.keys(report.nurse_scores).length, 1);

  console.log(
    chalk.cyan('║ ') +
    chalk.gray('报告ID: ').padEnd(20) + chalk.white(report.report_id.padEnd(20)) +
    chalk.cyan(' │ 生成时间: ') + chalk.white(report.generated_at) +
    chalk.cyan(' ║')
  );
  console.log(chalk.cyan('╠══════════════════════════════════════════════════════════════════════════╣'));
  console.log(
    chalk.cyan('║ ') +
    chalk.gray('综合评分'.padEnd(15)) + chalk.white(formatPercent(report.overall_score).padEnd(15)) +
    getScoreColor(report.overall_score)(`[${getScoreLabel(report.overall_score)}]`).padEnd(12) +
    chalk.cyan(' ║')
  );
  console.log(
    chalk.cyan('║ ') +
    chalk.gray('科室平均满意度'.padEnd(15)) + chalk.white(formatPercent(avgDeptScore).padEnd(15)) +
    getScoreColor(avgDeptScore)(`[${getScoreLabel(avgDeptScore)}]`).padEnd(12) +
    chalk.cyan(' ║')
  );
  console.log(
    chalk.cyan('║ ') +
    chalk.gray('护士平均满意度'.padEnd(15)) + chalk.white(formatPercent(avgNurseScore).padEnd(15)) +
    getScoreColor(avgNurseScore)(`[${getScoreLabel(avgNurseScore)}]`).padEnd(12) +
    chalk.cyan(' ║')
  );
  console.log(
    chalk.cyan('║ ') +
    chalk.gray('公平性指数'.padEnd(15)) + chalk.white(formatPercent(report.fairness_index).padEnd(15)) +
    getScoreColor(report.fairness_index)(`[${report.fairness_index >= 0.7 ? '公平' : '不均衡'}]`).padEnd(12) +
    chalk.cyan(' ║')
  );
  console.log(
    chalk.cyan('║ ') +
    chalk.gray('科室数量'.padEnd(15)) + chalk.white(String(Object.keys(report.department_scores).length).padEnd(15)) +
    chalk.gray('护士数量'.padEnd(10)) + chalk.white(String(Object.keys(report.nurse_scores).length)) +
    chalk.cyan(' ║')
  );
  console.log(chalk.cyan('╚══════════════════════════════════════════════════════════════════════════╝\n'));
}
