/**
 * 日志工具 - 写入 logs/cli.log
 */

import { appendFileSync, existsSync, mkdirSync } from 'fs';
import { join, resolve } from 'path';

// 日志目录：night-shift-optimizer/logs/
// 使用 process.cwd() 作为基准目录
const LOG_DIR = join(resolve(process.cwd()), 'logs');
const LOG_FILE = join(LOG_DIR, 'cli.log');

// 确保日志目录存在
function ensureLogDir(): void {
  if (!existsSync(LOG_DIR)) {
    mkdirSync(LOG_DIR, { recursive: true });
  }
}

// 格式化日志时间戳
function formatTimestamp(): string {
  const now = new Date();
  return now.toISOString();
}

// 写入日志文件
function writeToFile(level: string, message: string): void {
  try {
    ensureLogDir();
    const logLine = `[${formatTimestamp()}] [${level}] ${message}\n`;
    appendFileSync(LOG_FILE, logLine, 'utf-8');
  } catch {
    // 忽略日志写入失败（避免循环错误）
  }
}

// 日志级别
export enum LogLevel {
  DEBUG = 'DEBUG',
  INFO = 'INFO',
  WARN = 'WARN',
  ERROR = 'ERROR',
}

/**
 * 记录日志
 */
export function log(level: LogLevel, message: string, ...args: unknown[]): void {
  const formattedMessage = args.length > 0
    ? `${message} ${args.map(a => typeof a === 'object' ? JSON.stringify(a) : String(a)).join(' ')}`
    : message;

  // 输出到控制台（带颜色）
  const timestamp = formatTimestamp();
  const consoleMsg = `[${timestamp}] [${level}] ${formattedMessage}`;

  switch (level) {
    case LogLevel.ERROR:
      console.error(consoleMsg);
      break;
    case LogLevel.WARN:
      console.warn(consoleMsg);
      break;
    default:
      console.log(consoleMsg);
  }

  // 写入文件
  writeToFile(level, formattedMessage);
}

export const logger = {
  debug: (message: string, ...args: unknown[]) => log(LogLevel.DEBUG, message, ...args),
  info: (message: string, ...args: unknown[]) => log(LogLevel.INFO, message, ...args),
  warn: (message: string, ...args: unknown[]) => log(LogLevel.WARN, message, ...args),
  error: (message: string, ...args: unknown[]) => log(LogLevel.ERROR, message, ...args),
};
