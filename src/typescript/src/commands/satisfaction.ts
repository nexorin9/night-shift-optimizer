/**
 * 满意度报告 CLI 命令模块
 * 实现 dept-satisfaction、nurse-ranking、fairness-index 子命令
 */

import chalk from 'chalk';
import { Command } from 'commander';
import { resolve } from 'path';
import { createApiClient } from '../api_client';
import {
  printDeptSatisfactionCard,
  printFairnessBarChart,
  printNurseRanking,
  printSatisfactionSummary,
} from '../reporters';
import { ParetoSolution, Nurse } from '../types';

// ==================== 辅助函数 ====================

/**
 * 从 API 获取护士列表
 */
async function fetchNurses(client: ReturnType<typeof createApiClient>): Promise<Nurse[]> {
  try {
    return await client.getNurses();
  } catch {
    return [];
  }
}

/**
 * 获取满意度报告数据
 */
async function fetchSatisfactionReport(apiUrl: string): Promise<{
  departmentScores: Record<string, number>;
  nurseScores: Record<string, number>;
  fairnessIndex: number;
  overallScore: number;
} | null> {
  const client = createApiClient(apiUrl);

  try {
    // 检查服务是否可用
    const isHealthy = await client.healthCheck();
    if (!isHealthy) {
      console.log(chalk.red('错误: API 服务不可用'));
      console.log(chalk.yellow('提示: 运行 night-shift serve 启动 API 服务'));
      return null;
    }

    // 获取帕累托解列表
    const solutions = await client.getSolutions();
    if (solutions.length === 0) {
      console.log(chalk.yellow('尚无可用解，请先运行 optimize'));
      return null;
    }

    // 使用最新的解
    const latestSolution = solutions[solutions.length - 1];

    // 获取护士列表（用于护士排名）
    const nurses = await fetchNurses(client);

    // 构建满意度报告数据
    // 如果解决方案包含 nurse_satisfaction 则使用，否则从 department_satisfaction 派生
    const departmentScores = latestSolution.department_satisfaction || {};

    // 尝试从 solutions 中提取护士满意度
    // 如果 API 返回的数据中有 nurse_scores 字段则使用
    let nurseScores: Record<string, number> = {};
    if ('nurse_satisfaction' in latestSolution && latestSolution.nurse_satisfaction) {
      nurseScores = latestSolution.nurse_satisfaction as Record<string, number>;
    } else {
      // 从分配结果派生护士满意度（基于各科室分配人数）
      const allNurses = await fetchNurses(client);
      for (const nurse of allNurses) {
        // 简单模型：护士满意度 = 其所属科室满意度
        const deptScore = departmentScores[nurse.department] || 0.5;
        nurseScores[nurse.employee_id] = deptScore;
      }
    }

    return {
      departmentScores,
      nurseScores,
      fairnessIndex: latestSolution.fairness_score,
      overallScore: Object.values(departmentScores).reduce((a, b) => a + b, 0) /
        Math.max(Object.keys(departmentScores).length, 1),
    };
  } catch (error) {
    console.error(chalk.red('获取满意度报告失败:'), error instanceof Error ? error.message : error);
    return null;
  }
}

// ==================== 命令创建函数 ====================

/**
 * 创建满意度相关子命令
 */
export function createSatisfactionCommands(): Command {
  const satisfaction = new Command('satisfaction');
  satisfaction
    .description('满意度报告相关命令')
    .hook('preAction', (thisCommand) => {
      // 全局 preAction 可以在这里添加
    });

  // ==================== dept-satisfaction 子命令 ====================
  const deptSatisfaction = new Command('dept-satisfaction');
  deptSatisfaction
    .name('dept-satisfaction')
    .description('展示各科室满意度评分（按满意度排序）')
    .option('-d, --dept <name>', '筛选指定科室')
    .option('-f, --format <type>', '输出格式 (table|json|card)', 'card')
    .option('-o, --output <file>', '导出到文件')
    .action(async (options) => {
      const apiUrl = (satisfaction.opts() as { apiUrl?: string }).apiUrl || 'http://localhost:8000';
      const report = await fetchSatisfactionReport(apiUrl);

      if (!report) {
        process.exit(1);
      }

      const { departmentScores, fairnessIndex, overallScore } = report;

      if (options.format === 'json') {
        const output = {
          department_scores: departmentScores,
          fairness_index: fairnessIndex,
          overall_score: overallScore,
        };
        console.log(JSON.stringify(output, null, 2));

        if (options.output) {
          const fs = await import('fs');
          const outputPath = resolve(options.output);
          fs.writeFileSync(outputPath, JSON.stringify(output, null, 2));
          console.log(chalk.green(`\n报告已导出到: ${outputPath}`));
        }
        return;
      }

      // 筛选特定科室
      if (options.dept) {
        const score = departmentScores[options.dept];
        if (score !== undefined) {
          console.log(chalk.cyan(`\n科室: ${options.dept}`));
          console.log(`满意度: ${(score * 100).toFixed(1)}%`);
        } else {
          console.log(chalk.yellow(`未找到科室: ${options.dept}`));
          process.exit(1);
        }
        return;
      }

      // 卡片格式展示
      printDeptSatisfactionCard(departmentScores, {
        report_id: 'cli-report',
        generated_at: new Date().toISOString(),
        department_scores: departmentScores,
        nurse_scores: {},
        fairness_index: fairnessIndex,
        overall_score: overallScore,
      });

      // 导出到文件
      if (options.output) {
        const fs = await import('fs');
        const outputPath = resolve(options.output);
        fs.writeFileSync(outputPath, JSON.stringify({
          department_scores: departmentScores,
          fairness_index: fairnessIndex,
          overall_score: overallScore,
        }, null, 2));
        console.log(chalk.green(`报告已导出到: ${outputPath}`));
      }
    });

  // ==================== nurse-ranking 子命令 ====================
  const nurseRanking = new Command('nurse-ranking');
  nurseRanking
    .name('nurse-ranking')
    .description('展示护士满意度排名')
    .option('-d, --dept <name>', '按科室筛选')
    .option('-t, --top <number>', '显示前 N 名', '10')
    .option('-f, --format <type>', '输出格式 (table|json|bar)', 'table')
    .option('-o, --output <file>', '导出到文件')
    .action(async (options) => {
      const apiUrl = (satisfaction.opts() as { apiUrl?: string }).apiUrl || 'http://localhost:8000';
      const report = await fetchSatisfactionReport(apiUrl);

      if (!report) {
        process.exit(1);
      }

      const { nurseScores, departmentScores } = report;
      const client = createApiClient(apiUrl);
      const nurses = await fetchNurses(client);

      // 合并护士信息和满意度
      let merged = Object.entries(nurseScores).map(([empId, score]) => {
        const nurse = nurses.find(n => n.employee_id === empId);
        return {
          employee_id: empId,
          name: nurse?.name || empId,
          department: nurse?.department || '未知',
          score,
        };
      });

      // 按科室筛选
      if (options.dept) {
        merged = merged.filter(n => n.department === options.dept);
        if (merged.length === 0) {
          console.log(chalk.yellow(`科室 ${options.dept} 下暂无数据`));
          process.exit(1);
        }
      }

      // 按满意度排序
      merged.sort((a, b) => b.score - a.score);

      // 取前 N 名
      const topN = parseInt(options.top, 10);
      const topNurses = merged.slice(0, topN);

      if (options.format === 'json') {
        const output = {
          nurse_ranking: topNurses.map((n, i) => ({
            rank: i + 1,
            employee_id: n.employee_id,
            name: n.name,
            department: n.department,
            score: n.score,
          })),
          total: merged.length,
          filtered_by_dept: options.dept || null,
        };
        console.log(JSON.stringify(output, null, 2));

        if (options.output) {
          const fs = await import('fs');
          const outputPath = resolve(options.output);
          fs.writeFileSync(outputPath, JSON.stringify(output, null, 2));
          console.log(chalk.green(`\n报告已导出到: ${outputPath}`));
        }
        return;
      }

      // 表格/条形图格式
      printNurseRanking(
        Object.fromEntries(topNurses.map(n => [n.employee_id, n.score])),
        topNurses
      );

      console.log(chalk.gray(`\n共 ${merged.length} 名护士${options.dept ? ` (科室: ${options.dept})` : ''}`));

      // 导出到文件
      if (options.output) {
        const fs = await import('fs');
        const outputPath = resolve(options.output);
        fs.writeFileSync(outputPath, JSON.stringify({
          nurse_ranking: topNurses.map((n, i) => ({
            rank: i + 1,
            employee_id: n.employee_id,
            name: n.name,
            department: n.department,
            score: n.score,
          })),
          total: merged.length,
        }, null, 2));
        console.log(chalk.green(`报告已导出到: ${outputPath}`));
      }
    });

  // ==================== fairness-index 子命令 ====================
  const fairnessIndex = new Command('fairness-index');
  fairnessIndex
    .name('fairness-index')
    .description('展示公平性指数及其分布')
    .option('-t, --threshold <value>', '公平性阈值', '0.7')
    .option('-f, --format <type>', '输出格式 (bar|json|summary)', 'bar')
    .option('-o, --output <file>', '导出到文件')
    .action(async (options) => {
      const apiUrl = (satisfaction.opts() as { apiUrl?: string }).apiUrl || 'http://localhost:8000';
      const report = await fetchSatisfactionReport(apiUrl);

      if (!report) {
        process.exit(1);
      }

      const { departmentScores, fairnessIndex, overallScore } = report;
      const threshold = parseFloat(options.threshold);

      if (options.format === 'json') {
        const output = {
          fairness_index: fairnessIndex,
          overall_score: overallScore,
          threshold,
          department_scores: departmentScores,
          is_fair: fairnessIndex >= threshold,
        };
        console.log(JSON.stringify(output, null, 2));

        if (options.output) {
          const fs = await import('fs');
          const outputPath = resolve(options.output);
          fs.writeFileSync(outputPath, JSON.stringify(output, null, 2));
          console.log(chalk.green(`\n报告已导出到: ${outputPath}`));
        }
        return;
      }

      // 条形图格式
      printFairnessBarChart(departmentScores, threshold);

      // 公平性汇总
      if (options.format === 'summary' || options.format === 'bar') {
        console.log(chalk.cyan('\n┌─────────────────────────────────────────────────────────────┐'));
        console.log(chalk.cyan('│                      公平性指数汇总                              │'));
        console.log(chalk.cyan('├─────────────────────────────────────────────────────────────┤'));

        const isFair = fairnessIndex >= threshold;
        const statusColor = isFair ? chalk.green : chalk.red;
        const statusLabel = isFair ? '公平' : '不均衡';

        console.log(
          chalk.cyan('│ ') +
          chalk.gray('整体公平性指数'.padEnd(18)) +
          statusColor(fairnessIndex.toFixed(4)).padEnd(12) +
          statusColor(`[${statusLabel}]`).padEnd(10) +
          chalk.cyan('│')
        );
        console.log(
          chalk.cyan('│ ') +
          chalk.gray('公平性阈值'.padEnd(18)) +
          chalk.white(threshold.toFixed(2)).padEnd(12) +
          chalk.gray(`(${((1 - threshold) * 100).toFixed(0)}% 容限)`).padEnd(16) +
          chalk.cyan('│')
        );
        console.log(
          chalk.cyan('│ ') +
          chalk.gray('评估科室数'.padEnd(18)) +
          chalk.white(String(Object.keys(departmentScores).length)).padEnd(24) +
          chalk.cyan('│')
        );

        const belowThreshold = Object.entries(departmentScores)
          .filter(([, score]) => score < threshold).length;
        if (belowThreshold > 0) {
          console.log(
            chalk.cyan('│ ') +
            chalk.red(`⚠️  ${belowThreshold} 个科室低于阈值`).padEnd(52) +
            chalk.cyan('│')
          );
        }

        console.log(chalk.cyan('└─────────────────────────────────────────────────────────────┘\n'));
      }

      // 导出到文件
      if (options.output) {
        const fs = await import('fs');
        const outputPath = resolve(options.output);
        fs.writeFileSync(outputPath, JSON.stringify({
          fairness_index: fairnessIndex,
          overall_score: overallScore,
          threshold,
          department_scores: departmentScores,
          is_fair: fairnessIndex >= threshold,
        }, null, 2));
        console.log(chalk.green(`报告已导出到: ${outputPath}`));
      }
    });

  // 添加子命令
  satisfaction.addCommand(deptSatisfaction);
  satisfaction.addCommand(nurseRanking);
  satisfaction.addCommand(fairnessIndex);

  return satisfaction;
}

// ==================== 便捷导出函数 ====================

/**
 * 打印完整满意度报告
 */
export async function printFullSatisfactionReport(apiUrl: string): Promise<void> {
  const report = await fetchSatisfactionReport(apiUrl);

  if (!report) {
    process.exit(1);
  }

  const { departmentScores, nurseScores, fairnessIndex, overallScore } = report;
  const client = createApiClient(apiUrl);
  const nurses = await fetchNurses(client);

  // 打印科室满意度卡片
  printDeptSatisfactionCard(departmentScores, {
    report_id: 'cli-report',
    generated_at: new Date().toISOString(),
    department_scores: departmentScores,
    nurse_scores: nurseScores,
    fairness_index: fairnessIndex,
    overall_score: overallScore,
  });

  // 打印公平性条形图
  printFairnessBarChart(departmentScores);

  // 打印护士排名
  printNurseRanking(nurseScores, nurses);

  // 打印汇总
  printSatisfactionSummary({
    report_id: 'cli-report',
    generated_at: new Date().toISOString(),
    department_scores: departmentScores,
    nurse_scores: nurseScores,
    fairness_index: fairnessIndex,
    overall_score: overallScore,
  });
}