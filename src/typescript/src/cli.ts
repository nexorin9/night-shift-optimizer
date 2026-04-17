/**
 * 护士夜班排班优化系统 - CLI 主程序
 * 使用 commander.js 构建命令行界面
 */

import { Command, Option } from 'commander';
import chalk from 'chalk';
import { readFileSync } from 'fs';
import { join, resolve } from 'path';
import { createApiClient, healthCheck } from './api_client';
import { Nurse, Department } from './types';
import { printCompletionScript } from './completion';
import { logger, LogLevel } from './logger';

// ==================== 全局异常处理 ====================

/**
 * 初始化全局异常处理器
 */
function initGlobalErrorHandlers(): void {
  // 未捕获的异常
  process.on('uncaughtException', (error: Error) => {
    logger.error('未捕获的异常:', error.message);
    if (process.env.NODE_ENV !== 'production') {
      console.error(chalk.red('✗ 发生未处理的错误:'));
      console.error(chalk.red(error.stack || error.message));
    }
    // 优雅退出（带非零退出码）
    process.exit(1);
  });

  // 未处理的 Promise 拒绝
  process.on('unhandledRejection', (reason: unknown, promise: Promise<unknown>) => {
    const reasonStr = reason instanceof Error ? reason.message : String(reason);
    logger.error('未处理的 Promise 拒绝:', reasonStr);
    if (process.env.NODE_ENV !== 'production') {
      console.error(chalk.red('✗ 未处理的 Promise 拒绝:'));
      console.error(chalk.red(String(reason)));
    }
    // 不要立即退出，让 Promise 处理继续，但记录错误
  });
}

// 初始化全局异常处理（尽早执行）
initGlobalErrorHandlers();

// 版本号
const VERSION = '1.0.0';

// ==================== 辅助函数 ====================

/**
 * 加载 YAML/JSON 输入文件
 */
function loadInputFile(filePath: string): { departments: Department[]; nurses: Nurse[] } {
  const absolutePath = resolve(filePath);
  const content = readFileSync(absolutePath, 'utf-8');

  if (filePath.endsWith('.json')) {
    const data = JSON.parse(content);
    return {
      departments: data.departments || [],
      nurses: data.nurses || [],
    };
  }

  // 简单 YAML 解析（实际项目应使用 yaml 包）
  // 这里假设是简单的 JSON 格式
  throw new Error('仅支持 .json 文件格式，请使用 --input <file.json>');
}

/**
 * 打印健康检查状态
 */
async function printHealthStatus(apiUrl: string): Promise<boolean> {
  const client = createApiClient(apiUrl);
  const isHealthy = await client.healthCheck();

  if (isHealthy) {
    console.log(chalk.green('✓ API 服务健康'));
    return true;
  } else {
    console.log(chalk.red('✗ API 服务不可用，请先启动服务: night-shift serve'));
    return false;
  }
}

/**
 * 打印格式化输出
 */
function printSolutions(solutions: unknown[], format: 'table' | 'json'): void {
  if (format === 'json') {
    console.log(JSON.stringify(solutions, null, 2));
    return;
  }

  // ASCII 表格
  console.log(chalk.cyan('\n=== 帕累托最优解列表 ===\n'));
  console.table(solutions);
}

// ==================== 主程序 ====================

const program = new Command();

// 配置全局选项
program
  .name('night-shift')
  .description('护士夜班多目标博弈排程优化系统 CLI')
  .version(VERSION)
  .option('-v, --verbose', '输出详细日志', false)
  .option('--api-url <url>', 'API 服务器地址', 'http://localhost:8000');

// ==================== optimize 子命令 ====================

program
  .command('optimize')
  .description('运行排班优化，生成帕累托最优解')
  .option('-i, --input <file>', '输入数据文件 (JSON)', '')
  .option('-d, --days <number>', '优化天数', '7')
  .option('-p, --pop-size <number>', '种群大小', '100')
  .option('-g, --generations <number>', '迭代代数', '50')
  .option('-o, --output <file>', '输出结果到文件', '')
  .option('--no-mock', '不使用模拟数据')
  .action(async (options) => {
    const apiUrl = program.opts().apiUrl as string;
    const verbose = program.opts().verbose as boolean;

    console.log(chalk.blue('正在启动优化...\n'));

    try {
      let departments: Department[] = [];
      let nurses: Nurse[] = [];
      let useMockData = true;

      // 加载输入数据
      if (options.input) {
        const data = loadInputFile(options.input);
        departments = data.departments;
        nurses = data.nurses;
        useMockData = false;
        console.log(chalk.gray(`已加载: ${departments.length} 个科室, ${nurses.length} 名护士`));
      } else {
        console.log(chalk.gray('未指定输入文件，将使用模拟数据'));
      }

      // 创建 API 客户端
      const client = createApiClient(apiUrl);

      // 检查服务是否可用
      const isHealthy = await client.healthCheck();
      if (!isHealthy) {
        console.log(chalk.red('错误: API 服务不可用'));
        console.log(chalk.yellow('提示: 运行 night-shift serve 启动 API 服务'));
        process.exit(1);
      }

      // 运行优化
      if (verbose) {
        console.log(chalk.gray(`参数: days=${options.days}, pop=${options.popSize}, gen=${options.generations}`));
      }

      const result = await client.optimize(departments, nurses, {
        days: parseInt(options.days, 10),
        popSize: parseInt(options.popSize, 10),
        nGenerations: parseInt(options.generations, 10),
        useMockData,
      });

      // 输出结果
      console.log(chalk.green(`\n✓ 优化完成！耗时: ${result.elapsedSeconds.toFixed(2)}s`));
      console.log(chalk.cyan(`\n生成了 ${result.solutions.length} 个帕累托最优解\n`));

      // 打印第一个解作为摘要
      if (result.solutions.length > 0) {
        const first = result.solutions[0];
        console.log(chalk.yellow('最优解 (第一个):'));
        console.log(`  解 ID: ${first.solution_id}`);
        console.log(`  科室满意度: ${JSON.stringify(first.department_satisfaction)}`);
        console.log(`  公平性得分: ${first.fairness_score.toFixed(4)}`);
      }

      // 保存到文件
      if (options.output) {
        const outputPath = resolve(options.output);
        const fs = await import('fs');
        fs.writeFileSync(outputPath, JSON.stringify(result, null, 2));
        console.log(chalk.green(`\n结果已保存到: ${outputPath}`));
      }

      // 打印所有解
      printSolutions(result.solutions as unknown[], 'table');

    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      logger.error('优化失败:', message);
      console.error(chalk.red('✗ 优化失败:'), chalk.red(message));
      process.exit(1);
    }
  });

// ==================== solutions 子命令 ====================

program
  .command('solutions')
  .description('获取并展示帕累托最优解列表')
  .option('-f, --format <type>', '输出格式 (table|json)', 'table')
  .option('-s, --solution-id <id>', '获取指定解的详情', '')
  .action(async (options) => {
    const apiUrl = program.opts().apiUrl as string;
    const client = createApiClient(apiUrl);

    try {
      // 检查服务
      const isHealthy = await client.healthCheck();
      if (!isHealthy) {
        console.log(chalk.red('错误: API 服务不可用'));
        console.log(chalk.yellow('提示: 运行 night-shift serve 启动 API 服务'));
        process.exit(1);
      }

      if (options.solutionId) {
        // 获取指定解
        const solution = await client.getSolution(options.solutionId);
        console.log(chalk.cyan('\n=== 解详情 ===\n'));
        console.log(JSON.stringify(solution, null, 2));
      } else {
        // 获取所有解
        const solutions = await client.getSolutions();
        printSolutions(solutions as unknown[], options.format as 'table' | 'json');
      }

    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      logger.error('获取解列表失败:', message);
      console.error(chalk.red('✗ 获取解列表失败:'), chalk.red(message));
      process.exit(1);
    }
  });

// ==================== satisfaction 子命令 ====================

program
  .command('satisfaction')
  .description('展示科室和护士满意度报告')
  .option('-d, --dept <name>', '筛选指定科室', '')
  .option('-f, --format <type>', '输出格式 (table|json)', 'table')
  .option('-o, --output <file>', '导出到文件', '')
  .action(async (options) => {
    const apiUrl = program.opts().apiUrl as string;
    const client = createApiClient(apiUrl);

    try {
      // 检查服务
      const isHealthy = await client.healthCheck();
      if (!isHealthy) {
        console.log(chalk.red('错误: API 服务不可用'));
        console.log(chalk.yellow('提示: 运行 night-shift serve 启动 API 服务'));
        process.exit(1);
      }

      // 获取满意度报告 (需要先有解)
      const solutions = await client.getSolutions();
      if (solutions.length === 0) {
        console.log(chalk.yellow('尚无可用解，请先运行 optimize'));
        process.exit(1);
      }

      // 使用最新解的满意度数据
      const latestSolution = solutions[solutions.length - 1];
      const report = {
        department_scores: latestSolution.department_satisfaction,
        fairness_index: latestSolution.fairness_score,
      };

      if (options.format === 'json') {
        console.log(JSON.stringify(report, null, 2));
      } else {
        console.log(chalk.cyan('\n=== 科室满意度评分 ===\n'));

        const entries = Object.entries(report.department_scores);
        if (options.dept) {
          const score = report.department_scores[options.dept];
          if (score !== undefined) {
            console.log(`${options.dept}: ${(score * 100).toFixed(1)}%`);
          } else {
            console.log(chalk.yellow(`未找到科室: ${options.dept}`));
          }
        } else {
          // 表格展示
          const rows = entries.map(([name, score]) => ({
            科室: name,
            '满意度(%)': (score * 100).toFixed(1),
          }));
          console.table(rows);
        }

        console.log(chalk.gray(`\n公平性指数: ${(report.fairness_index * 100).toFixed(1)}%`));
      }

      // 导出到文件
      if (options.output) {
        const fs = await import('fs');
        const outputPath = resolve(options.output);
        fs.writeFileSync(outputPath, JSON.stringify(report, null, 2));
        console.log(chalk.green(`\n报告已导出到: ${outputPath}`));
      }

    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      logger.error('获取满意度报告失败:', message);
      console.error(chalk.red('✗ 获取满意度报告失败:'), chalk.red(message));
      process.exit(1);
    }
  });

// ==================== serve 子命令 ====================

program
  .command('serve')
  .description('启动本地 API 服务器 (Python FastAPI + Node.js Express)')
  .option('-p, --port <number>', 'Node.js Web 服务端口', '3000')
  .option('--python-only', '仅启动 Python API 服务')
  .option('--node-only', '仅启动 Node.js Web 服务')
  .action(async (options) => {
    console.log(chalk.blue('启动 API 服务...\n'));

    try {
      const { spawn } = await import('child_process');
      const processes: ReturnType<typeof spawn>[] = [];

      // Python API 服务 (FastAPI/uvicorn)
      if (!options.nodeOnly) {
        console.log(chalk.gray('启动 Python FastAPI 服务 (端口 8000)...'));

        const pythonProc = spawn('python', ['-m', 'uvicorn', 'src.python.api_server:app', '--host', '0.0.0.0', '--port', '8000'], {
          cwd: resolve(__dirname, '../../..'),
          stdio: 'pipe',
          shell: true,
        });

        pythonProc.stdout?.on('data', (data) => {
          if (program.opts().verbose) {
            process.stdout.write(chalk.gray(`[Python] ${data}`));
          }
        });

        pythonProc.stderr?.on('data', (data) => {
          process.stderr.write(chalk.gray(`[Python] ${data}`));
        });

        pythonProc.on('error', (err) => {
          console.error(chalk.red('Python 服务启动失败:'), err.message);
        });

        processes.push(pythonProc);
      }

      // Node.js Web 服务 (Express)
      if (!options.pythonOnly) {
        console.log(chalk.gray(`启动 Node.js Web 服务 (端口 ${options.port})...`));

        const nodeProc = spawn('node', ['dist/server.js', '--port', options.port], {
          cwd: resolve(__dirname, '../..'),
          stdio: 'pipe',
          shell: true,
        });

        nodeProc.stdout?.on('data', (data) => {
          process.stdout.write(chalk.cyan(`[Node] ${data}`));
        });

        nodeProc.stderr?.on('data', (data) => {
          process.stderr.write(chalk.gray(`[Node] ${data}`));
        });

        nodeProc.on('error', (err) => {
          console.error(chalk.red('Node.js 服务启动失败:'), err.message);
        });

        processes.push(nodeProc);
      }

      console.log(chalk.green('\n✓ API 服务已启动'));
      console.log(chalk.cyan('  Python API: http://localhost:8000'));
      console.log(chalk.cyan(`  Node.js Web: http://localhost:${options.port}`));
      console.log(chalk.gray('\n按 Ctrl+C 停止服务\n'));

      // 优雅退出
      const shutdown = () => {
        console.log(chalk.yellow('\n正在停止服务...'));
        processes.forEach((p) => p.kill());
        process.exit(0);
      };

      process.on('SIGINT', shutdown);
      process.on('SIGTERM', shutdown);

    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      logger.error('启动服务失败:', message);
      console.error(chalk.red('✗ 启动服务失败:'), chalk.red(message));
      process.exit(1);
    }
  });

// ==================== health 子命令 ====================

program
  .command('health')
  .description('检查 API 服务健康状态')
  .action(async () => {
    const apiUrl = program.opts().apiUrl as string;
    const isHealthy = await printHealthStatus(apiUrl);
    process.exit(isHealthy ? 0 : 1);
  });

// ==================== config 子命令 ====================

import { configShow, configSet, configGet, configReset } from './commands/config';

const configCmd = program
  .command('config')
  .description('配置管理');

configCmd
  .command('show')
  .description('显示所有配置')
  .action(() => {
    configShow();
  });

configCmd
  .command('set <key> <value>')
  .description('设置配置项 (api-url, default-dept, output-dir, verbose)')
  .action((key: string, value: string) => {
    configSet(key, value);
  });

configCmd
  .command('get <key>')
  .description('获取指定配置项')
  .action((key: string) => {
    configGet(key);
  });

configCmd
  .command('reset')
  .description('重置所有配置到默认值')
  .action(() => {
    configReset();
  });

// ==================== completion 子命令 ====================

const completionCmd = program
  .command('completion')
  .description('生成 Shell 自动补全脚本');

completionCmd
  .command('bash')
  .description('生成 Bash 自动补全脚本')
  .action(() => {
    printCompletionScript('bash', 'night-shift');
  });

completionCmd
  .command('zsh')
  .description('生成 Zsh 自动补全脚本')
  .action(() => {
    printCompletionScript('zsh', 'night-shift');
  });

// ==================== 解析命令行参数 ====================

program.parse(process.argv);

// 如果没有传入任何命令，显示帮助
if (process.argv.length === 2) {
  program.help();
}
