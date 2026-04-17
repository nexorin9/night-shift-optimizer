/**
 * 护士夜班排班优化系统 - Shell 自动补全与命令历史
 * 支持 bash/zsh 自动补全和 CLI 命令历史
 */

import * as readline from 'readline';
import * as fs from 'fs';
import * as path from 'path';
import { createInterface } from 'readline';

/**
 * 历史记录文件路径
 */
const HISTORY_FILE = path.join(process.env.HOME || process.env.USERPROFILE || '', '.night-shift-history');
const MAX_HISTORY_LINES = 1000;

/**
 * 命令列表（用于补全）
 */
const COMMANDS = [
  'optimize',
  'solutions',
  'satisfaction',
  'serve',
  'health',
  'config',
];

/**
 * 全局选项列表（用于补全）
 */
const GLOBAL_OPTIONS = [
  '-v',
  '--verbose',
  '--api-url',
];

/**
 * optimize 子命令选项
 */
const OPTIMIZE_OPTIONS = [
  '-i',
  '--input',
  '-d',
  '--days',
  '-p',
  '--pop-size',
  '-g',
  '--generations',
  '-o',
  '--output',
  '--no-mock',
];

/**
 * solutions 子命令选项
 */
const SOLUTIONS_OPTIONS = [
  '-f',
  '--format',
  '-s',
  '--solution-id',
];

/**
 * satisfaction 子命令选项
 */
const SATISFACTION_OPTIONS = [
  '-d',
  '--dept',
  '-f',
  '--format',
  '-o',
  '--output',
];

/**
 * serve 子命令选项
 */
const SERVE_OPTIONS = [
  '-p',
  '--port',
  '--python-only',
  '--node-only',
];

/**
 * config 子命令选项
 */
const CONFIG_OPTIONS = ['show', 'set', 'get', 'reset'];

/**
 * 获取当前输入状态
 */
function getCompletionContext(input: string): { command: string; options: string[] } {
  const parts = input.trim().split(/\s+/);

  if (parts.length === 1) {
    return { command: parts[0], options: [] };
  }

  const command = parts[0];
  const lastPart = parts[parts.length - 1];

  // 检查最后一个 token 是否为选项
  if (lastPart.startsWith('-')) {
    return { command, options: [lastPart] };
  }

  return { command, options: parts.slice(1) };
}

/**
 * 获取可用的补全选项
 */
function getCompletions(input: string): string[] {
  const { command, options } = getCompletionContext(input);
  const lastOption = options[options.length - 1] || '';

  // 第一个 token：命令补全
  if (!command || COMMANDS.every(c => !c.startsWith(command))) {
    return COMMANDS.filter(c => c.startsWith(command));
  }

  // 子命令选项补全
  switch (command) {
    case 'optimize':
      return OPTIMIZE_OPTIONS.filter(o => o.startsWith(lastOption));
    case 'solutions':
      return SOLUTIONS_OPTIONS.filter(o => o.startsWith(lastOption));
    case 'satisfaction':
      return SATISFACTION_OPTIONS.filter(o => o.startsWith(lastOption));
    case 'serve':
      return SERVE_OPTIONS.filter(o => o.startsWith(lastOption));
    case 'config':
      return CONFIG_OPTIONS.filter(o => o.startsWith(lastOption));
    case 'health':
      return [];
    default:
      return GLOBAL_OPTIONS.filter(o => o.startsWith(lastOption));
  }
}

/**
 * 带历史的 readline 界面
 */
export function createHistoryInterface(): readline.ReadLine {
  const rl = createInterface({
    input: process.stdin,
    output: process.stdout,
    prompt: 'night-shift> ',
    historySize: MAX_HISTORY_LINES,
    completer: (line: string) => {
      const completions = getCompletions(line);
      const hits = completions.filter(c => c.startsWith(line));
      return [hits.length > 0 ? hits : [], line];
    },
  });

  // 加载历史记录
  if (fs.existsSync(HISTORY_FILE)) {
    try {
      const history = fs.createReadStream(HISTORY_FILE, { encoding: 'utf-8' });
      let backlog = '';

      history.on('data', (chunk: string | Buffer) => {
        backlog += typeof chunk === 'string' ? chunk : chunk.toString();
      });

      history.on('end', () => {
        const lines = backlog.split('\n').filter(line => line.trim());
        (rl as any).history = (rl as any).history || [];
        lines.forEach(line => (rl as any).history.push(line));
      });
    } catch {
      // 忽略历史加载错误
    }
  }

  // 保存历史记录
  rl.on('close', () => {
    saveHistory(rl);
  });

  return rl;
}

/**
 * 保存历史记录到文件
 */
async function saveHistory(rl: readline.ReadLine): Promise<void> {
  try {
    const history = (rl as any).history || [];
    if (history.length === 0) return;

    // 只保留最后 MAX_HISTORY_LINES 行
    const lines = history.slice(-MAX_HISTORY_LINES);
    const content = lines.join('\n') + '\n';

    const stream = fs.createWriteStream(HISTORY_FILE, { encoding: 'utf-8' });
    stream.write(content);
    stream.end();

    await new Promise<void>((resolve, reject) => {
      stream.on('finish', resolve);
      stream.on('error', reject);
    });
  } catch {
    // 忽略历史保存错误
  }
}

/**
 * 生成 Bash 补全脚本
 */
export function generateBashCompletionScript(cliName: string = 'night-shift'): string {
  const escapedName = cliName.replace(/-/g, '_');
  return `#!/bin/bash

# ${cliName} bash completion
# 安装: source <(${cliName} completion bash)

_${escapedName}_completion()
{
    local cur cword
    _init_completion || return

    local commands="optimize solutions satisfaction serve health config"
    local global_opts="--verbose --api-url"
    local optimize_opts="-i --input -d --days -p --pop-size -g --generations -o --output --no-mock"
    local solutions_opts="-f --format -s --solution-id"
    local satisfaction_opts="-d --dept -f --format -o --output"
    local serve_opts="-p --port --python-only --node-only"
    local config_opts="show set get reset"

    if [[ $cword -eq 1 ]]; then
        COMPREPLY=( $(compgen -W "$commands" -- "$cur") )
    elif [[ $cword -eq 2 ]]; then
        case "$1" in
            optimize)
                COMPREPLY=( $(compgen -W "$optimize_opts $global_opts" -- "$cur") )
                ;;
            solutions)
                COMPREPLY=( $(compgen -W "$solutions_opts $global_opts" -- "$cur") )
                ;;
            satisfaction)
                COMPREPLY=( $(compgen -W "$satisfaction_opts $global_opts" -- "$cur") )
                ;;
            serve)
                COMPREPLY=( $(compgen -W "$serve_opts $global_opts" -- "$cur") )
                ;;
            config)
                COMPREPLY=( $(compgen -W "$config_opts" -- "$cur") )
                ;;
            *)
                COMPREPLY=( $(compgen -W "$global_opts" -- "$cur") )
                ;;
        esac
    else
        COMPREPLY=( $(compgen -W "$global_opts" -- "$cur") )
    fi
}

complete -F _${escapedName}_completion ${cliName}
`;
}

/**
 * 生成 Zsh 补全脚本
 */
export function generateZshCompletionScript(cliName: string = 'night-shift'): string {
  const escapedName = cliName.replace(/-/g, '_');
  return `#compdef ${cliName}

# ${cliName} zsh completion

_${escapedName}_cmd_list() {
    local -a commands
    commands=(
        'optimize:运行排班优化'
        'solutions:获取帕累托最优解'
        'satisfaction:满意度报告'
        'serve:启动API服务'
        'health:健康检查'
        'config:配置管理'
    )
    _describe 'command' commands
}

_${escapedName}_() {
    local -a opts
    opts=(
        '(-v --verbose)'{-v,--verbose}'[详细日志]'
        '(--api-url)--api-url[API地址]'
    )
    _arguments -C "$opts[@]" '*::subcommand:_${escapedName}_cmd_list'
}

_${escapedName}_ "$@"
`;
}

/**
 * 输出补全脚本到 stdout
 */
export function printCompletionScript(shell: 'bash' | 'zsh', cliName: string = 'night-shift'): void {
  if (shell === 'bash') {
    console.log(generateBashCompletionScript(cliName));
  } else {
    console.log(generateZshCompletionScript(cliName));
  }
}

/**
 * 交互式历史模式
 */
export async function runHistoryMode(): Promise<void> {
  const rl = createHistoryInterface();

  const gray = (s: string) => `\x1b[90m${s}\x1b[0m`;

  rl.on('line', async (line: string) => {
    const trimmed = line.trim();

    if (trimmed) {
      console.log(gray(`执行: ${trimmed}`));

      if (trimmed === 'exit' || trimmed === 'quit') {
        rl.close();
        return;
      }

      if (trimmed === 'help') {
        console.log('可用命令: optimize, solutions, satisfaction, serve, health, config');
        console.log('退出: exit, quit');
        rl.prompt();
        return;
      }
    }

    rl.prompt();
  });

  rl.on('close', () => {
    console.log(gray('\n退出历史模式。'));
    process.exit(0);
  });

  rl.prompt();
}
