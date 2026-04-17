import fs from 'fs';
import path from 'path';
import os from 'os';

export interface NightShiftConfig {
  'api-url'?: string;
  'default-dept'?: string;
  'output-dir'?: string;
  'verbose'?: boolean;
}

const CONFIG_FILE = path.join(os.homedir(), '.night-shift-config.json');

function loadConfig(): NightShiftConfig {
  try {
    if (fs.existsSync(CONFIG_FILE)) {
      const data = fs.readFileSync(CONFIG_FILE, 'utf-8');
      return JSON.parse(data) as NightShiftConfig;
    }
  } catch (error) {
    console.error(`Failed to load config: ${error}`);
  }
  return {};
}

function saveConfig(config: NightShiftConfig): void {
  try {
    const dir = path.dirname(CONFIG_FILE);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2), 'utf-8');
  } catch (error) {
    console.error(`Failed to save config: ${error}`);
    process.exit(1);
  }
}

export function configShow(): void {
  const config = loadConfig();
  const entries = Object.entries(config);

  if (entries.length === 0) {
    console.log('No configuration found. Use "night-shift config set <key> <value>" to add settings.');
    return;
  }

  console.log(`Configuration (${CONFIG_FILE}):`);
  console.log('');
  for (const [key, value] of entries) {
    console.log(`  ${key} = ${value}`);
  }
}

export function configSet(key: string, value: string): void {
  const config = loadConfig();
  const validKeys = ['api-url', 'default-dept', 'output-dir', 'verbose'];

  if (!validKeys.includes(key)) {
    console.error(`Invalid config key: "${key}". Valid keys: ${validKeys.join(', ')}`);
    process.exit(1);
  }

  if (key === 'verbose') {
    (config as any)[key] = value === 'true' || value === '1';
  } else {
    (config as any)[key] = value;
  }

  saveConfig(config);
  console.log(`Set ${key} = ${value}`);
}

export function configGet(key: string): void {
  const config = loadConfig();

  if (!(key in config)) {
    console.error(`Config key "${key}" not found.`);
    process.exit(1);
  }

  console.log((config as any)[key]);
}

export function configReset(): void {
  if (fs.existsSync(CONFIG_FILE)) {
    fs.unlinkSync(CONFIG_FILE);
    console.log('Configuration reset to defaults.');
  } else {
    console.log('No configuration file to reset.');
  }
}

export function getConfig(): NightShiftConfig {
  return loadConfig();
}

export function getApiUrl(): string {
  const config = loadConfig();
  return config['api-url'] || 'http://localhost:8000';
}

export function getDefaultDept(): string | undefined {
  const config = loadConfig();
  return config['default-dept'];
}

export function getOutputDir(): string {
  const config = loadConfig();
  return config['output-dir'] || './data/output';
}

export function isVerbose(): boolean {
  const config = loadConfig();
  return config['verbose'] || false;
}
